from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    account,
    deliver,
    enrolled,
    guard,
    require_second_factor,
    set_guard,
)
from tests.auth.test_links import problem
from tests.auth.test_sign_in_details import code_for, email_in, sign_in
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE, DEVICE_COOKIE
from titlecrm.modules.auth.models import AccountSession, KnownDevice, LoginChallenge, TotpCredential

WRONG_STEP = (409, "auth.wrong_step")


def count(owner: Engine, model: type[Any], who: UUID) -> int:
    with owner.connect() as db:
        return db.execute(
            select(func.count()).select_from(model).where(model.account_id == who)
        ).scalar_one()


def kinds_of(owner: Engine, who: UUID) -> list[str]:
    with owner.connect() as db:
        return list(
            db.execute(
                select(LoginChallenge.kind)
                .where(LoginChallenge.account_id == who)
                .order_by(LoginChallenge.created_at, LoginChallenge.id)
            ).scalars()
        )


@pytest.mark.usefixtures("answering")
async def test_a_challenge_records_the_stage_it_opened_at(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, tenant: UUID, owner: Engine
) -> None:
    new_device = await account(company_engine, coded, email_in(coded, "kind-code"))
    sign_in(client, email_in(coded, "kind-code"))
    assert kinds_of(owner, new_device) == ["email_code"]
    client.cookies.clear()
    fresh = await account(company_engine, tenant, email_in(tenant, "kind-enrol"))
    sign_in(client, email_in(tenant, "kind-enrol"))
    assert kinds_of(owner, fresh) == ["enrol"]
    client.cookies.clear()
    email, who, *_ = await enrolled(client, company_engine, tenant, "kind-factor")
    client.cookies.clear()
    sign_in(client, email)
    assert kinds_of(owner, who)[-1] == "second_factor"


async def test_a_password_alone_cannot_enrol_through_a_pending_email_code(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "hijack")
    who = await account(company_engine, coded, email)
    assert sign_in(client, email)["next"] == "email_code"
    started = client.post("/api/auth/enrol/totp")
    assert problem(started) == WRONG_STEP
    mine = pyotp.TOTP(pyotp.random_base32())
    confirmed = client.post(
        "/api/auth/enrol/totp/confirm", json={"code": mine.at(datetime.now(UTC))}
    )
    assert problem(confirmed) == WRONG_STEP
    assert problem(client.post("/api/auth/enrol/passkey/options")) == WRONG_STEP
    answer = client.post("/api/auth/enrol/passkey", json={"credential": {"id": "x"}})
    assert problem(answer) == WRONG_STEP
    assert COOKIE not in client.cookies
    assert count(owner, TotpCredential, who) == 0
    assert count(owner, AccountSession, who) == 0
    assert count(owner, KnownDevice, who) == 0
    assert CHALLENGE_COOKIE in client.cookies


async def test_the_second_factor_endpoints_are_refused_while_an_email_code_is_pending(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "wrongpath")
    who = await account(company_engine, coded, email)
    assert sign_in(client, email)["next"] == "email_code"
    for path, body in (
        ("/api/auth/sign-in/totp", {"code": "123456"}),
        ("/api/auth/sign-in/recovery-code", {"code": "AAAA-AAAA-AAAA-AAAA"}),
        ("/api/auth/sign-in/passkey/options", None),
        ("/api/auth/sign-in/passkey", {"credential": {"id": "x"}}),
    ):
        assert problem(client.post(path, json=body)) == WRONG_STEP
    assert count(owner, AccountSession, who) == 0
    code = await code_for(company_engine, owner, who)
    assert client.post("/api/auth/sign-in/email-code", json={"code": code}).status_code == 200


@pytest.mark.usefixtures("answering")
async def test_an_enrol_challenge_cannot_use_the_email_code_or_second_factor_paths(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = email_in(tenant, "enrolpath")
    who = await account(company_engine, tenant, email)
    assert sign_in(client, email)["next"] == "enrol_second_factor"
    for path, body in (
        ("/api/auth/sign-in/email-code", {"code": "123456"}),
        ("/api/auth/sign-in/email-code/resend", None),
        ("/api/auth/sign-in/totp", {"code": "123456"}),
        ("/api/auth/sign-in/recovery-code", {"code": "AAAA-AAAA-AAAA-AAAA"}),
        ("/api/auth/sign-in/passkey/options", None),
    ):
        assert problem(client.post(path, json=body)) == WRONG_STEP
    sent = await deliver(company_engine, owner, who)
    assert [text for text in sent if "sign-in code" not in text] == []


async def test_a_second_factor_sign_in_cannot_be_downgraded_to_an_email_code(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, *_ = await enrolled(client, company_engine, tenant, "downgrade")
    await require_second_factor(company_engine, tenant, required=True, email_codes=True)
    await deliver(company_engine, owner, who)
    client.cookies.clear()
    assert sign_in(client, email)["next"] == "second_factor"
    assert problem(client.post("/api/auth/sign-in/email-code/resend")) == WRONG_STEP
    assert (
        problem(client.post("/api/auth/sign-in/email-code", json={"code": "123456"})) == WRONG_STEP
    )
    assert await deliver(company_engine, owner, who) == []
    assert COOKIE not in client.cookies


async def test_the_device_cookie_is_set_only_once_the_code_is_proven(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "device")
    who = await account(company_engine, coded, email)
    opened = client.post("/api/auth/sign-in/password", json={"email": email, "password": PASSWORD})
    assert opened.json()["next"] == "email_code"
    assert DEVICE_COOKIE not in client.cookies
    assert not any(DEVICE_COOKIE in value for _, value in opened.headers.multi_items())
    refused = client.post("/api/auth/sign-in/email-code", json={"code": "000000"})
    assert refused.status_code == 401
    assert DEVICE_COOKIE not in client.cookies
    assert count(owner, KnownDevice, who) == 0
    code = await code_for(company_engine, owner, who)
    assert client.post("/api/auth/sign-in/email-code", json={"code": code}).status_code == 200
    assert DEVICE_COOKIE in client.cookies
    assert count(owner, KnownDevice, who) == 1


async def test_wrong_email_codes_across_challenges_make_the_account_wait(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "spread")
    who = await account(company_engine, coded, email)
    assert sign_in(client, email)["next"] == "email_code"
    for _ in range(5):
        wrong = client.post("/api/auth/sign-in/email-code", json={"code": "000000"})
        assert wrong.status_code == 401
    failures, wait_until = guard(owner, who)
    assert failures >= 6
    assert wait_until is not None
    client.cookies.clear()
    refused = client.post("/api/auth/sign-in/password", json={"email": email, "password": PASSWORD})
    assert problem(refused) == (401, "auth.sign_in_failed")
    assert kinds_of(owner, who) == ["email_code"]


async def test_an_account_gets_ten_email_code_challenges_an_hour(
    client: TestClient, company_engine: AsyncEngine, coded: UUID, owner: Engine
) -> None:
    email = email_in(coded, "cap")
    who = await account(company_engine, coded, email)
    for _ in range(10):
        set_guard(owner, coded, who, 0)
        assert sign_in(client, email)["next"] == "email_code"
        client.cookies.clear()
    set_guard(owner, coded, who, 0)
    refused = client.post("/api/auth/sign-in/password", json={"email": email, "password": PASSWORD})
    assert problem(refused) == (429, "auth.too_many_codes")
    assert 3500 < int(refused.headers["retry-after"]) <= 3600
    assert kinds_of(owner, who) == ["email_code"] * 10
