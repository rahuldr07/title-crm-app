from uuid import UUID

from sqlalchemy import func, literal, select, tuple_

from titlecrm.core.catalogue import AREAS, LEGACY, PERMISSIONS
from titlecrm.core.context import RequestContext, Resolved
from titlecrm.core.errors import NotFound
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    SOURCES,
    Capability,
    DepartmentMember,
    Grant,
    GrantEffect,
    PermissionEvent,
    Role,
    RoleMember,
)
from titlecrm.modules.permissions.schemas import (
    AccountPermissionsOut,
    AreaOut,
    CapabilityOut,
    CatalogueOut,
    ChangeEntryOut,
    ChangeFilter,
    GrantSourceOut,
    HolderOut,
    LegacyGrantOut,
    LegacyOut,
    PermissionOut,
    RoleOut,
)

CATALOGUE = CatalogueOut(
    permissions=[
        PermissionOut(
            key=key,
            area=row.area,
            label=row.label,
            scopes=list(row.scopes),
            level=row.level,
            sensitive=row.sensitive,
            step_up=row.step_up,
            passkey=row.passkey,
            implies=row.implies,
            added_in=row.added_in,
        )
        for key, row in PERMISSIONS.items()
    ],
    areas=[
        AreaOut(key=key, label=row.label, sensitive=row.sensitive) for key, row in AREAS.items()
    ],
    legacy=[
        LegacyOut(
            key=key,
            grants=[LegacyGrantOut(permission=new, scope=scope) for new, scope in targets],
        )
        for key, targets in sorted(LEGACY.items())
    ],
)


async def capabilities_of(ctx: RequestContext) -> Resolved:
    rows = (
        await ctx.db.execute(
            select(EFFECTIVE.c.capability, Capability.needs_passkey)
            .join_from(EFFECTIVE, Capability, Capability.key == EFFECTIVE.c.capability)
            .where(EFFECTIVE.c.account_id == ctx.user_id)
        )
    ).all()
    strict = (ctx.second_factor_required or ctx.impersonation is not None) and (
        not ctx.passkey_session
    )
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


async def roles(ctx: RequestContext) -> list[RoleOut]:
    ctx.require("permissions.view")
    return await _role_rows(ctx)


async def _role_rows(ctx: RequestContext, only: UUID | None = None) -> list[RoleOut]:
    query = select(Role).order_by(Role.key.is_(None), Role.key, Role.name, Role.id)
    if only is not None:
        query = query.where(Role.id == only)
    found = list(await ctx.db.scalars(query))
    counts = dict(
        (
            await ctx.db.execute(
                select(RoleMember.role_id, func.count()).group_by(RoleMember.role_id)
            )
        )
        .tuples()
        .all()
    )
    allowed: dict[UUID, list[str]] = {}
    for role_id, capability in (
        await ctx.db.execute(
            select(Grant.role_id, Grant.capability)
            .where(Grant.role_id.is_not(None), Grant.effect == GrantEffect.ALLOW)
            .order_by(Grant.capability)
        )
    ).tuples():
        if role_id is not None:
            allowed.setdefault(role_id, []).append(capability)
    return [
        RoleOut(
            id=row.id,
            key=row.key.value if row.key else None,
            name=row.name,
            description=row.description,
            built_in=row.key is not None,
            members=counts.get(row.id, 0),
            capabilities=allowed.get(row.id, []),
        )
        for row in found
    ]


async def catalogue(ctx: RequestContext) -> CatalogueOut:
    ctx.require_member()
    return CATALOGUE


async def capabilities(ctx: RequestContext) -> list[CapabilityOut]:
    ctx.require("permissions.view")
    rows = await ctx.db.scalars(select(Capability).order_by(Capability.key))
    return [
        CapabilityOut(
            key=row.key,
            description=row.description,
            default_roles=list(row.default_roles),
            needs_passkey=row.needs_passkey,
        )
        for row in rows
    ]


async def changes(ctx: RequestContext, wanted: ChangeFilter) -> list[ChangeEntryOut]:
    ctx.require("permissions.view")
    query = select(PermissionEvent).order_by(
        PermissionEvent.created_at.desc(), PermissionEvent.id.desc()
    )
    if wanted.before_at is not None and wanted.before_id is not None:
        query = query.where(
            tuple_(PermissionEvent.created_at, PermissionEvent.id)
            < tuple_(literal(wanted.before_at), literal(wanted.before_id))
        )
    rows = await ctx.db.scalars(query.limit(wanted.limit))
    return [
        ChangeEntryOut(
            id=row.id,
            actor_id=row.actor_id,
            reason=row.reason,
            detail=row.detail,
            at=row.created_at,
        )
        for row in rows
    ]


async def accounts_holding(ctx: RequestContext, capability: str) -> set[UUID]:
    rows = await ctx.db.scalars(
        select(EFFECTIVE.c.account_id).where(EFFECTIVE.c.capability == capability)
    )
    return set(rows)
