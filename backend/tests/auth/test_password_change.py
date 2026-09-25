from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    attempt,
    breach_range,
    breached,
    csrf,
    enrolled,
    events,
    guard,
    session_of,
    set_guard,
    signed_in,
)
from tests.auth.test_links import NEW, check, live_sessions, mails, open_challenges, pending
from titlecrm.modules.auth.dependencies import COOKIE, DEVICE_COOKIE
from titlecrm.modules.auth.models import Account, AccountSession, EmailKind
from titlecrm.modules.auth.rules import LinkPurpose


def change(client: TestClient, current: str = PASSWORD, secret: str = NEW, **headers: str) -> Any:
    return client.post(
        "/api/auth/password",
        json={"current_password": current, "password": secret},
        headers=headers or csrf(client),
    )


def stored(owner: Engine, who: UUID) -> str | None:
    with owner.connect() as db:
        return db.execute(select(Account.password_hash).where(Account.id == who)).scalar_one()


async def test_changing_the_password_keeps_this_session_and_ends_the_others(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "change")
    here = session_of(owner, client.cookies[COOKIE])
    await signed_in(company_engine, tenant, who)
    token = await pending(company_engine, owner, tenant, who, LinkPurpose.RESET)
    headers = csrf(client)
    attempt(client, email, PASSWORD)
    assert (live_sessions(owner, who), open_challenges(owner, who)) == (2, 1)
    response = change(client, **headers)
    assert (response.status_code, response.json()) == (200, {"next": "done"})
    assert client.get("/api/auth/me").status_code == 200
    with owner.connect() as db:
        live = db.execute(
            select(AccountSession.id).where(
                AccountSession.account_id == who, AccountSession.revoked_at.is_(None)
            )
        ).scalars()
        assert list(live) == [here]
    assert open_challenges(owner, who) == 0
    assert check(client, token).status_code == 410
    assert len(mails(owner, who, EmailKind.CHANGED)) == 1
    assert attempt(client, email, NEW).status_code == 200


async def test_a_wrong_current_password_is_refused_and_counted(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "wrong")
    client.cookies.delete(DEVICE_COOKIE)
    before, counted = events(owner, "password_change.failed"), guard(owner, who)[0]
    response = change(client, current="not the password at all")
    assert (response.status_code, response.json()["code"]) == (422, "auth.wrong_password")
    assert events(owner, "password_change.failed") == before + 1
    assert guard(owner, who)[0] == counted + 1


async def test_a_password_change_waits_while_the_account_does(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "waits")
    client.cookies.delete(DEVICE_COOKIE)
    set_guard(owner, tenant, who, 7, datetime.now(UTC) + timedelta(minutes=10))
    response = change(client)
    assert (response.status_code, response.json()["code"]) == (429, "auth.wait")


async def test_a_new_password_is_screened_like_any_other(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "screened")
    before, counted = stored(owner, who), guard(owner, who)
    weak = change(client, secret="short")
    assert (weak.status_code, weak.json()["code"]) == (422, "auth.weak_password")
    breach_range(monkeypatch, breached(NEW))
    found = change(client)
    assert (found.status_code, found.json()["code"]) == (422, "auth.breached_password")
    assert (stored(owner, who), guard(owner, who)) == (before, counted)


async def test_changing_the_password_needs_the_cross_site_token(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await enrolled(client, company_engine, tenant, "csrf")
    response = change(client, **{"x-csrf-token": "forged"})
    assert (response.status_code, response.json()["code"]) == (403, "auth.csrf")
