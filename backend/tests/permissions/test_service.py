import asyncio
from collections.abc import Awaitable, Callable
from datetime import timedelta
from typing import Any
from uuid import UUID, uuid7

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.permissions.conftest import (
    TEAM_LEAD,
    company,
    held,
    join_role,
    new_department,
    person,
    role_of,
    signed_in_as,
)
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, Unauthorized
from titlecrm.modules.auth.models import AccountStatus
from titlecrm.modules.permissions import service
from titlecrm.modules.permissions.models import BuiltinRole, Role
from titlecrm.modules.permissions.schemas import (
    PermissionChangeCreate,
    PermissionChangeOut,
    PermissionImpactPreview,
)

MANAGE = "permissions.manage"
REASON = "Asha now runs the Pune floor"
type Setup = Callable[[AsyncEngine, UUID, UUID], Awaitable[dict[str, Any]]]


def edit(kind: str, subject: UUID, capability: str, effect: str | None) -> dict[str, Any]:
    return {"kind": kind, "subject_id": str(subject), "capability": capability, "effect": effect}


def member(account: UUID, kind: str, subject: UUID, *, joined: bool) -> dict[str, Any]:
    return {"account_id": str(account), "kind": kind, "subject_id": str(subject), "member": joined}


def body(
    *grants: dict[str, Any], memberships: tuple[dict[str, Any], ...] = ()
) -> PermissionChangeCreate:
    return PermissionChangeCreate.model_validate(
        {"grants": list(grants), "memberships": list(memberships), "reason": REASON}
    )


async def change(
    engine: AsyncEngine, ctx: RequestContext, request: PermissionChangeCreate
) -> PermissionChangeOut:
    async with transaction(engine, ctx) as scoped:
        return await service.change_permissions(scoped, request)


async def preview(
    engine: AsyncEngine, ctx: RequestContext, request: PermissionChangeCreate
) -> PermissionImpactPreview:
    async with transaction(engine, ctx) as scoped:
        return await service.preview_change(scoped, request)


def pairs(found: PermissionImpactPreview | PermissionChangeOut) -> tuple[list[Any], list[Any]]:
    return (
        [(held.account_id, held.capability) for held in found.gained],
        [(held.account_id, held.capability) for held in found.lost],
    )


def written(owner: Engine, tenant: UUID) -> tuple[int, int, int, int]:
    with owner.connect() as db:
        return tuple(
            db.execute(
                text(
                    "SELECT (SELECT count(*) FROM role_grants WHERE tenant_id = :t),"
                    " (SELECT count(*) FROM role_members WHERE tenant_id = :t),"
                    " (SELECT count(*) FROM permission_events WHERE tenant_id = :t),"
                    " (SELECT count(*) FROM audit_log WHERE tenant_id = :t)"
                ),
                {"t": tenant},
            ).one()
        )


async def admin(engine: AsyncEngine, tenant: UUID) -> UUID:
    made = await person(engine, tenant)
    await join_role(engine, tenant, made, BuiltinRole.ADMIN)
    return made


async def lead(engine: AsyncEngine, tenant: UUID) -> UUID:
    made = await person(engine, tenant)
    await join_role(engine, tenant, made, BuiltinRole.LEAD)
    return made


async def empty_role(engine: AsyncEngine, tenant: UUID, name: str = "Approvers") -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=made, tenant_id=tenant, name=name))
    return made


async def test_changing_permissions_needs_permissions_manage(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, who)
    with pytest.raises(Forbidden) as refused:
        await change(company_engine, ctx, body(edit("role", lead_role, MANAGE, "allow")))
    assert refused.value.code == "permissions.missing"
    assert written(owner, tenant) == before


@pytest.mark.parametrize("step_up", [None, timedelta(minutes=6)])
async def test_changing_permissions_needs_a_fresh_step_up(
    company_engine: AsyncEngine, tenant: UUID, step_up: timedelta | None
) -> None:
    who = await admin(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    ctx = await signed_in_as(company_engine, tenant, who, step_up)
    with pytest.raises(Unauthorized) as refused:
        await change(company_engine, ctx, body(edit("role", lead_role, "loans.approve", "allow")))
    assert refused.value.code == "auth.step_up_required"


async def test_grants_go_to_roles_only_and_only_allow(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    department = await new_department(company_engine, tenant)
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, who)
    for request, code in (
        (body(edit("person", led, "loans.approve", "allow")), "permissions.roles_only"),
        (body(edit("department", department, "loans.approve", "allow")), "permissions.roles_only"),
        (body(edit("role", lead_role, "leave.approve", "deny")), "permissions.no_deny"),
    ):
        for run in (preview, change):
            with pytest.raises(Invalid) as refused:
                await run(company_engine, ctx, request)
            assert refused.value.code == code
    assert written(owner, tenant) == before


async def test_the_preview_reports_gains_and_losses_and_writes_nothing(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, who, None)
    found = await preview(
        company_engine,
        ctx,
        body(
            edit("role", lead_role, "loans.approve", "allow"),
            edit("role", lead_role, "leave.approve", None),
        ),
    )
    assert pairs(found) == ([(led, "loans.approve")], [(led, "leave.approve")])
    assert [(row.account_id, row.permission, row.scope, row.sensitive) for row in found.gains] == [
        (led, "loans.approve", "company", True)
    ]
    assert [(row.permission, row.was) for row in found.losses] == [("leave.approve", "department")]
    assert written(owner, tenant) == before


async def test_the_preview_and_the_change_report_the_same_impact(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    request = body(edit("role", lead_role, "payroll.approve", "allow"))
    ctx = await signed_in_as(company_engine, tenant, who)
    previewed = pairs(await preview(company_engine, ctx, request))
    assert previewed == pairs(await change(company_engine, ctx, request))
    assert previewed == ([(led, "payroll.approve")], [])


async def test_a_department_membership_is_changed_through_the_staff_edit_not_here(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await admin(company_engine, tenant)
    department = await new_department(company_engine, tenant)
    request = body(memberships=(member(who, "department", department, joined=True),))
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, who)
    for run in (preview, change):
        with pytest.raises(Invalid) as refused:
            await run(company_engine, ctx, request)
        assert refused.value.code == "permissions.department_via_staff"
    assert written(owner, tenant) == before


async def test_a_change_writes_one_event_one_security_event_and_audit_rows_with_command_and_reason(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    ctx = await signed_in_as(company_engine, tenant, who)
    done = await change(
        company_engine, ctx, body(edit("role", lead_role, "loans.approve", "allow"))
    )
    with owner.connect() as db:
        event = db.execute(
            text("SELECT id, actor_id, reason, detail FROM permission_events WHERE tenant_id = :t"),
            {"t": tenant},
        ).one()
        security = db.execute(
            text(
                "SELECT account_id, detail FROM security_events"
                " WHERE tenant_id = :t AND kind = 'permissions.changed'"
            ),
            {"t": tenant},
        ).one()
        audited = db.execute(
            text(
                "SELECT operation, command, reason, actor_id FROM audit_log"
                " WHERE tenant_id = :t AND table_name = 'role_grants' AND command IS NOT NULL"
            ),
            {"t": tenant},
        ).all()
    assert (event.id, event.actor_id, event.reason) == (done.event_id, who, REASON)
    assert event.detail["gained"] == [{"account_id": str(led), "capability": "loans.approve"}]
    assert event.detail["lost"] == []
    assert event.detail["roles"] == [str(lead_role)]
    assert event.detail["change"]["reason"] == REASON
    assert (security.account_id, security.detail) == (
        who,
        {"event": str(done.event_id), "gained": 1, "lost": 0, "narrowed": 0},
    )
    assert [tuple(row) for row in audited] == [("INSERT", "permissions.change", REASON, who)]


async def by_leaving(engine: AsyncEngine, tenant: UUID, manager: UUID) -> dict[str, Any]:
    role = await role_of(engine, tenant, BuiltinRole.ADMIN)
    return member(manager, "role", role, joined=False)


async def by_disabled_other(engine: AsyncEngine, tenant: UUID, manager: UUID) -> dict[str, Any]:
    other = await person(engine, tenant, AccountStatus.DISABLED)
    await join_role(engine, tenant, other, BuiltinRole.ADMIN)
    return await by_leaving(engine, tenant, manager)


@pytest.mark.parametrize("setup", [by_leaving, by_disabled_other])
async def test_removing_the_last_owner_is_refused(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, setup: Setup
) -> None:
    manager = await admin(company_engine, tenant)
    found = await setup(company_engine, tenant, manager)
    request = body(memberships=(found,))
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, manager)
    for run in (preview, change):
        with pytest.raises(Conflict) as refused:
            await run(company_engine, ctx, request)
        assert refused.value.code == "permissions.last_owner"
    assert written(owner, tenant) == before
    assert MANAGE in await held(company_engine, tenant, manager)


async def test_the_owner_roles_grants_are_fixed(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    manager = await admin(company_engine, tenant)
    admin_role = await role_of(company_engine, tenant, BuiltinRole.ADMIN)
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, manager)
    with pytest.raises(Conflict) as refused:
        await change(company_engine, ctx, body(edit("role", admin_role, MANAGE, None)))
    assert refused.value.code == "permissions.owner_fixed"
    assert written(owner, tenant) == before


async def test_a_refused_change_leaves_no_grant_event_or_audit_row(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    manager, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    admin_role = await role_of(company_engine, tenant, BuiltinRole.ADMIN)
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, manager)
    with pytest.raises(Conflict):
        await change(
            company_engine,
            ctx,
            body(
                edit("role", lead_role, "loans.approve", "allow"),
                memberships=(member(manager, "role", admin_role, joined=False),),
            ),
        )
    assert written(owner, tenant) == before
    assert "loans.approve" not in await held(company_engine, tenant, led)


@pytest.mark.concurrency
@pytest.mark.parametrize(
    ("each_other", "refusal"),
    [(True, "permissions.missing"), (False, "permissions.last_owner")],
)
async def test_two_owners_removing_each_other_at_once_leave_one_owner(
    company_engine: AsyncEngine, tenant: UUID, each_other: bool, refusal: str
) -> None:
    first, second = await admin(company_engine, tenant), await admin(company_engine, tenant)
    admin_role = await role_of(company_engine, tenant, BuiltinRole.ADMIN)
    barrier = asyncio.Barrier(2)

    async def remove(me: UUID, other: UUID) -> str:
        ctx = await signed_in_as(company_engine, tenant, me)
        target = other if each_other else me
        try:
            async with transaction(company_engine, ctx) as scoped:
                await barrier.wait()
                await service.change_permissions(
                    scoped,
                    body(memberships=(member(target, "role", admin_role, joined=False),)),
                )
        except (Conflict, Forbidden) as refused:
            return refused.code
        return "changed"

    outcomes = await asyncio.gather(remove(first, second), remove(second, first))
    assert sorted(outcomes) == ["changed", refusal]
    managers = [who for who in (first, second) if MANAGE in await held(company_engine, tenant, who)]
    assert len(managers) == 1


async def until_waiting(owner: Engine) -> None:
    for _ in range(200):
        with owner.connect() as db:
            if db.execute(
                text("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")
            ).scalar_one():
                return
        await asyncio.sleep(0.02)
    raise AssertionError("nothing waited on the permissions lock")


@pytest.mark.concurrency
async def test_a_manager_demoted_while_waiting_for_the_lock_cannot_undo_it(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    first, second = await admin(company_engine, tenant), await admin(company_engine, tenant)
    admin_role = await role_of(company_engine, tenant, BuiltinRole.ADMIN)
    demoted = await signed_in_as(company_engine, tenant, second)
    acting = await signed_in_as(company_engine, tenant, first)

    async def undo() -> PermissionChangeOut:
        return await change(
            company_engine,
            demoted,
            body(memberships=(member(second, "role", admin_role, joined=True),)),
        )

    async with transaction(company_engine, acting) as scoped:
        await service.change_permissions(
            scoped, body(memberships=(member(second, "role", admin_role, joined=False),))
        )
        waiting = asyncio.create_task(undo())
        await until_waiting(owner)
    with pytest.raises(Forbidden) as refused:
        await waiting
    assert refused.value.code == "permissions.missing"
    assert MANAGE not in await held(company_engine, tenant, second)


@pytest.mark.concurrency
async def test_the_preview_waits_for_a_running_change(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    first, second = await admin(company_engine, tenant), await admin(company_engine, tenant)
    led = await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    watching = await signed_in_as(company_engine, tenant, second)
    acting = await signed_in_as(company_engine, tenant, first)

    async def look() -> PermissionImpactPreview:
        return await preview(
            company_engine, watching, body(edit("role", lead_role, "loans.approve", None))
        )

    async with transaction(company_engine, acting) as scoped:
        await service.change_permissions(
            scoped, body(edit("role", lead_role, "loans.approve", "allow"))
        )
        waiting = asyncio.create_task(look())
        await until_waiting(owner)
    assert pairs(await waiting) == ([], [(led, "loans.approve")])


async def test_an_unknown_capability_is_422_with_fields(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await admin(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    ctx = await signed_in_as(company_engine, tenant, who)
    with pytest.raises(Invalid) as refused:
        await change(
            company_engine,
            ctx,
            body(
                edit("role", lead_role, "loans.approve", "allow"),
                edit("role", lead_role, "orders.fly", "allow"),
            ),
        )
    assert (refused.value.code, refused.value.fields) == (
        "permissions.unknown_capability",
        {"grants.1.capability": "Not a capability."},
    )


async def test_a_subject_from_another_company_is_404_and_changes_nothing(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await admin(company_engine, tenant)
    elsewhere = await provision(company_engine)
    their_role = await role_of(company_engine, elsewhere, BuiltinRole.LEAD)
    their_account = await person(company_engine, elsewhere)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    before = written(owner, tenant)
    ctx = await signed_in_as(company_engine, tenant, who)
    for request in (
        body(edit("role", their_role, "loans.approve", "allow")),
        body(memberships=(member(their_account, "role", lead_role, joined=True),)),
        body(memberships=(member(who, "role", their_role, joined=True),)),
    ):
        with pytest.raises(NotFound) as refused:
            await change(company_engine, ctx, request)
        assert refused.value.code == "permissions.unknown_subject"
    assert written(owner, tenant) == before


async def test_an_empty_change_is_refused(company_engine: AsyncEngine, tenant: UUID) -> None:
    who = await admin(company_engine, tenant)
    ctx = await signed_in_as(company_engine, tenant, who)
    for run in (preview, change):
        with pytest.raises(Invalid) as refused:
            await run(company_engine, ctx, body())
        assert refused.value.code == "permissions.empty_change"


async def test_edits_to_the_same_grant_apply_in_order(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    ctx = await signed_in_as(company_engine, tenant, who)
    await change(
        company_engine,
        ctx,
        body(
            edit("role", lead_role, "loans.approve", None),
            edit("role", lead_role, "loans.approve", "allow"),
            edit("role", lead_role, "leave.approve", "allow"),
            edit("role", lead_role, "leave.approve", None),
        ),
    )
    assert await held(company_engine, tenant, led) == (TEAM_LEAD - {"leave.approve"}) | {
        "loans.approve"
    }


async def test_a_person_holds_at_most_two_roles(company_engine: AsyncEngine, tenant: UUID) -> None:
    who, led = await admin(company_engine, tenant), await lead(company_engine, tenant)
    first, other = (
        await empty_role(company_engine, tenant),
        await empty_role(company_engine, tenant, "Cover"),
    )
    ctx = await signed_in_as(company_engine, tenant, who)
    await change(company_engine, ctx, body(memberships=(member(led, "role", first, joined=True),)))
    with pytest.raises(Conflict) as refused:
        await change(
            company_engine, ctx, body(memberships=(member(led, "role", other, joined=True),))
        )
    assert refused.value.code == "permissions.two_roles"


async def test_a_manager_gives_or_takes_only_what_they_hold(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    first = await admin(company_engine, tenant)
    who = await lead(company_engine, tenant)
    managers = await empty_role(company_engine, tenant, "Managers")
    granted = await signed_in_as(company_engine, tenant, first)
    await change(
        company_engine,
        granted,
        body(
            edit("role", managers, MANAGE, "allow"),
            memberships=(member(who, "role", managers, joined=True),),
        ),
    )
    lead_role = await role_of(company_engine, tenant, BuiltinRole.LEAD)
    admin_role = await role_of(company_engine, tenant, BuiltinRole.ADMIN)
    staff_role = await role_of(company_engine, tenant, BuiltinRole.STAFF)
    ctx = await signed_in_as(company_engine, tenant, who)
    before = written(owner, tenant)
    for request in (
        body(edit("role", lead_role, "payroll.approve", "allow")),
        body(edit("role", staff_role, "orders.view.all", "allow")),
        body(memberships=(member(first, "role", admin_role, joined=False),)),
    ):
        with pytest.raises(Forbidden) as refused:
            await change(company_engine, ctx, request)
        assert refused.value.code == "permissions.beyond_own"
    assert written(owner, tenant) == before
    allowed = await change(
        company_engine, ctx, body(edit("role", lead_role, "leave.approve", None))
    )
    assert pairs(allowed) == ([], [(who, "leave.approve")])


async def test_allowing_a_wide_capability_also_allows_its_own_stage_version(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    who, someone = await admin(company_engine, tenant), await person(company_engine, tenant)
    movers = await empty_role(company_engine, tenant, "Movers")
    ctx = await signed_in_as(company_engine, tenant, who)
    found = await change(
        company_engine,
        ctx,
        body(
            edit("role", movers, "orders.move", "allow"),
            edit("role", movers, "quality.rate", "allow"),
            memberships=(member(someone, "role", movers, joined=True),),
        ),
    )
    assert sorted(capability for _, capability in pairs(found)[0]) == [
        "orders.move",
        "orders.move.own",
        "quality.rate",
        "quality.rate.own",
    ]
