from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from uuid import UUID, uuid7

from sqlalchemy import delete, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound, refused
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    BuiltinRole,
    DepartmentMember,
    Grant,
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


async def set_role(ctx: RequestContext, account: UUID, role: UUID) -> None:
    await describe_role(ctx, role)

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
