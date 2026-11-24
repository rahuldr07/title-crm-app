from typing import Any
from uuid import UUID, uuid7

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from migrations.helpers import add_capabilities
from tests.auth.authenticator import Authenticator
from tests.auth.conftest import account, csrf, enrolled, signed_in, use
from tests.auth.test_links import problem, stepped_up
from tests.auth.test_reauthentication import (
    LATER,
    away,
    passkey_step_up,
    step_up,
    step_up_options,
)
from tests.auth.test_second_factor import enrol_passkey, passkey_answer
from tests.auth.test_second_factor import password as sign_in
from tests.auth.test_second_factors import held, passkey_row, register, unhurried, write
from tests.permissions.conftest import company, grant, join_role, role_of
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.auth.flows import LOOKUP, digest
from titlecrm.modules.permissions.models import (
    BuiltinRole,
    Capability,
    GrantEffect,
    Role,
    RoleGrant,
    RoleMember,
)

PASSKEY_ONLY = {
    "permissions.view",
    "permissions.manage",
    "audit.view",
    "auth.accounts.invite",
    "auth.second_factors.reset",
    "auth.sign_in_policy.manage",
    "auth.support_access.manage",
    "company.export",
    "loans.approve",
    "payroll.approve",
    "payroll.publish",
}
CHANGES = "/api/permissions/changes"


async def member(
    client: TestClient,
    engine: AsyncEngine,
    tenant: UUID,
    method: str,
    role: BuiltinRole | None = BuiltinRole.ADMIN,
) -> UUID:
    who = await account(engine, tenant, f"member-{uuid7().hex}@acme.example")
    if role is not None:
        await join_role(engine, tenant, who, role)
    use(client, await signed_in(engine, tenant, who, method))
    return who


def me(client: TestClient) -> dict[str, Any]:
    return client.get("/api/auth/me").json()


def give_leave(client: TestClient, role: UUID) -> object:
    body = {
        "grants": [
            {
                "kind": "role",
                "subject_id": str(role),
                "capability": "leave.approve",
                "effect": "allow",
            }
        ],
        "reason": "Covers the night shift",
    }
    return client.post(CHANGES, json=body, headers=csrf(client))


async def test_admin_capabilities_are_withheld_from_an_authenticator_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await member(client, company_engine, tenant, "password+totp")
    staff = await role_of(company_engine, tenant, BuiltinRole.STAFF)
    found = me(client)
    assert "permissions.manage" not in found["capabilities"]
    assert set(found["withheld"]) == PASSKEY_ONLY
    assert "roles.manage" not in found["grants"]
    stepped_up(owner, client)
    assert problem(give_leave(client, staff)) == (403, "auth.passkey_required")
    use(client, await signed_in(company_engine, tenant, who, "password+passkey"))
    assert me(client)["withheld"] == []
    assert me(client)["grants"]["roles.manage"] == "company"
    stepped_up(owner, client)
    assert problem(give_leave(client, staff)) == (201, "")


async def test_lead_capabilities_and_admin_sign_out_need_no_passkey(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await member(client, company_engine, tenant, "password+totp")
    capabilities = set(me(client)["capabilities"])
    assert {"leave.approve", "auth.sessions.revoke"} <= capabilities
    assert capabilities.isdisjoint(PASSKEY_ONLY)


async def test_a_passkey_only_capability_from_any_role_is_withheld_too(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await member(client, company_engine, tenant, "password+totp", role=None)
    auditors = uuid7()
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=auditors, tenant_id=tenant, name="Auditors"))
        await ctx.db.flush()
        ctx.db.add(
            RoleGrant(tenant_id=tenant, role_id=auditors, permission="audit.view", scope="company")
        )
        ctx.db.add(RoleMember(tenant_id=tenant, role_id=auditors, account_id=who))
    found = me(client)
    assert found["account_id"] == str(who)
    assert "audit.view" not in found["capabilities"]
    assert found["withheld"] == ["audit.view"]
    assert problem(client.get("/api/audit/entries")) == (403, "auth.passkey_required")


async def test_a_person_grant_other_than_support_gives_nothing(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    for method in ("password+passkey", "password+totp"):
        who = await member(client, company_engine, tenant, method, role=BuiltinRole.STAFF)
        await grant(company_engine, tenant, "permissions.view", GrantEffect.ALLOW, account_id=who)
        found = me(client)
        assert "permissions.view" not in found["capabilities"]
        assert "permissions.view" not in found["withheld"]


async def test_a_new_admin_signed_in_with_an_authenticator_adds_a_passkey_and_then_uses_admin_tools(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email, who, totp, at = await enrolled(client, company_engine, tenant, "newadmin")
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    assert "auth.accounts.invite" in me(client)["withheld"]
    assert step_up(client, totp.at(at + LATER)).status_code == 200
    key = Authenticator()
    assert register(client, key).status_code == 201
    assert client.post("/api/auth/sign-out").status_code == 200
    assert "passkey" in sign_in(client, email)["methods"]
    assert passkey_answer(client, key).status_code == 200
    assert me(client)["withheld"] == []
    invited = client.post(
        "/api/auth/accounts",
        json={"email": f"hire-{tenant.hex}@acme.example", "name": "Meera Iyer"},
        headers=csrf(client),
    )
    assert invited.status_code == 201


async def test_an_authenticator_session_of_an_admin_with_a_passkey_cannot_add_or_remove_passkeys(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "phished")
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    key = passkey_row(owner, tenant, who)
    stepped_up(owner, client)
    options = write(client, "/passkeys/options")
    assert problem(options) == (403, "auth.passkey_required")
    added = write(client, "/passkeys", {"credential": Authenticator().register({"challenge": ""})})
    assert problem(added) == (403, "auth.passkey_required")
    assert problem(write(client, f"/passkeys/{key}/remove")) == (403, "auth.passkey_required")
    assert held(owner, who)[1] == 1
    use(client, await signed_in(company_engine, tenant, who, "password+passkey"))
    stepped_up(owner, client)
    assert write(client, "/passkeys/options").status_code == 200
    assert write(client, f"/passkeys/{key}/remove").status_code == 200
    assert held(owner, who)[1] == 0


async def test_a_staff_member_with_a_passkey_can_change_passkeys_from_an_authenticator_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    _, who, _, _ = await enrolled(client, company_engine, tenant, "staffkey")
    key = passkey_row(owner, tenant, who)
    stepped_up(owner, client)
    assert register(client, Authenticator()).status_code == 201
    unhurried(owner, who)
    assert write(client, f"/passkeys/{key}/remove").status_code == 200
    assert held(owner, who)[1] == 1


@pytest.mark.usefixtures("answering")
async def test_a_passkey_step_up_or_unlock_does_not_make_an_authenticator_session_a_passkey_session(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"upgrade-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    sign_in(client, email)
    key = enrol_passkey(client)
    use(client, await signed_in(company_engine, tenant, who, "password+totp"))
    stepped = passkey_step_up(client, key.sign(step_up_options(client)))
    assert stepped.status_code == 200
    use(client, stepped.cookies[COOKIE])
    assert "permissions.manage" in me(client)["withheld"]
    away(owner, client)
    options = client.post("/api/auth/unlock/passkey/options").json()["options"]
    unlocked = client.post("/api/auth/unlock/passkey", json={"credential": key.sign(options)})
    assert unlocked.status_code == 200
    use(client, unlocked.cookies[COOKIE])
    assert "permissions.manage" in me(client)["withheld"]


async def test_the_last_manager_rule_counts_managers_whatever_they_signed_in_with(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await member(client, company_engine, tenant, "password+totp")
    leaving = await member(client, company_engine, tenant, "password+passkey")
    stepped_up(owner, client)
    role = await role_of(company_engine, tenant, BuiltinRole.ADMIN)
    body = {
        "memberships": [
            {"account_id": str(leaving), "kind": "role", "subject_id": str(role), "member": False}
        ],
        "reason": "Moving to another team",
    }
    response = client.post(CHANGES, json=body, headers=csrf(client))
    assert response.status_code == 201
    assert {held["account_id"] for held in response.json()["lost"]} == {str(leaving)}


def test_the_catalog_marks_exactly_the_passkey_only_capabilities(owner: Engine) -> None:
    with owner.connect() as db:
        marked = set(db.execute(select(Capability.key).where(Capability.needs_passkey)).scalars())
    assert marked == PASSKEY_ONLY | {"platform.impersonate"}


async def test_session_by_token_returns_how_the_session_signed_in_and_stays_anonymous_only(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"lookup-{tenant.hex}@acme.example")
    raw = await signed_in(company_engine, tenant, who, "password+passkey")
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("tests.lookup"))
    async with transaction(company_engine, anonymous) as ctx:
        found = (await ctx.db.execute(LOOKUP, {"hash": digest(raw)})).one()
    assert (found.account_id, found.method) == (who, "password+passkey")
    scoped = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests.lookup"), tenant_id=tenant)
    with pytest.raises(DBAPIError) as refused:
        async with transaction(company_engine, scoped) as ctx:
            await ctx.db.execute(LOOKUP, {"hash": digest(raw)})
    assert getattr(refused.value.orig, "sqlstate", None) == "42501"


async def test_add_capabilities_marks_new_ones_passkey_only_when_asked(owner: Engine) -> None:
    with owner.connect() as db, db.begin():
        with Operations.context(MigrationContext.configure(db)):
            add_capabilities(("tests.admin_only", "Admins only", ["admin"]), passkey=True)
            add_capabilities(("tests.floor", "Anyone on the floor", ["lead"]))
        marked = dict(
            db.execute(
                text(
                    "SELECT key, needs_passkey FROM capabilities"
                    " WHERE key IN ('tests.admin_only', 'tests.floor')"
                )
            )
            .tuples()
            .all()
        )
        assert marked == {"tests.admin_only": True, "tests.floor": False}
        db.rollback()


async def test_the_session_carries_scoped_grants_beside_the_old_keys(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    await member(client, company_engine, tenant, "password+passkey", role=BuiltinRole.STAFF)
    response = client.get("/api/auth/me")
    found = response.json()
    assert "orders.view" in found["capabilities"]
    assert found["grants"] == {
        "chat.use": "own",
        "orders.charges": "own",
        "orders.move": "own",
        "orders.read_all": "company",
        "orders.view": "own",
        "orders.work": "own",
        "quality.rate": "own",
    }
    assert [(role["name"], role["primary"], role["ends_at"]) for role in found["roles"]] == [
        ("Staff", True, None)
    ]
    assert response.headers["X-Access-Version"] == found["access_version"]
    await member(client, company_engine, tenant, "password+passkey", role=BuiltinRole.LEAD)
    found = me(client)
    assert (found["grants"]["orders.view"], found["grants"]["leave.approve"]) == (
        "department",
        "department",
    )
