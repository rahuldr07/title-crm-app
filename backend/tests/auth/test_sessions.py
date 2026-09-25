from datetime import timedelta
from typing import Any
from uuid import UUID

from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    account,
    attempt,
    csrf,
    enrolled,
    session_of,
    set_guard,
    signed_in,
)
from titlecrm.modules.auth.dependencies import COOKIE, DEVICE_COOKIE
from titlecrm.modules.auth.flows import digest
from titlecrm.modules.auth.models import AccountSession, KnownDevice


def change(owner: Engine, session: UUID, **values: Any) -> None:
    with owner.begin() as db:
        db.execute(update(AccountSession).where(AccountSession.id == session).values(**values))


def use(client: TestClient, raw: str) -> None:
    client.cookies.clear()
    client.cookies.set(COOKIE, raw)


async def test_the_device_list_shows_only_my_live_sessions_and_marks_this_one(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"list-{tenant.hex}@acme.example")
    other = await account(company_engine, tenant, f"other-{tenant.hex}@acme.example")
    await signed_in(company_engine, tenant, other)
    revoked, ended, idle, live = [
        session_of(owner, await signed_in(company_engine, tenant, who)) for _ in range(4)
    ]
    raw = await signed_in(company_engine, tenant, who)
    mine = session_of(owner, raw)
    change(owner, revoked, revoked_at=func.now())
    change(owner, ended, expires_at=func.now() - timedelta(minutes=1))
    change(owner, idle, last_seen_at=func.now() - timedelta(minutes=16))
    use(client, raw)
    listed = client.get("/api/auth/sessions").json()
    assert [(row["id"], row["current"], row["locked"]) for row in listed] == [
        (str(mine), True, False),
        (str(live), False, False),
        (str(idle), False, True),
    ]
    assert {(row["method"], row["user_agent"]) for row in listed} == {("password+totp", "pytest")}


async def test_revoking_my_other_session_signs_it_out(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"other-out-{tenant.hex}@acme.example")
    elsewhere = await signed_in(company_engine, tenant, who)
    use(client, await signed_in(company_engine, tenant, who))
    target = session_of(owner, elsewhere)
    response = client.post(f"/api/auth/sessions/{target}/revoke", headers=csrf(client))
    assert response.json() == {"next": "revoked"}
    assert client.get("/api/auth/me").status_code == 200
    use(client, elsewhere)
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def test_revoking_this_session_clears_its_cookie(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"self-out-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, who)
    use(client, raw)
    response = client.post(
        f"/api/auth/sessions/{session_of(owner, raw)}/revoke", headers=csrf(client)
    )
    assert response.json() == {"next": "signed_out"}
    assert f'{COOKIE}="";' in response.headers["set-cookie"]
    use(client, raw)
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def test_i_cannot_revoke_someone_elses_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    victim = await account(company_engine, tenant, f"victim-{tenant.hex}@acme.example")
    theirs = await signed_in(company_engine, tenant, victim)
    who = await account(company_engine, tenant, f"meddler-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, who))
    response = client.post(
        f"/api/auth/sessions/{session_of(owner, theirs)}/revoke", headers=csrf(client)
    )
    assert (response.status_code, response.json()["code"]) == (404, "auth.session_not_found")
    use(client, theirs)
    assert client.get("/api/auth/me").status_code == 200


async def test_sign_out_everywhere_ends_every_session_and_forgets_other_devices(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, totp, at = await enrolled(client, company_engine, tenant, "everywhere")
    other = TestClient(client.app, base_url="https://testserver")
    assert attempt(other, email, PASSWORD).status_code == 200
    code = {"code": totp.at(at + timedelta(seconds=30))}
    assert other.post("/api/auth/sign-in/totp", json=code).status_code == 200
    elsewhere = await signed_in(company_engine, tenant, who)
    mine = digest(client.cookies[DEVICE_COOKIE])
    response = client.post("/api/auth/sign-out-everywhere", headers=csrf(client))
    assert response.json() == {"next": "signed_out"}
    assert DEVICE_COOKIE not in response.headers["set-cookie"]
    assert DEVICE_COOKIE in client.cookies
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"
    use(client, elsewhere)
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"
    with owner.connect() as db:
        remembered = db.execute(
            select(KnownDevice.token_hash).where(KnownDevice.account_id == who)
        ).scalars()
        assert list(remembered) == [mine]


async def test_after_sign_out_everywhere_this_browser_still_signs_in_to_a_disabled_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email, who, _, _ = await enrolled(client, company_engine, tenant, "keeper")
    set_guard(owner, tenant, who, 50)
    assert client.post("/api/auth/sign-out-everywhere", headers=csrf(client)).status_code == 200
    assert attempt(client, email, PASSWORD).json()["next"] == "second_factor"


async def test_a_challenge_opened_before_sign_out_everywhere_cannot_finish(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email, _, totp, at = await enrolled(client, company_engine, tenant, "late")
    outsider = TestClient(client.app, base_url="https://testserver")
    assert attempt(outsider, email, PASSWORD).status_code == 200
    client.post("/api/auth/sign-out-everywhere", headers=csrf(client))
    late = outsider.post(
        "/api/auth/sign-in/totp", json={"code": totp.at(at + timedelta(seconds=30))}
    )
    assert (late.status_code, late.json()["code"]) == (401, "auth.challenge_expired")


async def test_session_changes_need_the_cross_site_token(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"token-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, who)
    use(client, raw)
    for path in (
        f"/api/auth/sessions/{session_of(owner, raw)}/revoke",
        "/api/auth/sign-out-everywhere",
    ):
        refused = client.post(path)
        assert (refused.status_code, refused.json()["code"]) == (403, "auth.csrf")
    assert client.get("/api/auth/me").status_code == 200


async def test_an_idle_session_answers_session_idle_and_an_ended_one_session_expired(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"idle-end-{tenant.hex}@acme.example")
    idle = await signed_in(company_engine, tenant, who)
    ended = await signed_in(company_engine, tenant, who)
    change(owner, session_of(owner, idle), last_seen_at=func.now() - timedelta(minutes=16))
    change(owner, session_of(owner, ended), expires_at=func.now() - timedelta(minutes=1))
    use(client, idle)
    assert client.get("/api/auth/me").json()["code"] == "auth.session_idle"
    use(client, ended)
    assert client.get("/api/auth/me").json()["code"] == "auth.session_expired"
