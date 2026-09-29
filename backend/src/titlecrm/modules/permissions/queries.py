from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext, Resolved
from titlecrm.core.errors import NotFound
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    SOURCES,
    Capability,
    DepartmentMember,
    RoleMember,
)
from titlecrm.modules.permissions.schemas import AccountPermissionsOut, GrantSourceOut, HolderOut


async def capabilities_of(ctx: RequestContext) -> Resolved:
    rows = (
        await ctx.db.execute(
            select(EFFECTIVE.c.capability, Capability.needs_passkey)
            .join_from(EFFECTIVE, Capability, Capability.key == EFFECTIVE.c.capability)
            .where(EFFECTIVE.c.account_id == ctx.user_id)
        )
    ).all()
    strict = ctx.second_factor_required and not ctx.passkey_session
    held = frozenset(row.capability for row in rows if not (strict and row.needs_passkey))
    return Resolved(held, frozenset(row.capability for row in rows) - held)


async def holders(ctx: RequestContext, capability: str) -> list[HolderOut]:
    ctx.require("permissions.view")
    if await ctx.db.scalar(select(Capability.key).where(Capability.key == capability)) is None:
        raise NotFound("permissions.unknown_capability", "There is no such permission.")
    holding = set(
        await ctx.db.scalars(
            select(EFFECTIVE.c.account_id).where(EFFECTIVE.c.capability == capability)
        )
    )
    rows = await ctx.db.execute(
        select(SOURCES)
        .where(SOURCES.c.capability == capability)
        .order_by(SOURCES.c.account_id, SOURCES.c.via, SOURCES.c.subject_id)
    )
    found: dict[UUID, list[GrantSourceOut]] = {}
    for row in rows:
        found.setdefault(row.account_id, []).append(GrantSourceOut.model_validate(row._mapping))
    return [
        HolderOut(account_id=account, holds=account in holding, sources=sources)
        for account, sources in found.items()
    ]


async def account_permissions(ctx: RequestContext, account: UUID) -> AccountPermissionsOut:
    ctx.require("permissions.view")
    roles = await ctx.db.scalars(
        select(RoleMember.role_id)
        .where(RoleMember.account_id == account)
        .order_by(RoleMember.role_id)
    )
    departments = await ctx.db.scalars(
        select(DepartmentMember.department_id)
        .where(DepartmentMember.account_id == account)
        .order_by(DepartmentMember.department_id)
    )
    capabilities = await ctx.db.scalars(
        select(EFFECTIVE.c.capability)
        .where(EFFECTIVE.c.account_id == account)
        .order_by(EFFECTIVE.c.capability)
    )
    sources = await ctx.db.execute(
        select(SOURCES)
        .where(SOURCES.c.account_id == account)
        .order_by(SOURCES.c.capability, SOURCES.c.via, SOURCES.c.subject_id)
    )
    return AccountPermissionsOut(
        account_id=account,
        roles=list(roles),
        departments=list(departments),
        capabilities=list(capabilities),
        sources=[GrantSourceOut.model_validate(row._mapping) for row in sources],
    )
