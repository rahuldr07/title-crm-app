from uuid import UUID, uuid7

from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import account, csrf, events, link_token, signed_in, use
from tests.auth.test_links import change_email, confirm, problem
from tests.conftest import provision
from tests.permissions.conftest import join_role
from titlecrm.modules.permissions.models import BuiltinRole


async def sign_in_as(
    client: TestClient, engine: AsyncEngine, tenant: UUID, role: BuiltinRole | None
) -> dict[str, str]:
    who = await account(engine, tenant, f"actor-{uuid7().hex}@acme.example")
    if role is not None:
        await join_role(engine, tenant, who, role)
    use(client, await signed_in(engine, tenant, who, "password+passkey"))
    return csrf(client)


def sign_out(client: TestClient, target: UUID, headers: dict[str, str]) -> tuple[int, object]:
    response = client.post(f"/api/auth/accounts/{target}/sign-out", headers=headers)
    body = response.json()
    return response.status_code, body.get("code", body)


async def test_an_admin_signs_out_every_session_of_another_account(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    target = await account(company_engine, tenant, f"target-{tenant.hex}@acme.example")
    first, second = [await signed_in(company_engine, tenant, target) for _ in range(2)]
    before = events(owner, "sessions.revoked_by_admin")
    headers = await sign_in_as(client, company_engine, tenant, BuiltinRole.ADMIN)
    assert sign_out(client, target, headers) == (200, {"revoked": 2})
    assert events(owner, "sessions.revoked_by_admin") == before + 1
    for raw in (first, second):
        use(client, raw)
        assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def test_revoking_needs_auth_sessions_revoke(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    target = await account(company_engine, tenant, f"kept-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, target)
    headers = await sign_in_as(client, company_engine, tenant, BuiltinRole.LEAD)
    assert sign_out(client, target, headers) == (403, "permissions.missing")
    use(client, raw)
    assert client.get("/api/auth/me").status_code == 200


async def test_revoking_an_account_in_another_company_is_404(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    elsewhere = await provision(company_engine)
    target = await account(company_engine, elsewhere, f"far-{elsewhere.hex}@acme.example")
    raw = await signed_in(company_engine, elsewhere, target)
    headers = await sign_in_as(client, company_engine, tenant, BuiltinRole.ADMIN)
    assert sign_out(client, target, headers) == (404, "auth.account_not_found")
    assert sign_out(client, uuid7(), headers) == (404, "auth.account_not_found")
    use(client, raw)
    assert client.get("/api/auth/me").status_code == 200


async def test_an_admin_sign_out_revokes_a_pending_email_change(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    target = await account(company_engine, tenant, f"hijacked-{tenant.hex}@acme.example")
    use(client, await signed_in(company_engine, tenant, target))
    await change_email(client, owner, f"attacker-{tenant.hex}@acme.example")
    token = await link_token(company_engine, owner, target)
    headers = await sign_in_as(client, company_engine, tenant, BuiltinRole.ADMIN)
    assert sign_out(client, target, headers) == (200, {"revoked": 1})
    assert problem(confirm(client, token)) == (410, "auth.link_expired")
