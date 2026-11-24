from collections.abc import Awaitable, Callable, Collection
from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import delete, func, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from titlecrm.core import live
from titlecrm.core.catalogue import OWNER_GRANTS, TEMPLATES, PermissionScope
from titlecrm.core.context import RequestContext
from titlecrm.core.database import advisory_lock, get_or_404
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.core.jobs import app, defer
from titlecrm.core.security import record
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.models import (
    EFFECTIVE_GRANTS,
    GRANT_SOURCES,
    BuiltinRole,
    DepartmentMember,
    Grant,
    PermissionEvent,
    Role,
    RoleGrant,
    RoleMember,
)
from titlecrm.modules.permissions.queries import _effective as effective
from titlecrm.modules.permissions.queries import capabilities_of
from titlecrm.modules.permissions.rules import Access, Change, Impact

ROLES_MANAGE = "roles.manage"
NOTICE = "notifications.role_expired"
CHAT = "chat.use"
LOCKED = "permissions.locked"
ACCESS_CHANGED = (
    "Your own access changed while this was being saved; reload the page and try again."
)

type Effective = dict[UUID, dict[str, PermissionScope]]


@dataclass(frozen=True, slots=True)
class RoleRef:
    id: UUID
    name: str
    built_in: bool
    is_default: bool
    is_owner: bool = False


@dataclass(frozen=True, slots=True)
class Outcome:
    impact: Impact
    before: Effective
    after: Effective


@dataclass(frozen=True, slots=True)
class Seat:
    role_id: UUID
    primary: bool
    ends_at: datetime | None


async def lock(ctx: RequestContext) -> None:
    if ctx.db.info.get(LOCKED):
        return
    await advisory_lock(ctx, f"permissions:{ctx.tenant_id}")
    ctx.db.info[LOCKED] = True
    if ctx.access_version is None or ctx.user_id is None:
        return
    names = {role.id: role.name for role in ctx.roles}
    if (await capabilities_of(ctx, names)).version != ctx.access_version:
        raise Conflict("permissions.access_changed", ACCESS_CHANGED)


async def owners(ctx: RequestContext) -> int:
    counted = await ctx.db.scalar(
        select(func.count(GRANT_SOURCES.c.account_id.distinct())).where(GRANT_SOURCES.c.is_owner)
    )
    return int(counted or 0)


def held(ctx: RequestContext) -> Access | None:
    return None if ctx.user_id is None else ctx.grants


async def exempt(ctx: RequestContext) -> Access:
    template = await ctx.db.scalar(select(Role.template_key).where(Role.key == BuiltinRole.STAFF))
    return TEMPLATES[template].grants if template in TEMPLATES else {}


async def get_role(ctx: RequestContext, role: UUID) -> Role:
    return await get_or_404(
        ctx, Role, role, NotFound("permissions.role_not_found", "There is no such role.")
    )


async def insert_event(ctx: RequestContext, reason: str, detail: dict[str, Any]) -> UUID:
    event = uuid7()
    await ctx.db.execute(
        insert(PermissionEvent).values(
            id=event, tenant_id=ctx.tenant_id, actor_id=ctx.user_id, reason=reason, detail=detail
        )
    )
    return event


async def role_access(ctx: RequestContext, role: UUID) -> dict[str, PermissionScope]:
    found = await get_role(ctx, role)
    if found.is_owner:
        return dict(OWNER_GRANTS)
    rows = await ctx.db.execute(
        select(RoleGrant.permission, RoleGrant.scope).where(RoleGrant.role_id == role)
    )
    return dict(rows.tuples().all())


async def guarded(
    ctx: RequestContext,
    apply: Callable[[], Awaitable[None]],
    *,
    keep: bool = True,
    losses: bool = True,
) -> Outcome:
    await lock(ctx)
    before, owned = await effective(ctx), await owners(ctx)
    nested = await ctx.db.begin_nested()
    try:
        await apply()
        after, owning = await effective(ctx), await owners(ctx)
    except BaseException:
        await nested.rollback()
        raise
    found = rules.impact(before, after)
    changes = found.changes if losses else found.gained
    refusal = rules.check_reach(held(ctx), changes, await exempt(ctx)) or rules.check_owners(
        owned, owning
    )
    await (nested.commit() if keep and refusal is None else nested.rollback())
    if refusal is not None:
        raise refused(refusal)
    if keep:
        for account in sorted(
            {change.account_id for change in found.changes if change.permission == CHAT}
        ):
            await live.publish(ctx, "chat_access", {"account": str(account)})
    return Outcome(found, before, after)


async def describe_role(ctx: RequestContext, role: UUID) -> RoleRef:
    found = await get_role(ctx, role)
    return RoleRef(
        found.id,
        found.name,
        found.key is not None,
        found.key is BuiltinRole.STAFF,
        found.is_owner,
    )


async def default_role(ctx: RequestContext) -> UUID:
    return (await ctx.db.scalars(select(Role.id).where(Role.key == BuiltinRole.STAFF))).one()


async def owner_role(ctx: RequestContext) -> UUID | None:
    return await ctx.db.scalar(select(Role.id).where(Role.is_owner))


async def roles_of(ctx: RequestContext, accounts: list[UUID]) -> dict[UUID, UUID]:
    rows = await ctx.db.execute(
        select(RoleMember.account_id, RoleMember.role_id)
        .where(RoleMember.account_id.in_(accounts))
        .order_by(RoleMember.is_primary.desc(), RoleMember.created_at, RoleMember.id)
    )
    found: dict[UUID, UUID] = {}
    for account, role in rows:
        found.setdefault(account, role)
    return found


async def seats_of(ctx: RequestContext, account: UUID) -> list[Seat]:
    rows = await ctx.db.execute(
        select(RoleMember.role_id, RoleMember.is_primary, RoleMember.ends_at)
        .where(RoleMember.account_id == account)
        .order_by(RoleMember.is_primary.desc(), RoleMember.created_at)
    )
    return [Seat(role, primary, ends_at) for role, primary, ends_at in rows.tuples()]


async def check_roles(
    ctx: RequestContext, account: UUID, roles: Collection[UUID], keeping: Collection[UUID] = ()
) -> None:
    gained = [
        Change(account, permission, None, scope)
        for role in roles
        if role not in keeping
        for permission, scope in (await role_access(ctx, role)).items()
    ]
    refusal = rules.check_reach(held(ctx), gained, await exempt(ctx))
    if refusal is not None:
        raise refused(refusal)


async def check_restored(ctx: RequestContext, account: UUID) -> None:
    live = [
        seat.role_id
        for seat in await seats_of(ctx, account)
        if seat.ends_at is None or seat.ends_at > ctx.now
    ]
    await check_roles(ctx, account, live)


async def place(
    ctx: RequestContext,
    account: UUID,
    seats: list[Seat],
    *,
    keep: bool = True,
) -> Outcome:
    await lock(ctx)
    current = await seats_of(ctx, account)
    await check_roles(
        ctx, account, [seat.role_id for seat in seats], [seat.role_id for seat in current]
    )
    stale = [seat.role_id for seat in current if seat not in seats]
    fresh = [seat for seat in seats if seat not in current]

    async def apply() -> None:
        await ctx.db.execute(
            delete(RoleMember).where(
                RoleMember.account_id == account, RoleMember.role_id.in_(stale)
            )
        )
        await ctx.db.flush()
        for seat in fresh:
            await ctx.db.execute(
                pg_insert(RoleMember).values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    role_id=seat.role_id,
                    account_id=account,
                    is_primary=seat.primary,
                    ends_at=seat.ends_at,
                    given_by=ctx.user_id,
                )
            )

    return await guarded(ctx, apply, keep=keep)


async def set_role(ctx: RequestContext, account: UUID, role: UUID) -> None:
    await describe_role(ctx, role)
    seats = [Seat(role, True, None)] + [
        seat for seat in await seats_of(ctx, account) if not seat.primary and seat.role_id != role
    ]
    await place(ctx, account, seats)


async def set_departments(ctx: RequestContext, account: UUID, departments: list[UUID]) -> None:
    async def apply() -> None:
        await ctx.db.execute(
            delete(DepartmentMember).where(
                DepartmentMember.account_id == account,
                DepartmentMember.department_id.not_in(departments),
            )
        )
        for department in departments:
            await ctx.db.execute(
                pg_insert(DepartmentMember)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    department_id=department,
                    account_id=account,
                )
                .on_conflict_do_nothing()
            )

    await guarded(ctx, apply)


async def clear_department(ctx: RequestContext, department: UUID) -> None:
    async def apply() -> None:
        await ctx.db.execute(
            delete(DepartmentMember).where(DepartmentMember.department_id == department)
        )
        await ctx.db.execute(delete(Grant).where(Grant.department_id == department))

    await guarded(ctx, apply)


async def run_guarded(ctx: RequestContext, apply: Callable[[], Awaitable[None]]) -> None:
    await guarded(ctx, apply, losses=False)


async def departments_of(ctx: RequestContext, account: UUID) -> frozenset[UUID]:
    rows = await ctx.db.scalars(
        select(DepartmentMember.department_id).where(DepartmentMember.account_id == account)
    )
    return frozenset(rows)


async def grant_carrying(ctx: RequestContext, departments: Collection[UUID]) -> frozenset[UUID]:
    if not departments:
        return frozenset()
    rows = await ctx.db.scalars(
        select(Grant.department_id).where(Grant.department_id.in_(departments)).distinct()
    )
    return frozenset(found for found in rows if found is not None)


async def is_privileged(ctx: RequestContext, account: UUID, departments: Collection[UUID]) -> bool:
    for seat in await seats_of(ctx, account):
        if not (await describe_role(ctx, seat.role_id)).is_default:
            return True
    if await grant_carrying(ctx, departments):
        return True
    own = await ctx.db.scalar(select(Grant.id).where(Grant.account_id == account).limit(1))
    managing = await ctx.db.scalar(
        select(EFFECTIVE_GRANTS.c.account_id).where(
            EFFECTIVE_GRANTS.c.account_id == account, EFFECTIVE_GRANTS.c.permission == ROLES_MANAGE
        )
    )
    return own is not None or managing is not None


async def log_department_move(
    ctx: RequestContext,
    account: UUID,
    added: Collection[UUID],
    removed: Collection[UUID],
    reason: str,
) -> None:
    moved = {
        "account_id": str(account),
        "added": sorted(str(item) for item in added),
        "removed": sorted(str(item) for item in removed),
    }
    event = await insert_event(
        ctx, reason, {"change": {"departments": moved}, "gained": [], "lost": []}
    )
    await record(ctx, "permissions.department_moved", ctx.user_id, {"event": str(event), **moved})


async def expire_due(ctx: RequestContext) -> int:
    await lock(ctx)
    ended = (
        await ctx.db.execute(
            delete(RoleMember)
            .where(RoleMember.ends_at.is_not(None), RoleMember.ends_at <= func.now())
            .returning(
                RoleMember.account_id, RoleMember.role_id, RoleMember.ends_at, RoleMember.given_by
            )
        )
    ).all()
    for account, role, ends_at, given_by in ended:
        expired = {
            "account_id": str(account),
            "role_id": str(role),
            "ends_at": ends_at.isoformat(),
            "given_by": str(given_by) if given_by else None,
        }
        event = await insert_event(
            ctx,
            "The second role reached its end date",
            {"change": {"role_expired": expired}, "roles": [str(role)], "gained": [], "lost": []},
        )
        await record(ctx, "permissions.role_expired", account, {"event": str(event), **expired})
        if CHAT in await role_access(ctx, role):
            await live.publish(ctx, "chat_access", {"account": str(account)})
        if NOTICE in app.tasks:
            await defer(
                ctx,
                NOTICE,
                account_id=account,
                role_id=role,
                ends_at=ends_at,
                **({"given_by": given_by} if given_by else {}),
            )
    return len(ended)
