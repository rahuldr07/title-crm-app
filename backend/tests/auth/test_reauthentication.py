import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import UUID

import pyotp
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, update
from sqlalchemy.exc import OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.authenticator import Authenticator
from tests.auth.conftest import (
    PASSWORD,
    WRONG,
    account,
    attempt,
    csrf,
    enrolled,
    events,
    guard,
    session_of,
    set_guard,
    signed_in,
)
from titlecrm.core.database import OPEN, transaction
from titlecrm.core.dependencies import Command
from titlecrm.modules.auth import challenges
from titlecrm.modules.auth import reauth as sign_in_router
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.flows import Reauth, Rotation, company_of, digest, rotate_session
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.models import Account, AccountSession, SignInGuard

LATER = timedelta(seconds=30)


@pytest.fixture
def probed(client: TestClient) -> TestClient:
    app = cast(FastAPI, client.app)

    @app.post("/api/probe/step-up", tags=["probe"])
    async def guarded(ctx: Command) -> dict[str, bool]:
        ctx.require_step_up()
        return {"ok": True}

    return client


def step_up(client: TestClient, code: str) -> Any:
    return client.post("/api/auth/step-up/totp", json={"code": code}, headers=csrf(client))


def unlock(client: TestClient, secret: str = PASSWORD) -> Any:
    return client.post("/api/auth/unlock/password", json={"password": secret})


def change(owner: Engine, session: UUID, **values: Any) -> None:
    with owner.begin() as db:
        db.execute(update(AccountSession).where(AccountSession.id == session).values(**values))


def away(owner: Engine, client: TestClient) -> None:
    change(
        owner,
        session_of(owner, client.cookies[COOKIE]),
        last_seen_at=func.now() - timedelta(minutes=31),
    )


def use(client: TestClient, raw: str) -> None:
    client.cookies.clear()
    client.cookies.set(COOKIE, raw)


def not_the_code(totp: pyotp.TOTP) -> str:
    now = datetime.now(UTC)
    near = {totp.at(now + timedelta(seconds=30 * step)) for step in range(-2, 3)}
    return next(f"{guess:06d}" for guess in range(10**6) if f"{guess:06d}" not in near)


def session_row(owner: Engine, raw: str) -> Any:
    with owner.connect() as db:
        return db.execute(
            select(AccountSession.reauth_failures, AccountSession.revoked_at).where(
                AccountSession.token_hash == digest(raw)
            )
        ).one()


async def with_passkey(
    client: TestClient, engine: AsyncEngine, tenant: UUID, name: str
) -> tuple[UUID, Authenticator]:
    email = f"{name}-{tenant.hex}@acme.example"
    who = await account(engine, tenant, email)
    assert attempt(client, email, PASSWORD).status_code == 200
    key = Authenticator()
    options = client.post("/api/auth/enrol/passkey/options").json()["options"]
    done = client.post("/api/auth/enrol/passkey", json={"credential": key.register(options)})
    assert done.status_code == 200
    return who, key


def passkey_step_up(client: TestClient, answer: dict[str, Any]) -> Any:
    return client.post(
        "/api/auth/step-up/passkey", json={"credential": answer}, headers=csrf(client)
    )


def step_up_options(client: TestClient) -> dict[str, Any]:
    return client.post("/api/auth/step-up/passkey/options", headers=csrf(client)).json()["options"]


async def test_a_command_needing_step_up_answers_401_step_up_required(
    probed: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    _, _, totp, at = await enrolled(probed, company_engine, tenant, "probe")
    refused = probed.post("/api/probe/step-up", headers=csrf(probed))
    assert (refused.status_code, refused.json()["code"]) == (401, "auth.step_up_required")
    assert step_up(probed, totp.at(at + LATER)).status_code == 200
    assert probed.post("/api/probe/step-up", headers=csrf(probed)).json() == {"ok": True}


async def test_an_authenticator_code_steps_up_for_five_minutes(
    probed: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, _, totp, at = await enrolled(probed, company_engine, tenant, "five")
    response = step_up(probed, totp.at(at + LATER))
    until = datetime.fromisoformat(response.json()["until"])
    assert timedelta(minutes=4, seconds=50) < until - datetime.now(UTC) <= timedelta(minutes=5)
    assert probed.post("/api/probe/step-up", headers=csrf(probed)).status_code == 200
    change(
        owner,
        session_of(owner, probed.cookies[COOKIE]),
        step_up_at=AccountSession.step_up_at - timedelta(minutes=5),
    )
    late = probed.post("/api/probe/step-up", headers=csrf(probed))
    assert (late.status_code, late.json()["code"]) == (401, "auth.step_up_required")


async def test_step_up_rotates_the_token_and_the_old_one_is_signed_out(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    _, _, totp, at = await enrolled(client, company_engine, tenant, "rotate")
    old = client.cookies[COOKIE]
    assert step_up(client, totp.at(at + LATER)).status_code == 200
    assert client.cookies[COOKIE] != old
    assert client.get("/api/auth/me").status_code == 200
    use(client, old)
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def test_step_up_keeps_the_csrf_token_valid(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    _, _, totp, at = await enrolled(client, company_engine, tenant, "csrf")
    before = csrf(client)
    assert step_up(client, totp.at(at + LATER)).status_code == 200
    assert client.post("/api/auth/sign-out-everywhere", headers=before).status_code == 200


async def test_a_wrong_step_up_code_is_422_counted_on_the_session_and_the_account_and_logged(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, totp, _ = await enrolled(client, company_engine, tenant, "wrong")
    before = events(owner, "session.step_up_failed")
    response = step_up(client, not_the_code(totp))
    assert (response.status_code, response.json()["code"]) == (422, "auth.step_up_failed")
    assert response.json()["fields"] == {"code": "That did not match."}
    assert session_row(owner, client.cookies[COOKIE]).reauth_failures == 1
    assert guard(owner, who)[0] == 1
    assert events(owner, "session.step_up_failed") == before + 1


async def test_the_code_used_to_sign_in_cannot_step_up(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    _, _, totp, at = await enrolled(client, company_engine, tenant, "replay")
    response = step_up(client, totp.at(at))
    assert (response.status_code, response.json()["code"]) == (422, "auth.step_up_failed")


async def test_the_fifth_wrong_step_up_answer_revokes_the_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, _, totp, _ = await enrolled(client, company_engine, tenant, "revoke")
    raw, wrong = client.cookies[COOKIE], not_the_code(totp)
    for _ in range(4):
        assert step_up(client, wrong).status_code == 422
    last = step_up(client, wrong)
    assert (last.status_code, last.json()["code"]) == (401, "auth.signed_out")
    assert session_row(owner, raw).revoked_at is not None
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def test_a_password_unlock_clears_the_wrong_step_up_answers_of_that_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, _, totp, _ = await enrolled(client, company_engine, tenant, "giveback")
    wrong = not_the_code(totp)
    for _ in range(4):
        assert step_up(client, wrong).status_code == 422
    away(owner, client)
    assert unlock(client).status_code == 200
    assert step_up(client, wrong).status_code == 422


@pytest.mark.concurrency
async def test_the_fifth_wrong_step_up_locks_the_session_before_the_account_guard(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, totp, _ = await enrolled(client, company_engine, tenant, "order")
    wrong = not_the_code(totp)
    for _ in range(4):
        assert step_up(client, wrong).status_code == 422
    session, headers = session_of(owner, client.cookies[COOKIE]), csrf(client)
    with owner.connect() as db:
        db.execute(select(SignInGuard.id).where(SignInGuard.account_id == who).with_for_update())
        last = asyncio.create_task(
            asyncio.to_thread(
                client.post, "/api/auth/step-up/totp", json={"code": wrong}, headers=headers
            )
        )
        await asyncio.sleep(0.5)
        with pytest.raises(OperationalError):
            db.execute(
                select(AccountSession.id)
                .where(AccountSession.id == session)
                .with_for_update(nowait=True)
            )
        db.rollback()
    assert (await last).json()["code"] == "auth.signed_out"


@pytest.mark.concurrency
async def test_a_step_up_takes_the_account_lock_before_answering(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, totp, at = await enrolled(client, company_engine, tenant, "queued")
    headers = csrf(client)
    with owner.connect() as db:
        db.execute(select(Account.id).where(Account.id == who).with_for_update())
        waiting = asyncio.create_task(
            asyncio.to_thread(
                client.post,
                "/api/auth/step-up/totp",
                json={"code": totp.at(at + LATER)},
                headers=headers,
            )
        )
        await asyncio.sleep(0.5)
        assert not waiting.done()
        db.rollback()
    assert (await waiting).status_code == 200


async def test_step_up_works_while_the_account_is_waiting_or_its_password_disabled(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, totp, at = await enrolled(client, company_engine, tenant, "attacked")
    set_guard(owner, tenant, who, 50, datetime.now(UTC) + timedelta(hours=1))
    assert step_up(client, totp.at(at + LATER)).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_a_passkey_steps_up_and_its_challenge_works_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    _, key = await with_passkey(client, company_engine, tenant, "passkey")
    options = step_up_options(client)
    assert passkey_step_up(client, key.sign(options)).status_code == 200
    again = passkey_step_up(client, key.sign(options))
    assert (again.status_code, again.json()["code"]) == (422, "auth.step_up_failed")


@pytest.mark.usefixtures("answering")
async def test_a_second_passkey_options_call_replaces_the_first(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    _, key = await with_passkey(client, company_engine, tenant, "replaced")
    first = step_up_options(client)
    step_up_options(client)
    assert passkey_step_up(client, key.sign(first)).status_code == 422


@pytest.mark.concurrency
@pytest.mark.usefixtures("answering")
async def test_twin_passkey_assertions_at_step_up_pass_once(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, key = await with_passkey(client, company_engine, tenant, "twin")
    answers = []
    for raw in (client.cookies[COOKIE], await signed_in(company_engine, tenant, who)):
        session = session_of(owner, raw)
        async with transaction(company_engine, company_of(tenant, who)) as ctx:
            options = await challenges.session_passkey_options(ctx, session, who)
        key.count = 1
        answers.append((session, key.sign(options)))

    async def twin() -> bool:
        session, answer = answers[1]
        async with transaction(company_engine, company_of(tenant, who)) as other:
            return await challenges.session_passkey_matches(other, session, who, answer)

    session, answer = answers[0]
    async with transaction(company_engine, company_of(tenant, who)) as ctx:
        assert await challenges.session_passkey_matches(ctx, session, who, answer)
        racing = asyncio.create_task(twin())
        await asyncio.sleep(0.3)
        assert not racing.done()
    assert await racing is False


@pytest.mark.concurrency
async def test_two_step_ups_at_once_leave_exactly_one_live_token(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"both-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, who)
    target = Reauth(session_of(owner, raw), tenant, who, digest(raw))

    async def rotate() -> Rotation | None:
        async with transaction(company_engine, company_of(tenant, who)) as other:
            return await rotate_session(other, target, step_up=True)

    async with transaction(company_engine, company_of(tenant, who)) as ctx:
        first = await rotate_session(ctx, target, step_up=True)
        racing = asyncio.create_task(rotate())
        await asyncio.sleep(0.3)
        assert not racing.done()
    assert await racing is None
    assert first is not None
    use(client, first.token)
    assert client.get("/api/auth/me").status_code == 200
    use(client, raw)
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def test_an_idle_session_cannot_step_up(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, _, totp, at = await enrolled(client, company_engine, tenant, "idle")
    headers = csrf(client)
    away(owner, client)
    response = client.post(
        "/api/auth/step-up/totp", json={"code": totp.at(at + LATER)}, headers=headers
    )
    assert (response.status_code, response.json()["code"]) == (401, "auth.session_idle")


async def test_an_idle_session_unlocks_with_the_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "unlock")
    old = client.cookies[COOKIE]
    away(owner, client)
    assert client.get("/api/auth/me").json()["code"] == "auth.session_idle"
    wrong = unlock(client, WRONG)
    assert (wrong.status_code, wrong.json()["code"]) == (422, "auth.unlock_failed")
    assert wrong.json()["fields"] == {"password": "That did not match."}
    assert unlock(client).json() == {"next": "unlocked"}
    assert client.get("/api/auth/me").status_code == 200
    use(client, old)
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


@pytest.mark.usefixtures("answering")
async def test_an_idle_session_unlocks_with_a_passkey(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, key = await with_passkey(client, company_engine, tenant, "unlock-key")
    away(owner, client)
    options = client.post("/api/auth/unlock/passkey/options").json()["options"]
    response = client.post("/api/auth/unlock/passkey", json={"credential": key.sign(options)})
    assert response.json() == {"next": "unlocked"}
    assert client.get("/api/auth/me").status_code == 200


async def test_a_session_past_twelve_hours_or_revoked_cannot_be_unlocked(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"gone-{tenant.hex}@acme.example")
    for ending in ({"expires_at": func.now()}, {"revoked_at": func.now()}):
        raw = await signed_in(company_engine, tenant, who)
        change(owner, session_of(owner, raw), **ending)
        use(client, raw)
        response = unlock(client)
        assert (response.status_code, response.json()["code"]) == (401, "auth.signed_out")


async def test_unlock_does_not_reset_the_account_guard(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "keep")
    outsider = TestClient(client.app, base_url="https://testserver")
    for _ in range(3):
        attempt(outsider, email)
    away(owner, client)
    assert unlock(client).status_code == 200
    assert guard(owner, who)[0] == 3


async def test_an_idle_session_signs_out_and_then_cannot_be_unlocked(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "leave")
    raw = client.cookies[COOKIE]
    away(owner, client)
    response = client.post("/api/auth/sign-out")
    assert response.json() == {"next": "signed_out"}
    assert f'{COOKIE}="";' in response.headers["set-cookie"]
    use(client, raw)
    refused = unlock(client)
    assert (refused.status_code, refused.json()["code"]) == (401, "auth.signed_out")


def test_unlock_without_a_session_cookie_is_signed_out(client: TestClient) -> None:
    response = unlock(client)
    assert (response.status_code, response.json()["code"]) == (401, "auth.signed_out")


async def test_unlock_is_refused_cross_site(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await enrolled(client, company_engine, tenant, "foreign")
    away(owner, client)
    response = client.post(
        "/api/auth/unlock/password",
        json={"password": PASSWORD},
        headers={"sec-fetch-site": "cross-site"},
    )
    assert (response.status_code, response.json()["code"]) == (403, "auth.cross_site")


async def test_step_up_and_unlock_count_toward_the_client_limit_and_are_refused_by_it(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email, _, totp, at = await enrolled(client, company_engine, tenant, "limit")
    cast(FastAPI, client.app).state.client_failures = ClientFailures("2/hour")
    assert step_up(client, not_the_code(totp)).status_code == 422
    assert unlock(client, WRONG).status_code == 422
    for refused in (step_up(client, totp.at(at + LATER)), unlock(client), attempt(client, email)):
        assert (refused.status_code, refused.json()["code"]) == (429, "auth.too_many_attempts")


async def test_argon2_runs_with_no_transaction_open_during_unlock(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    await enrolled(client, company_engine, tenant, "outside")
    away(owner, client)
    seen: list[bool] = []
    real = sign_in_router.verify_password

    async def checking(password: str, stored: str | None) -> tuple[bool, str | None]:
        seen.append(OPEN.get())
        return await real(password, stored)

    monkeypatch.setattr(sign_in_router, "verify_password", checking)
    assert unlock(client).status_code == 200
    assert seen == [False]
