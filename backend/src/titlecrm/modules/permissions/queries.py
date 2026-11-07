import hashlib
import json
from collections.abc import Mapping
from datetime import datetime
from uuid import UUID

from sqlalchemy import ColumnElement, exists, false, func, literal, or_, select, true, tuple_

from titlecrm.core.catalogue import (
    AREAS,
    IMPERSONATE,
    LEGACY,
    OWNER_GRANTS,
    PERMISSIONS,
    TEMPLATES,
    PermissionScope,
    bridges,
    capabilities_from,
    widest,
)
from titlecrm.core.context import HeldRole, RequestContext, Resolved
from titlecrm.core.errors import NotFound
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    EFFECTIVE_GRANTS,
    GRANT_SOURCES,
    SOURCES,
    BuiltinRole,
    Capability,
    DepartmentMember,
    Grant,
    GrantEffect,
    PermissionEvent,
    Role,
    RoleGrant,
    RoleMember,
    RoleTemplate,
)
from titlecrm.modules.permissions.schemas import (
    AccountPermissionsOut,
    AreaOut,
    CapabilityOut,
    CatalogueOut,
    ChangeEntryOut,
    ChangeFilter,
    EffectiveGrantOut,
    GrantSourceOut,
    HolderOut,
    LegacyGrantOut,
    LegacyOut,
    MembershipOut,
    PermissionOut,
    RoleHolderOut,
    RoleOut,
    RoleSourceOut,
    SubjectKind,
    TemplateOut,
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
SELF_ONLY = frozenset(old for old, targets in LEGACY.items() if not targets)
LIVE = or_(RoleMember.ends_at.is_(None), RoleMember.ends_at > func.now())


def _digest(grants: dict[str, PermissionScope], roles: list[HeldRole], impersonates: bool) -> str:
    body = {
        "grants": grants,
        "roles": sorted(
            [
                str(role.id),
                role.name,
                role.primary,
                role.ends_at.isoformat() if role.ends_at else None,
            ]
            for role in roles
        ),
        "impersonates": impersonates,
    }
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()[:16]


async def capabilities_of(ctx: RequestContext, names: Mapping[UUID, str] | None = None) -> Resolved:
    rows = (
        await ctx.db.execute(
            select(
                GRANT_SOURCES.c.role_id,
                GRANT_SOURCES.c.is_primary,
                GRANT_SOURCES.c.ends_at,
                GRANT_SOURCES.c.permission,
                GRANT_SOURCES.c.scope,
                Role.name,
            )
            .join(Role, Role.id == GRANT_SOURCES.c.role_id)
            .where(GRANT_SOURCES.c.account_id == ctx.user_id)
        )
    ).all()
    roles: dict[UUID, HeldRole] = {}
    found: dict[str, list[PermissionScope]] = {}
    for row in rows:
        name = names.get(row.role_id, row.name) if names else row.name
        roles.setdefault(row.role_id, HeldRole(row.role_id, name, row.is_primary, row.ends_at))
        if row.permission is not None:
            found.setdefault(row.permission, []).append(PermissionScope(row.scope))
    grants = {key: scope for key, scopes in sorted(found.items()) if (scope := widest(scopes))}
    impersonates = (
        await ctx.db.scalar(
            select(EFFECTIVE.c.capability).where(
                EFFECTIVE.c.account_id == ctx.user_id, EFFECTIVE.c.capability == IMPERSONATE
            )
        )
        is not None
    )
    held = (capabilities_from(grants) if roles else frozenset()) | (
        {IMPERSONATE} if impersonates else set()
    )
    strict = (ctx.second_factor_required or ctx.impersonation is not None) and (
        not ctx.passkey_session
    )
    passkeys = (
        set(await ctx.db.scalars(select(Capability.key).where(Capability.needs_passkey)))
        if strict
        else set()
    )
    withheld = frozenset(held & passkeys)
    ordered = sorted(roles.values(), key=lambda role: (not role.primary, role.name))
    return Resolved(
        held=held - withheld,
        withheld=withheld,
        grants={
            key: scope
            for key, scope in grants.items()
            if not (strict and key in PERMISSIONS and PERMISSIONS[key].passkey)
        },
        version=_digest(grants, ordered, impersonates),
        roles=tuple(ordered),
    )


async def _effective(ctx: RequestContext) -> dict[UUID, dict[str, PermissionScope]]:
    rows = await ctx.db.execute(
        select(
            EFFECTIVE_GRANTS.c.account_id, EFFECTIVE_GRANTS.c.permission, EFFECTIVE_GRANTS.c.scope
        )
    )
    found: dict[UUID, dict[str, PermissionScope]] = {}
    for account, permission, scope in rows.tuples():
        found.setdefault(account, {})[permission] = PermissionScope(scope)
    return found


async def _holding(ctx: RequestContext, capability: str) -> set[UUID]:
    if capability == IMPERSONATE:
        rows = await ctx.db.scalars(
            select(EFFECTIVE.c.account_id).where(EFFECTIVE.c.capability == IMPERSONATE)
        )
        return set(rows)
    if capability in SELF_ONLY:
        return set(await ctx.db.scalars(select(GRANT_SOURCES.c.account_id).distinct()))
    return {
        account
        for account, grants in (await _effective(ctx)).items()
        if capability in capabilities_from(grants)
    }


async def holders(ctx: RequestContext, capability: str) -> list[HolderOut]:
    ctx.require("permissions.view")
    if await ctx.db.scalar(select(Capability.key).where(Capability.key == capability)) is None:
        raise NotFound("permissions.unknown_capability", "There is no such permission.")
    holding = await _holding(ctx, capability)
    found: dict[UUID, list[GrantSourceOut]] = {}
    targets = {key for key, _ in LEGACY.get(capability, ())}
    if targets:
        rows = await ctx.db.execute(
            select(GRANT_SOURCES.c.account_id, GRANT_SOURCES.c.role_id)
            .where(GRANT_SOURCES.c.permission.in_(targets))
            .distinct()
            .order_by(GRANT_SOURCES.c.account_id, GRANT_SOURCES.c.role_id)
        )
        for account, role in rows.tuples():
            found.setdefault(account, []).append(
                GrantSourceOut(
                    capability=capability,
                    via=SubjectKind.ROLE,
                    subject_id=role,
                    effect=GrantEffect.ALLOW,
                )
            )
    people = await ctx.db.execute(
        select(SOURCES)
        .where(SOURCES.c.capability == capability)
        .order_by(SOURCES.c.account_id, SOURCES.c.via, SOURCES.c.subject_id)
    )
    for row in people:
        found.setdefault(row.account_id, []).append(GrantSourceOut.model_validate(row._mapping))
    return [
        HolderOut(account_id=account, holds=account in holding, sources=sources)
        for account, sources in found.items()
    ]


async def account_permissions(ctx: RequestContext, account: UUID) -> AccountPermissionsOut:
    ctx.require("permissions.view")
    known = await ctx.db.scalar(
        select(
            exists().where(RoleMember.account_id == account)
            | exists().where(DepartmentMember.account_id == account)
            | exists().where(Grant.account_id == account)
        )
    )
    if not known:
        raise NotFound("permissions.unknown_subject", "There is no such person.")
    memberships = (
        await ctx.db.execute(
            select(RoleMember.role_id, Role.name, RoleMember.is_primary, RoleMember.ends_at)
            .join(Role, Role.id == RoleMember.role_id)
            .where(RoleMember.account_id == account, LIVE)
            .order_by(RoleMember.is_primary.desc(), Role.name)
        )
    ).all()
    departments = await ctx.db.scalars(
        select(DepartmentMember.department_id)
        .where(DepartmentMember.account_id == account)
        .order_by(DepartmentMember.department_id)
    )
    rows = (
        await ctx.db.execute(
            select(
                GRANT_SOURCES.c.role_id,
                GRANT_SOURCES.c.is_primary,
                GRANT_SOURCES.c.ends_at,
                GRANT_SOURCES.c.permission,
                GRANT_SOURCES.c.scope,
                Role.name,
            )
            .join(Role, Role.id == GRANT_SOURCES.c.role_id)
            .where(GRANT_SOURCES.c.account_id == account, GRANT_SOURCES.c.permission.is_not(None))
            .order_by(GRANT_SOURCES.c.permission, GRANT_SOURCES.c.is_primary.desc(), Role.name)
        )
    ).all()
    sources: dict[str, list[RoleSourceOut]] = {}
    for row in rows:
        sources.setdefault(row.permission, []).append(
            RoleSourceOut(
                role_id=row.role_id,
                name=row.name,
                scope=row.scope,
                primary=row.is_primary,
                ends_at=row.ends_at,
            )
        )
    grants = {
        key: scope
        for key, found in sources.items()
        if (scope := widest(PermissionScope(source.scope) for source in found))
    }
    people = await ctx.db.execute(
        select(SOURCES)
        .where(SOURCES.c.account_id == account)
        .order_by(SOURCES.c.capability, SOURCES.c.via, SOURCES.c.subject_id)
    )
    person = [GrantSourceOut.model_validate(row._mapping) for row in people]
    live = bool(rows) or bool(
        await ctx.db.scalar(
            select(GRANT_SOURCES.c.account_id).where(GRANT_SOURCES.c.account_id == account).limit(1)
        )
    )
    capabilities = (capabilities_from(grants) if live else frozenset()) | {
        source.capability for source in person
    }
    return AccountPermissionsOut(
        account_id=account,
        roles=[row.role_id for row in memberships],
        departments=list(departments),
        capabilities=sorted(capabilities),
        sources=person,
        memberships=[
            MembershipOut(
                role_id=row.role_id, name=row.name, primary=row.is_primary, ends_at=row.ends_at
            )
            for row in memberships
        ],
        grants=[
            EffectiveGrantOut(permission=key, scope=scope, sources=sources[key])
            for key, scope in grants.items()
        ],
    )


async def roles(ctx: RequestContext) -> list[RoleOut]:
    ctx.require("permissions.view")
    return await _role_rows(ctx)


def _new_permissions(reviewed: datetime) -> list[str]:
    return sorted(key for key, row in PERMISSIONS.items() if row.added_in > reviewed.date())


async def _role_rows(ctx: RequestContext, only: UUID | None = None) -> list[RoleOut]:
    query = select(Role).order_by(Role.is_owner.desc(), Role.key.is_(None), Role.key, Role.name)
    if only is not None:
        query = query.where(Role.id == only)
    found = list(await ctx.db.scalars(query))
    holders: dict[UUID, list[RoleHolderOut]] = {}
    for role, account, primary, ends_at in (
        await ctx.db.execute(
            select(
                RoleMember.role_id, RoleMember.account_id, RoleMember.is_primary, RoleMember.ends_at
            )
            .where(LIVE)
            .order_by(RoleMember.is_primary.desc(), RoleMember.created_at, RoleMember.id)
        )
    ).tuples():
        holders.setdefault(role, []).append(
            RoleHolderOut(account_id=account, primary=primary, ends_at=ends_at)
        )
    granted: dict[UUID, dict[str, PermissionScope]] = {}
    for role, permission, scope in (
        await ctx.db.execute(
            select(RoleGrant.role_id, RoleGrant.permission, RoleGrant.scope).order_by(
                RoleGrant.permission
            )
        )
    ).tuples():
        granted.setdefault(role, {})[permission] = scope
    rows: list[RoleOut] = []
    for row in found:
        grants = dict(OWNER_GRANTS) if row.is_owner else granted.get(row.id, {})
        rows.append(
            RoleOut(
                id=row.id,
                key=row.key.value if row.key else None,
                name=row.name,
                description=row.description,
                built_in=row.key is not None,
                members=len(holders.get(row.id, [])),
                capabilities=sorted(capabilities_from(grants) - SELF_ONLY),
                is_owner=row.is_owner,
                protected=row.is_owner or row.key is BuiltinRole.STAFF,
                grants=grants,
                template_key=row.template_key,
                template_version=row.template_version,
                reviewed_at=row.reviewed_at,
                holders=holders.get(row.id, []),
                new_permissions=[]
                if row.is_owner
                else _new_permissions(row.reviewed_at or row.created_at),
            )
        )
    return rows


async def templates(ctx: RequestContext) -> list[TemplateOut]:
    ctx.require("permissions.view")
    order = list(TEMPLATES)
    rows = sorted(
        await ctx.db.scalars(select(RoleTemplate)),
        key=lambda row: (order.index(row.key) if row.key in order else len(order), row.key),
    )
    return [
        TemplateOut(
            key=row.key,
            version=row.version,
            name=row.name,
            description=row.description,
            grants=row.grants,
        )
        for row in rows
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
    if wanted.role_id is not None:
        query = query.where(PermissionEvent.detail.contains({"roles": [str(wanted.role_id)]}))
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
    return await _holding(ctx, capability)


async def accounts_reaching_all(ctx: RequestContext, permission: str) -> set[UUID]:
    return {
        account
        for account, grants in (await _effective(ctx)).items()
        if permission in grants and bridges(grants[permission], PermissionScope.COMPANY)
    }


def scoped(
    ctx: RequestContext,
    permission: str,
    *,
    own: ColumnElement[bool],
    department: ColumnElement[bool] | None = None,
) -> ColumnElement[bool]:
    scope = ctx.scope_of(permission)
    if scope is None:
        return false()
    if scope is PermissionScope.COMPANY or (
        scope is PermissionScope.DEPARTMENT and department is None
    ):
        return true()
    if scope is PermissionScope.DEPARTMENT and department is not None:
        return or_(own, department)
    return own


def covers(
    ctx: RequestContext, permission: str, *, own: bool, department: bool | None = None
) -> bool:
    scope = ctx.scope_of(permission)
    if scope is None:
        return False
    if scope is PermissionScope.COMPANY or (
        scope is PermissionScope.DEPARTMENT and department is None
    ):
        return True
    return own or (scope is PermissionScope.DEPARTMENT and bool(department))
