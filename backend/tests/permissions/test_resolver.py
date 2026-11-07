from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid7

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import Connection, Engine, delete, insert, select, text, update
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from migrations.helpers import add_capabilities, remove_capabilities
from tests.architecture.test_catalog import scoped
from tests.conftest import provision
from tests.permissions.conftest import (
    OWNER,
    PROCESSOR,
    TEAM_LEAD,
    company,
    grant,
    held,
    join_role,
    person,
    resolved,
    role_of,
    second,
)
from titlecrm.core.catalogue import (
    IMPERSONATE,
    OWNER_GRANTS,
    PERMISSIONS,
    TEMPLATES,
    PermissionScope,
)
from titlecrm.core.context import Resolved
from titlecrm.core.database import transaction
from titlecrm.modules.auth.models import AccountStatus
from titlecrm.modules.permissions.models import (
    EFFECTIVE_GRANTS,
    GRANT_SOURCES,
    BuiltinRole,
    Capability,
    Grant,
    GrantEffect,
    PermissionEntry,
    PermissionEvent,
    Role,
    RoleGrant,
    RoleMember,
    RoleTemplate,
)

ALLOW = GrantEffect.ALLOW


def scopes(found: Resolved) -> dict[str, PermissionScope]:
    return dict(found.grants or {})


DEPT, COMP = PermissionScope.DEPARTMENT, PermissionScope.COMPANY


async def grants_of_role(engine: AsyncEngine, tenant: UUID, key: BuiltinRole) -> dict[str, str]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        rows = await ctx.db.execute(
            select(RoleGrant.permission, RoleGrant.scope)
            .join(Role, Role.id == RoleGrant.role_id)
            .where(Role.key == key)
        )
        return {permission: scope.value for permission, scope in rows.tuples()}


async def custom_role(engine: AsyncEngine, tenant: UUID, grants: dict[str, str]) -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=made, tenant_id=tenant, name=f"Role {made.hex[:8]}"))
        await ctx.db.flush()
        for permission, scope in grants.items():
            ctx.db.add(
                RoleGrant(tenant_id=tenant, role_id=made, permission=permission, scope=scope)
            )
    return made


async def test_a_new_company_gets_an_owner_a_lead_and_a_staff_role(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        roles = (
            await ctx.db.execute(
                select(Role.key, Role.name, Role.is_owner, Role.template_key).order_by(Role.name)
            )
        ).all()
    assert [tuple(row) for row in roles] == [
        (BuiltinRole.ADMIN, "Company admin", True, None),
        (BuiltinRole.LEAD, "Lead", False, "lead"),
        (BuiltinRole.STAFF, "Staff", False, "processor"),
    ]


async def test_built_in_roles_take_the_team_lead_and_processor_templates(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    def plain(key: str) -> dict[str, str]:
        return {k: v.value for k, v in TEMPLATES[key].grants.items()}

    assert await grants_of_role(company_engine, tenant, BuiltinRole.LEAD) == plain("lead")
    assert await grants_of_role(company_engine, tenant, BuiltinRole.STAFF) == plain("processor")
    assert await grants_of_role(company_engine, tenant, BuiltinRole.ADMIN) == {}


async def test_the_owner_holds_every_permission_at_its_widest_scope(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    first = await person(company_engine, tenant)
    await join_role(company_engine, tenant, first, BuiltinRole.ADMIN)
    found = await resolved(company_engine, tenant, first)
    assert scopes(found) == OWNER_GRANTS
    assert found.held == OWNER
    assert IMPERSONATE not in found.held
    assert [(role.name, role.primary, role.ends_at) for role in found.roles] == [
        ("Company admin", True, None)
    ]


async def test_the_owner_holds_a_permission_added_later(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    first = await person(company_engine, tenant)
    await join_role(company_engine, tenant, first, BuiltinRole.ADMIN)
    with owner.connect() as db, db.begin():
        db.execute(
            insert(PermissionEntry).values(
                key="tests.later",
                area="company",
                level="switch",
                sensitive=False,
                needs_passkey=False,
                added_in=datetime.now(UTC).date(),
            )
        )
        db.execute(
            text(
                "INSERT INTO permission_scopes VALUES"
                " ('tests.later', 'own'), ('tests.later', 'company')"
            )
        )
    try:
        assert scopes(await resolved(company_engine, tenant, first))["tests.later"] == COMP
    finally:
        with owner.connect() as db, db.begin():
            db.execute(text("DELETE FROM permission_scopes WHERE permission = 'tests.later'"))
            db.execute(delete(PermissionEntry).where(PermissionEntry.key == "tests.later"))


async def test_lead_and_staff_resolve_to_their_templates_old_keys(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    lead, other = await person(company_engine, tenant), await person(company_engine, tenant)
    await join_role(company_engine, tenant, lead, BuiltinRole.LEAD)
    await join_role(company_engine, tenant, other, BuiltinRole.STAFF)
    assert await held(company_engine, tenant, lead) == TEAM_LEAD
    assert await held(company_engine, tenant, other) == PROCESSOR
    assert scopes(await resolved(company_engine, tenant, lead))["leave.approve"] == DEPT


async def test_two_live_roles_combine_at_the_widest_scope(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.LEAD)
    cover = await custom_role(
        company_engine, tenant, {"leave.approve": "company", "pay.view": "company"}
    )
    await second(company_engine, tenant, who, cover, datetime.now(UTC) + timedelta(days=3))
    found = await resolved(company_engine, tenant, who)
    assert (scopes(found)["leave.approve"], scopes(found)["pay.view"]) == (COMP, COMP)
    assert scopes(found)["orders.view"] == DEPT
    assert "payroll.view" in found.held
    assert [role.primary for role in found.roles] == [True, False]


async def test_an_expired_second_role_gives_nothing_at_once(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    cover = await custom_role(company_engine, tenant, {"pay.view": "company"})
    await second(company_engine, tenant, who, cover, datetime.now(UTC) - timedelta(minutes=1))
    found = await resolved(company_engine, tenant, who)
    assert "pay.view" not in scopes(found)
    assert found.held == PROCESSOR
    assert [role.primary for role in found.roles] == [True]


async def test_the_access_version_moves_with_any_change_to_roles_grants_or_role_names(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    first = (await resolved(company_engine, tenant, who)).version
    assert first == (await resolved(company_engine, tenant, who)).version
    staff = await role_of(company_engine, tenant, BuiltinRole.STAFF)
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(RoleGrant(tenant_id=tenant, role_id=staff, permission="leads.view", scope="own"))
    widened = (await resolved(company_engine, tenant, who)).version
    assert widened != first
    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(update(Role).where(Role.id == staff).values(name="Processor"))
    renamed = await resolved(company_engine, tenant, who)
    assert renamed.version not in (first, widened)
    assert [role.name for role in renamed.roles] == ["Processor"]


async def test_passkey_permissions_are_held_back_from_a_password_session(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    first = await person(company_engine, tenant)
    await join_role(company_engine, tenant, first, BuiltinRole.ADMIN)
    found = await resolved(company_engine, tenant, first, passkey_session=False)
    passkey_only = {key for key, row in PERMISSIONS.items() if row.passkey}
    assert passkey_only.isdisjoint(scopes(found))
    assert {"permissions.manage", "payroll.approve"} <= found.withheld
    assert "roles.view" in scopes(found)


async def test_a_disabled_account_holds_nothing_and_has_no_sources(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    gone = await person(company_engine, tenant, AccountStatus.DISABLED)
    await join_role(company_engine, tenant, gone, BuiltinRole.ADMIN)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        sources = (
            await ctx.db.execute(select(GRANT_SOURCES).where(GRANT_SOURCES.c.account_id == gone))
        ).all()
    found = await resolved(company_engine, tenant, gone)
    assert (found.held, scopes(found), sources) == (frozenset(), {}, [])


async def test_grants_in_another_company_are_invisible(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    elsewhere = await provision(company_engine)
    theirs = await person(company_engine, elsewhere)
    await join_role(company_engine, elsewhere, theirs, BuiltinRole.ADMIN)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        effective = (await ctx.db.execute(select(EFFECTIVE_GRANTS))).all()
        sources = (await ctx.db.execute(select(GRANT_SOURCES))).all()
    assert (effective, sources) == ([], [])
    assert await held(company_engine, tenant, theirs) == frozenset()


async def test_platform_impersonation_stays_a_person_grant(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    await grant(company_engine, tenant, IMPERSONATE, ALLOW, account_id=who)
    assert await held(company_engine, tenant, who) == PROCESSOR | {IMPERSONATE}


async def test_a_role_grant_needs_a_catalogue_permission_at_an_offered_scope(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    with pytest.raises(IntegrityError, match="fk_role_grants_permission_scope"):
        await custom_role(company_engine, tenant, {"orders.fly": "company"})
    with pytest.raises(IntegrityError, match="fk_role_grants_permission_scope"):
        await custom_role(company_engine, tenant, {"orders.create": "own"})
    elsewhere = await provision(company_engine)
    theirs = await role_of(company_engine, elsewhere, BuiltinRole.LEAD)
    with pytest.raises(IntegrityError, match="fk_role_grants_tenant_id_role_id_roles"):
        async with transaction(company_engine, company(tenant)) as ctx:
            ctx.db.add(
                RoleGrant(tenant_id=tenant, role_id=theirs, permission="leads.view", scope="own")
            )


async def test_a_person_holds_at_most_two_roles_and_the_job_role_never_ends(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    with pytest.raises(IntegrityError, match="uq_role_members_primary"):
        await join_role(company_engine, tenant, who, BuiltinRole.LEAD)
    await second(
        company_engine, tenant, who, await role_of(company_engine, tenant, BuiltinRole.LEAD)
    )
    with pytest.raises(IntegrityError, match="uq_role_members_second"):
        await second(company_engine, tenant, who, await custom_role(company_engine, tenant, {}))
    with pytest.raises(IntegrityError, match="ck_role_members_primary_undated"):
        async with transaction(company_engine, company(tenant)) as ctx:
            await ctx.db.execute(
                update(RoleMember)
                .where(RoleMember.account_id == who, RoleMember.is_primary)
                .values(ends_at=datetime.now(UTC) + timedelta(days=1))
            )


async def test_one_owner_role_per_company(company_engine: AsyncEngine, tenant: UUID) -> None:
    with pytest.raises(IntegrityError, match="uq_roles_owner"):
        async with transaction(company_engine, company(tenant)) as ctx:
            ctx.db.add(Role(tenant_id=tenant, name="Second owner", is_owner=True))


async def test_the_app_role_cannot_change_the_catalogues_or_rewrite_permission_events(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    writes = [
        insert(Capability).values(key="orders.fly", description="Fly"),
        update(Capability).values(description="Changed"),
        update(PermissionEntry).values(sensitive=True),
        update(RoleTemplate).values(name="Changed"),
        update(PermissionEvent).values(reason="rewritten"),
        delete(PermissionEvent),
    ]
    for write in writes:
        with pytest.raises(DBAPIError, match="permission denied"):
            async with transaction(company_engine, company(tenant)) as ctx:
                await ctx.db.execute(write)
    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(
            insert(PermissionEvent).values(
                id=uuid7(), tenant_id=tenant, reason="kept", detail={"change": {}}
            )
        )


async def test_install_default_roles_is_not_executable_by_the_app_role(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with transaction(company_engine, company(tenant)) as ctx:
            await ctx.db.execute(text("SELECT install_default_roles(:id)"), {"id": tenant})


def granted(db: Connection, tenant: UUID, capability: str) -> set[BuiltinRole | None]:
    return set(
        db.execute(
            select(Role.key)
            .join(Grant, Grant.role_id == Role.id)
            .where(Role.tenant_id == tenant, Grant.capability == capability)
        ).scalars()
    )


async def test_a_later_capability_backfills_default_grants_but_restores_no_removed_one(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    with owner.connect() as db, db.begin():
        scoped(db, tenant)
        with Operations.context(MigrationContext.configure(db)):
            add_capabilities(
                ("tests.later", "A later capability", ["admin", "lead"]),
                ("loans.approve_extra", "Also later", []),
            )
        assert granted(db, tenant, "tests.later") == {BuiltinRole.ADMIN, BuiltinRole.LEAD}
        assert granted(db, tenant, "loans.approve") == set()
        assert granted(db, tenant, "loans.approve_extra") == set()
        db.rollback()


async def test_remove_capabilities_drops_the_grants_then_the_catalog_rows(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    with owner.connect() as db, db.begin():
        scoped(db, tenant)
        with Operations.context(MigrationContext.configure(db)):
            remove_capabilities("loans.approve", "payroll.publish")
        grants = db.execute(
            select(Grant.id).where(Grant.capability.in_(["loans.approve", "payroll.publish"]))
        ).all()
        catalog = db.execute(
            select(Capability.key).where(Capability.key.in_(["loans.approve", "payroll.publish"]))
        ).all()
        assert (grants, catalog) == ([], [])
        db.rollback()
