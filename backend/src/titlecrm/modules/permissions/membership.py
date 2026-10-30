from collections.abc import Awaitable, Callable, Collection
from dataclasses import dataclass
from uuid import UUID, uuid7

from sqlalchemy import any_, delete, literal, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound, refused
from titlecrm.core.security import record
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    BuiltinRole,
    Capability,
    DepartmentMember,
    Grant,
    GrantEffect,
    PermissionEvent,
    Role,
    RoleMember,
)
from titlecrm.modules.permissions.rules import Held

LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")


@dataclass(frozen=True, slots=True)
class RoleRef:
    id: UUID
    name: str
    built_in: bool
    is_default: bool


async def effective(ctx: RequestContext) -> frozenset[Held]:
    rows = await ctx.db.execute(select(EFFECTIVE.c.account_id, EFFECTIVE.c.capability))
    return frozenset(Held(row.account_id, row.capability) for row in rows)


def held(ctx: RequestContext) -> frozenset[str] | None:
    return None if ctx.user_id is None else ctx.capabilities


async def base(ctx: RequestContext) -> frozenset[str]:
    staff = BuiltinRole.STAFF.value
    found = await ctx.db.scalars(
        select(Capability.key).where(literal(staff) == any_(Capability.default_roles))
    )
    return frozenset(found)


async def guarded(ctx: RequestContext, apply: Callable[[], Awaitable[None]]) -> None:
    await ctx.db.execute(LOCK, {"key": f"permissions:{ctx.tenant_id}"})
    before = await effective(ctx)
    nested = await ctx.db.begin_nested()
    try:
        await apply()
        after = await effective(ctx)
    except BaseException:
        await nested.rollback()
        raise
    reach = rules.check_reach(held(ctx), rules.impact(before, after).gained, await base(ctx))
    if reach is not None:
        await nested.rollback()
        raise refused(reach)
    refusal = rules.check_managers(after)
    if refusal is not None and rules.check_managers(before) is None:
        await nested.rollback()
        raise refused(refusal)
    await nested.commit()


async def describe_role(ctx: RequestContext, role: UUID) -> RoleRef:
    found = await ctx.db.get(Role, role)
    if found is None:
        raise NotFound("permissions.role_not_found", "There is no such role.")
    return RoleRef(found.id, found.name, found.key is not None, found.key is BuiltinRole.STAFF)


async def default_role(ctx: RequestContext) -> UUID:
    return (await ctx.db.scalars(select(Role.id).where(Role.key == BuiltinRole.STAFF))).one()


async def roles_of(ctx: RequestContext, accounts: list[UUID]) -> dict[UUID, UUID]:
    rows = await ctx.db.execute(
        select(RoleMember.account_id, RoleMember.role_id)
        .where(RoleMember.account_id.in_(accounts))
        .order_by(RoleMember.created_at, RoleMember.id)
    )
    found: dict[UUID, UUID] = {}
    for account, role in rows:
        found.setdefault(account, role)
    return found


async def check_roles(
    ctx: RequestContext, account: UUID, roles: Collection[UUID], *, departments: bool = False
) -> None:
    subject = Grant.department_id if departments else Grant.role_id
    given = await ctx.db.scalars(
        select(Grant.capability).where(subject.in_(roles), Grant.effect == GrantEffect.ALLOW)
    )
    gained = tuple(Held(account, capability) for capability in set(given))
    refusal = rules.check_reach(held(ctx), gained, await base(ctx))
    if refusal is not None:
        raise refused(refusal)


async def set_role(ctx: RequestContext, account: UUID, role: UUID) -> None:
    await describe_role(ctx, role)
    await check_roles(ctx, account, [role])

    async def apply() -> None:
        await ctx.db.execute(
            delete(RoleMember).where(RoleMember.account_id == account, RoleMember.role_id != role)
        )
        await ctx.db.execute(
            pg_insert(RoleMember)
            .values(id=uuid7(), tenant_id=ctx.tenant_id, role_id=role, account_id=account)
            .on_conflict_do_nothing()
        )

    await guarded(ctx, apply)


async def set_departments(ctx: RequestContext, account: UUID, departments: list[UUID]) -> None:
    await check_roles(ctx, account, departments, departments=True)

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
    await guarded(ctx, apply)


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
    role = (await roles_of(ctx, [account])).get(account)
    if role is not None and not (await describe_role(ctx, role)).is_default:
        return True
    if await grant_carrying(ctx, departments):
        return True
    own = await ctx.db.scalar(select(Grant.id).where(Grant.account_id == account).limit(1))
    return own is not None or Held(account, rules.MANAGE) in await effective(ctx)


async def log_department_move(
    ctx: RequestContext,
    account: UUID,
    added: Collection[UUID],
    removed: Collection[UUID],
    reason: str,
) -> None:
    event = uuid7()
    moved = {
        "account_id": str(account),
        "added": sorted(str(item) for item in added),
        "removed": sorted(str(item) for item in removed),
    }
    await ctx.db.execute(
        pg_insert(PermissionEvent).values(
            id=event,
            tenant_id=ctx.tenant_id,
            actor_id=ctx.user_id,
            reason=reason,
            detail={"change": {"departments": moved}, "gained": [], "lost": []},
        )
    )
    await record(ctx, "permissions.department_moved", ctx.user_id, {"event": str(event), **moved})
