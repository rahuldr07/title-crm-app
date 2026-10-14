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
    ADMIN,
    LEAD,
    STAFF,
    company,
    grant,
    held,
    join_department,
    join_role,
    new_department,
    person,
    role_of,
)
from titlecrm.core.database import transaction
from titlecrm.modules.auth.models import AccountStatus
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    SOURCES,
    BuiltinRole,
    Capability,
    Grant,
    GrantEffect,
    PermissionEvent,
    Role,
)

ALLOW, DENY = GrantEffect.ALLOW, GrantEffect.DENY


async def role_grants(engine: AsyncEngine, tenant: UUID) -> dict[str, set[str]]:
    found: dict[str, set[str]] = {}
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        rows = await ctx.db.execute(
            select(Role.key, Grant.capability).join(Grant, Grant.role_id == Role.id)
        )
        for key, capability in rows.tuples():
            found.setdefault(str(key), set()).add(capability)
    return found


async def test_a_new_company_gets_admin_lead_and_staff_roles(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        roles = (await ctx.db.execute(select(Role.key, Role.name).order_by(Role.name))).all()
    assert [tuple(row) for row in roles] == [
        (BuiltinRole.ADMIN, "Company admin"),
        (BuiltinRole.LEAD, "Lead"),
        (BuiltinRole.STAFF, "Staff"),
    ]


async def test_default_grants_follow_the_owner_decisions(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    assert await role_grants(company_engine, tenant) == {
        "admin": set(ADMIN),
        "lead": set(LEAD),
        "staff": set(STAFF),
    }


async def test_joining_the_admin_role_is_all_a_first_account_needs(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    first = await person(company_engine, tenant)
    await join_role(company_engine, tenant, first, BuiltinRole.ADMIN)
    capabilities = await held(company_engine, tenant, first)
    assert {"permissions.manage", "auth.accounts.invite", "audit.view"} <= capabilities
    assert capabilities == ADMIN


async def test_a_role_grant_reaches_its_members_only(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    lead, other = await person(company_engine, tenant), await person(company_engine, tenant)
    await join_role(company_engine, tenant, lead, BuiltinRole.LEAD)
    await join_role(company_engine, tenant, other, BuiltinRole.STAFF)
    assert await held(company_engine, tenant, lead) == LEAD
    assert await held(company_engine, tenant, other) == STAFF


async def test_a_deny_in_one_department_beats_an_allow_in_another(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    both, only = await person(company_engine, tenant), await person(company_engine, tenant)
    allowing = await new_department(company_engine, tenant)
    denying = await new_department(company_engine, tenant)
    for department in (allowing, denying):
        await join_department(company_engine, tenant, both, department)
    await join_department(company_engine, tenant, only, allowing)
    await grant(company_engine, tenant, "loans.approve", ALLOW, department_id=allowing)
    await grant(company_engine, tenant, "loans.approve", DENY, department_id=denying)
    assert await held(company_engine, tenant, both) == frozenset()
    assert await held(company_engine, tenant, only) == {"loans.approve"}


async def test_a_person_deny_beats_a_role_allow(company_engine: AsyncEngine, tenant: UUID) -> None:
    lead = await person(company_engine, tenant)
    await join_role(company_engine, tenant, lead, BuiltinRole.LEAD)
    await grant(company_engine, tenant, "leave.approve", DENY, account_id=lead)
    assert await held(company_engine, tenant, lead) == LEAD - {"leave.approve"}


async def test_a_person_allow_does_not_lift_a_department_deny(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who, department = (
        await person(company_engine, tenant),
        await new_department(company_engine, tenant),
    )
    await join_department(company_engine, tenant, who, department)
    await grant(company_engine, tenant, "payroll.approve", DENY, department_id=department)
    await grant(company_engine, tenant, "payroll.approve", ALLOW, account_id=who)
    assert await held(company_engine, tenant, who) == frozenset()


async def test_a_disabled_account_holds_nothing_and_has_no_sources(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    gone = await person(company_engine, tenant, AccountStatus.DISABLED)
    await join_role(company_engine, tenant, gone, BuiltinRole.ADMIN)
    await grant(company_engine, tenant, "loans.approve", ALLOW, account_id=gone)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        sources = (await ctx.db.execute(select(SOURCES).where(SOURCES.c.account_id == gone))).all()
    assert (await held(company_engine, tenant, gone), sources) == (frozenset(), [])


async def test_grants_in_another_company_are_invisible(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    elsewhere = await provision(company_engine)
    theirs = await person(company_engine, elsewhere)
    await join_role(company_engine, elsewhere, theirs, BuiltinRole.ADMIN)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        effective = (await ctx.db.execute(select(EFFECTIVE))).all()
        sources = (await ctx.db.execute(select(SOURCES))).all()
    assert (effective, sources) == ([], [])
    assert await held(company_engine, tenant, theirs) == frozenset()


async def test_a_grant_to_another_companys_role_or_account_is_refused(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    elsewhere = await provision(company_engine)
    their_role = await role_of(company_engine, elsewhere, BuiltinRole.ADMIN)
    their_account = await person(company_engine, elsewhere)
    with pytest.raises(IntegrityError, match="fk_grants_tenant_id_role_id_roles"):
        await grant(company_engine, tenant, "loans.approve", ALLOW, role_id=their_role)
    with pytest.raises(IntegrityError, match="fk_grants_tenant_id_account_id_accounts"):
        await grant(company_engine, tenant, "loans.approve", ALLOW, account_id=their_account)


async def test_a_grant_needs_a_catalog_capability_and_exactly_one_subject(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await person(company_engine, tenant)
    with pytest.raises(IntegrityError, match="fk_grants_capability_capabilities"):
        await grant(company_engine, tenant, "orders.fly", ALLOW, account_id=who)
    with pytest.raises(IntegrityError, match="ck_grants_one_subject"):
        await grant(company_engine, tenant, "loans.approve", ALLOW)
    with pytest.raises(IntegrityError, match="ck_grants_one_subject"):
        await grant(
            company_engine,
            tenant,
            "loans.approve",
            ALLOW,
            account_id=who,
            department_id=await new_department(company_engine, tenant),
        )


async def test_the_app_role_cannot_change_the_catalog_or_rewrite_permission_events(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    writes = [
        insert(Capability).values(key="orders.fly", description="Fly"),
        update(Capability).values(description="Changed"),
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
        db.execute(
            delete(Grant).where(Grant.tenant_id == tenant, Grant.capability == "loans.approve")
        )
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
