from typing import Any
from uuid import UUID

import pyotp
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    WRONG,
    account,
    attempt,
    csrf,
    events,
    require_second_factor,
    signed_in,
    use,
)
from tests.auth.test_links import backdate, check, problem, reset, reset_token, stepped_up
from tests.auth.test_second_factors import factors, unhurried, write
from tests.permissions.conftest import join_role
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE, DEVICE_COOKIE
from titlecrm.modules.auth.models import AccountSession, RecoveryCode, TotpCredential
from titlecrm.modules.permissions.models import BuiltinRole

POLICY = "/api/auth/sign-in-policy"
CHANGE = f"{POLICY}/change"


def email_in(tenant: UUID, name: str) -> str:
    return f"{name}-{tenant.hex}@acme.example"


def me(client: TestClient) -> dict[str, Any]:
    return client.get("/api/auth/me").json()


def methods(owner: Engine, who: UUID) -> list[str]:
    with owner.connect() as db:
        return list(
            db.execute(select(AccountSession.method).where(AccountSession.account_id == who))
            .scalars()
            .all()
        )


def count(owner: Engine, table: type[TotpCredential] | type[RecoveryCode], who: UUID) -> int:
    with owner.connect() as db:
        return db.execute(select(func.count()).where(table.account_id == who)).scalar_one()


async def test_a_new_company_signs_in_with_the_password_alone(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "plain")
    who = await account(company_engine, relaxed, email)
    before = events(owner, "session.issued")
    response = attempt(client, email, PASSWORD)
    assert response.json() == {"next": "signed_in", "methods": []}
    assert COOKIE in response.cookies
    assert DEVICE_COOKIE in response.cookies
    assert CHALLENGE_COOKIE not in response.cookies
    assert me(client)["account_id"] == str(who)
    assert methods(owner, who) == ["password"]
    assert events(owner, "session.issued") == before + 1


async def test_a_wrong_password_still_fails_without_a_second_factor_policy(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "wrong")
    await account(company_engine, relaxed, email)
    response = attempt(client, email, WRONG)
    assert problem(response) == (401, "auth.sign_in_failed")
    assert COOKIE not in response.cookies


async def test_someone_who_set_up_a_second_factor_is_still_asked_for_it(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "careful")
    who = await account(company_engine, relaxed, email)
    assert attempt(client, email, PASSWORD).json()["next"] == "signed_in"
    stepped_up(owner, client)
    secret = write(client, "/totp").json()["secret"]
    confirmed = write(client, "/totp/confirm", {"code": pyotp.TOTP(secret).now()})
    assert confirmed.status_code == 200
    client.cookies.clear()
    assert attempt(client, email, PASSWORD).json() == {"next": "second_factor", "methods": ["totp"]}
    assert count(owner, TotpCredential, who) == 1


@pytest.mark.usefixtures("answering")
async def test_switching_the_policy_on_makes_everyone_enrol_at_the_next_sign_in(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "later")
    await account(company_engine, relaxed, email)
    await require_second_factor(company_engine, relaxed)
    assert attempt(client, email, PASSWORD).json() == {
        "next": "enrol_second_factor",
        "methods": [],
    }


async def test_an_admin_reads_and_changes_the_policy_after_a_step_up(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "boss")
    who = await account(company_engine, relaxed, email)
    await join_role(company_engine, relaxed, who, BuiltinRole.ADMIN)
    assert attempt(client, email, PASSWORD).json()["next"] == "signed_in"
    assert "auth.sign_in_policy.manage" in me(client)["capabilities"]
    assert me(client)["withheld"] == []
    assert client.get(POLICY).json() == {
        "second_factor_required": False,
        "email_code_new_devices": False,
    }
    turn_on = {"second_factor_required": True}
    early = client.post(CHANGE, json=turn_on, headers=csrf(client))
    assert problem(early) == (401, "auth.step_up_required")
    stepped = client.post(
        "/api/auth/step-up/password", json={"password": PASSWORD}, headers=csrf(client)
    )
    assert stepped.status_code == 200
    before = events(owner, "sign_in_policy.changed")
    changed = client.post(CHANGE, json=turn_on, headers=csrf(client))
    assert changed.json() == {"second_factor_required": True, "email_code_new_devices": False}
    assert events(owner, "sign_in_policy.changed") == before + 1
    assert me(client)["withheld"] != []


async def test_only_holders_of_the_capability_see_or_change_the_policy(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "staff")
    await account(company_engine, relaxed, email)
    assert attempt(client, email, PASSWORD).json()["next"] == "signed_in"
    assert problem(client.get(POLICY)) == (403, "permissions.missing")
    body = {"second_factor_required": True}
    assert problem(client.post(CHANGE, json=body, headers=csrf(client))) == (
        403,
        "permissions.missing",
    )
    assert (
        problem(client.post(CHANGE, json={"second_factor_required": 0}, headers=csrf(client)))[0]
        == 422
    )


async def test_password_step_up_is_refused_once_there_is_a_second_factor_or_a_policy(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, email_in(tenant, "strict"))
    use(client, await signed_in(company_engine, tenant, who, "password+totp"))
    response = client.post(
        "/api/auth/step-up/password", json={"password": PASSWORD}, headers=csrf(client)
    )
    assert problem(response) == (403, "auth.second_factor_needed")


async def test_a_wrong_password_at_step_up_is_counted(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID
) -> None:
    email = email_in(relaxed, "stepwrong")
    await account(company_engine, relaxed, email)
    assert attempt(client, email, PASSWORD).json()["next"] == "signed_in"
    response = client.post(
        "/api/auth/step-up/password", json={"password": WRONG}, headers=csrf(client)
    )
    assert problem(response) == (422, "auth.step_up_failed")


async def test_the_last_second_factor_can_be_removed_while_it_is_optional(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "optout")
    who = await account(company_engine, relaxed, email)
    assert attempt(client, email, PASSWORD).json()["next"] == "signed_in"
    stepped_up(owner, client)
    secret = write(client, "/totp").json()["secret"]
    assert write(client, "/totp/confirm", {"code": pyotp.TOTP(secret).now()}).status_code == 200
    write(client, "/recovery-codes")
    unhurried(owner, who)
    stepped_up(owner, client)
    removed = write(client, "/totp/remove")
    assert removed.status_code == 200
    assert factors(client)["authenticator"] is False
    assert count(owner, TotpCredential, who) == 0
    assert count(owner, RecoveryCode, who) == 0
    client.cookies.clear()
    assert attempt(client, email, PASSWORD).json()["next"] == "signed_in"


async def test_a_reset_needs_no_second_factor_for_someone_who_never_set_one_up(
    client: TestClient, company_engine: AsyncEngine, relaxed: UUID, owner: Engine
) -> None:
    email = email_in(relaxed, "forgot")
    who = await account(company_engine, relaxed, email)
    await signed_in(company_engine, relaxed, who, "password")
    backdate(owner, who)
    token = await reset_token(client, company_engine, owner, email)
    assert check(client, token).json()["factor_needed"] is False
    assert reset(client, token).status_code == 200
