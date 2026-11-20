import asyncio
import re
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.authenticator import Authenticator, b64
from tests.auth.conftest import PASSWORD, account, events
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict
from titlecrm.modules.auth import challenges
from titlecrm.modules.auth.challenges import Pending
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE
from titlecrm.modules.auth.flows import company_of, digest

CODE_SHAPE = r"^[A-Z2-7]{4}(-[A-Z2-7]{4}){3}$"


async def challenged(client: TestClient, engine: AsyncEngine, tenant: UUID, name: str) -> str:
    email = f"{name}-{tenant.hex}@acme.example"
    await account(engine, tenant, email)
    password(client, email)
    return email


def password(client: TestClient, email: str) -> dict[str, Any]:
    client.cookies.clear()
    response = client.post(
        "/api/auth/sign-in/password", json={"email": email, "password": PASSWORD}
    )
    assert response.status_code == 200
    return response.json()


def enrol_authenticator(client: TestClient) -> tuple[pyotp.TOTP, datetime, list[str]]:
    totp = pyotp.TOTP(client.post("/api/auth/enrol/totp").json()["secret"])
    at = datetime.now(UTC)
    done = client.post("/api/auth/enrol/totp/confirm", json={"code": totp.at(at)})
    assert done.status_code == 200
    return totp, at, done.json()["recovery_codes"]


def enrol_passkey(client: TestClient) -> Authenticator:
    key = Authenticator()
    options = client.post("/api/auth/enrol/passkey/options").json()["options"]
    done = client.post("/api/auth/enrol/passkey", json={"credential": key.register(options)})
    assert done.status_code == 200
    return key


def passkey_answer(client: TestClient, key: Authenticator) -> Any:
    options = client.post("/api/auth/sign-in/passkey/options").json()["options"]
    return client.post("/api/auth/sign-in/passkey", json={"credential": key.sign(options)})


def code(client: TestClient, value: str) -> Any:
    return client.post("/api/auth/sign-in/totp", json={"code": value})


def not_the_code(totp: pyotp.TOTP) -> str:
    now = datetime.now(UTC)
    near = {totp.at(now + timedelta(seconds=30 * step)) for step in range(-2, 3)}
    return next(f"{guess:06d}" for guess in range(10**6) if f"{guess:06d}" not in near)


@pytest.mark.usefixtures("answering")
async def test_an_account_without_a_second_factor_enrols_an_authenticator(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"new-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    assert password(client, email) == {"next": "enrol_second_factor", "methods": []}
    assert client.get("/api/auth/me").status_code == 401
    setup = client.post("/api/auth/enrol/totp").json()
    assert setup["uri"].startswith("otpauth://totp/Title%20CRM:")
    assert setup["qr_svg"].startswith("<svg")
    before = events(owner, "totp.enrolled")
    done = client.post(
        "/api/auth/enrol/totp/confirm", json={"code": pyotp.TOTP(setup["secret"]).now()}
    )
    codes = done.json()["recovery_codes"]
    assert len(set(codes)) == 10
    assert all(re.fullmatch(CODE_SHAPE, found) for found in codes)
    assert COOKIE in done.cookies
    assert CHALLENGE_COOKIE not in client.cookies
    assert client.get("/api/auth/me").status_code == 200
    assert events(owner, "totp.enrolled") == before + 1


@pytest.mark.usefixtures("answering")
async def test_the_authenticator_seed_is_stored_sealed(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await challenged(client, company_engine, tenant, "sealed")
    secret = client.post("/api/auth/enrol/totp").json()["secret"]
    with owner.connect() as db:
        stored = db.execute(
            text("SELECT seed FROM totp_credentials WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()
    assert secret.encode() not in stored


@pytest.mark.usefixtures("answering")
async def test_an_authenticator_code_signs_in_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "once")
    totp, at, _ = enrol_authenticator(client)
    assert password(client, email) == {
        "next": "second_factor",
        "methods": ["totp", "recovery_code"],
    }
    replayed = code(client, totp.at(at))
    assert (replayed.status_code, replayed.json()["code"]) == (401, "auth.second_factor_failed")
    assert code(client, totp.at(at + timedelta(seconds=30))).status_code == 200
    assert client.get("/api/auth/me").status_code == 200
    password(client, email)
    assert code(client, totp.at(at + timedelta(seconds=30))).status_code == 401


@pytest.mark.usefixtures("answering")
async def test_five_wrong_answers_end_the_challenge(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = await challenged(client, company_engine, tenant, "five")
    totp, at, _ = enrol_authenticator(client)
    password(client, email)
    before = events(owner, "sign_in.second_factor_failed")
    wrong = not_the_code(totp)
    for _ in range(5):
        assert code(client, wrong).json()["code"] == "auth.second_factor_failed"
    right = code(client, totp.at(at + timedelta(seconds=30)))
    assert (right.status_code, right.json()["code"]) == (401, "auth.challenge_expired")
    assert events(owner, "sign_in.second_factor_failed") == before + 5


@pytest.mark.usefixtures("answering")
async def test_a_used_challenge_cannot_open_another_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "reuse")
    totp, at, _ = enrol_authenticator(client)
    password(client, email)
    used = client.cookies[CHALLENGE_COOKIE]
    assert code(client, totp.at(at + timedelta(seconds=30))).status_code == 200
    client.cookies.clear()
    client.cookies.set(CHALLENGE_COOKIE, used)
    again = code(client, totp.at(at + timedelta(seconds=60)))
    assert (again.status_code, again.json()["code"]) == (401, "auth.challenge_expired")


@pytest.mark.usefixtures("answering")
async def test_a_recovery_code_signs_in_once_in_any_case_and_spacing(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "recover")
    _, _, codes = enrol_authenticator(client)
    typed = codes[3].replace("-", " ").lower()
    password(client, email)
    used = client.post("/api/auth/sign-in/recovery-code", json={"code": typed})
    assert used.json() == {"recovery_codes": [], "next": "signed_in"}
    assert client.get("/api/auth/me").status_code == 200
    password(client, email)
    again = client.post("/api/auth/sign-in/recovery-code", json={"code": codes[3]})
    assert again.status_code == 401


@pytest.mark.usefixtures("answering")
async def test_a_passkey_enrols_and_signs_in(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "passkey")
    options = client.post("/api/auth/enrol/passkey/options").json()["options"]
    assert options["authenticatorSelection"]["userVerification"] == "required"
    assert options["rp"]["id"] == "app.titlecrm.example"
    key = Authenticator()
    done = client.post(
        "/api/auth/enrol/passkey", json={"credential": key.register(options), "name": "Laptop"}
    )
    assert len(done.json()["recovery_codes"]) == 10
    assert password(client, email) == {
        "next": "second_factor",
        "methods": ["passkey", "recovery_code"],
    }
    offered = client.post("/api/auth/sign-in/passkey/options").json()["options"]
    assert [found["id"] for found in offered["allowCredentials"]] == [b64(key.credential_id)]
    assert offered["userVerification"] == "required"
    signed = client.post("/api/auth/sign-in/passkey", json={"credential": key.sign(offered)})
    assert signed.status_code == 200
    assert client.get("/api/auth/me").status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_cloned_passkey_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "clone")
    key = enrol_passkey(client)
    password(client, email)
    assert passkey_answer(client, key).status_code == 200
    key.count = 0
    password(client, email)
    assert passkey_answer(client, key).status_code == 401


@pytest.mark.usefixtures("answering")
async def test_a_passkey_answer_to_an_older_challenge_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "stale")
    key = enrol_passkey(client)
    password(client, email)
    first = client.post("/api/auth/sign-in/passkey/options").json()["options"]
    client.post("/api/auth/sign-in/passkey/options")
    stale = client.post("/api/auth/sign-in/passkey", json={"credential": key.sign(first)})
    assert (stale.status_code, stale.json()["code"]) == (401, "auth.second_factor_failed")


@pytest.mark.usefixtures("answering")
async def test_another_accounts_passkey_is_refused(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await challenged(client, company_engine, tenant, "owner")
    theirs = enrol_passkey(client)
    email = await challenged(client, company_engine, tenant, "intruder")
    enrol_passkey(client)
    password(client, email)
    assert passkey_answer(client, theirs).status_code == 401


@pytest.mark.usefixtures("answering")
async def test_a_malformed_passkey_answer_is_a_failed_attempt_not_a_crash(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await challenged(client, company_engine, tenant, "junk")
    client.post("/api/auth/enrol/passkey/options")
    junks: list[dict[str, Any]] = [
        {},
        {"id": 1},
        {"id": "x", "rawId": "x", "type": "public-key", "response": {}},
    ]
    for junk in junks:
        response = client.post("/api/auth/enrol/passkey", json={"credential": junk})
        assert (response.status_code, response.json()["code"]) == (
            401,
            "auth.second_factor_failed",
        )


@pytest.mark.usefixtures("answering")
async def test_an_enrolled_account_cannot_enrol_again(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "twice")
    enrol_authenticator(client)
    password(client, email)
    for path in ("/api/auth/enrol/totp", "/api/auth/enrol/passkey/options"):
        response = client.post(path)
        assert (response.status_code, response.json()["code"]) == (409, "auth.wrong_step")


def test_without_a_challenge_every_step_is_refused(client: TestClient) -> None:
    for path, body in (
        ("/api/auth/enrol/totp", None),
        ("/api/auth/enrol/totp/confirm", {"code": "123456"}),
        ("/api/auth/enrol/passkey/options", None),
        ("/api/auth/enrol/passkey", {"credential": {"id": "x"}}),
        ("/api/auth/sign-in/totp", {"code": "123456"}),
        ("/api/auth/sign-in/passkey/options", None),
        ("/api/auth/sign-in/passkey", {"credential": {"id": "x"}}),
        ("/api/auth/sign-in/recovery-code", {"code": "AAAA-AAAA-AAAA-AAAA"}),
    ):
        response = client.post(path, json=body)
        assert (response.status_code, response.json()["code"]) == (401, "auth.challenge_expired")


def pending_of(owner: Engine, raw: str) -> Pending:
    with owner.connect() as db:
        row = db.execute(
            text("SELECT id, tenant_id, account_id FROM login_challenges WHERE token_hash = :h"),
            {"h": digest(raw)},
        ).one()
    return Pending(row.id, row.tenant_id, row.account_id)


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_two_enrolments_at_once_leave_one_factor(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = await challenged(client, company_engine, tenant, "race")
    first = pending_of(owner, client.cookies[CHALLENGE_COOKIE])
    secret = client.post("/api/auth/enrol/totp").json()["secret"]
    password(client, email)
    second = pending_of(owner, client.cookies[CHALLENGE_COOKIE])
    options = client.post("/api/auth/enrol/passkey/options").json()["options"]
    answer = Authenticator().register(options)

    async def confirm() -> list[str] | None:
        async with transaction(company_engine, company_of(tenant, first.account_id)) as other:
            return await challenges.confirm_totp(other, first, pyotp.TOTP(secret).now())

    async with transaction(company_engine, company_of(tenant, second.account_id)) as ctx:
        assert await challenges.add_passkey(ctx, second, answer, "Laptop") is not None
        racing = asyncio.create_task(confirm())
        await asyncio.sleep(0.3)
        assert not racing.done()
    with pytest.raises(Conflict):
        await racing


@pytest.mark.usefixtures("answering")
async def test_a_malformed_user_handle_is_a_failed_attempt_not_a_crash(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = await challenged(client, company_engine, tenant, "handle")
    key = enrol_passkey(client)
    password(client, email)
    options = client.post("/api/auth/sign-in/passkey/options").json()["options"]
    answer = key.sign(options)
    answer["response"]["userHandle"] = "a"
    response = client.post("/api/auth/sign-in/passkey", json={"credential": answer})
    assert (response.status_code, response.json()["code"]) == (401, "auth.second_factor_failed")


@pytest.mark.usefixtures("answering")
async def test_a_passkey_registered_twice_is_a_failed_attempt_not_a_crash(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await challenged(client, company_engine, tenant, "first")
    key = enrol_passkey(client)
    await challenged(client, company_engine, tenant, "second")
    options = client.post("/api/auth/enrol/passkey/options").json()["options"]
    response = client.post("/api/auth/enrol/passkey", json={"credential": key.register(options)})
    assert (response.status_code, response.json()["code"]) == (401, "auth.second_factor_failed")


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_two_answers_with_one_count_let_only_one_in(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = await challenged(client, company_engine, tenant, "twin")
    key = enrol_passkey(client)
    answers = []
    for _ in range(2):
        password(client, email)
        options = client.post("/api/auth/sign-in/passkey/options").json()["options"]
        key.count = 1
        answers.append((pending_of(owner, client.cookies[CHALLENGE_COOKIE]), key.sign(options)))

    async def twin() -> list[str] | None:
        found, answer = answers[1]
        async with transaction(company_engine, company_of(tenant, found.account_id)) as other:
            return await challenges.use_passkey(other, found, answer)

    found, answer = answers[0]
    async with transaction(company_engine, company_of(tenant, found.account_id)) as ctx:
        assert await challenges.use_passkey(ctx, found, answer) == []
        racing = asyncio.create_task(twin())
        await asyncio.sleep(0.3)
    assert await racing is None
