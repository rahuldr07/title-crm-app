from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import delete, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.catalogue import (
    LEGACY,
    PERMISSIONS,
    TEMPLATES,
    PermissionScope,
    capabilities_from,
    widest,
)
from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, refused
from titlecrm.core.security import record
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.membership import (
    Outcome,
    Seat,
    describe_role,
    effective,
    guarded,
    held,
    lock,
    owner_role,
    place,
    role_access,
    seats_of,
)
from titlecrm.modules.permissions.models import (
    Capability,
    GrantEffect,
    PermissionEvent,
    Role,
    RoleGrant,
    RoleMember,
)
from titlecrm.modules.permissions.queries import LIVE, _role_rows
from titlecrm.modules.permissions.rules import Change, Placement
from titlecrm.modules.permissions.schemas import (
    AccessChangeOut,
    AccessCreate,
    AccessImpactPreview,
    AccessOut,
    HeldOut,
    MemberOf,
    MembershipOut,
    PermissionChangeCreate,
    PermissionChangeOut,
    PermissionImpactPreview,
    RoleCreate,
    RoleOut,
    RolePreviewCreate,
    RoleRemove,
    RoleUpdate,
    SubjectKind,
)

REASON_NEEDED = "Say why, in a few words; it goes in the role's history."
OWNER_FIXED = "The Owner role always holds every permission; only its name can change."


def _changes(found: tuple[Change, ...]) -> list[AccessChangeOut]:
    rows = [
        AccessChangeOut(
            account_id=change.account_id,
            permission=change.permission,
            scope=change.after,
            was=change.before,
            sensitive=change.permission in PERMISSIONS and PERMISSIONS[change.permission].sensitive,
        )
        for change in found
    ]
    return sorted(rows, key=lambda row: (not row.sensitive, str(row.account_id), row.permission))


def _detail(outcome: Outcome) -> dict[str, list[dict[str, Any]]]:
    found = outcome.impact
    return {
        "gains": [row.model_dump(mode="json") for row in _changes(found.gained)],
        "losses": [row.model_dump(mode="json") for row in _changes(found.lost)],
        "narrowings": [row.model_dump(mode="json") for row in _changes(found.narrowed)],
    }


def _legacy(outcome: Outcome) -> tuple[list[HeldOut], list[HeldOut]]:
    gained: list[HeldOut] = []
    lost: list[HeldOut] = []
    for account in sorted({change.account_id for change in outcome.impact.changes}):
        before = capabilities_from(outcome.before.get(account, {}))
        after = capabilities_from(outcome.after.get(account, {}))
        gained += [HeldOut(account_id=account, capability=key) for key in sorted(after - before)]
        lost += [HeldOut(account_id=account, capability=key) for key in sorted(before - after)]
    return gained, lost


@dataclass(frozen=True, slots=True)
class Entry:
    kind: str
    reason: str
    change: dict[str, Any]
    roles: list[UUID]


async def _event(ctx: RequestContext, entry: Entry, outcome: Outcome | None) -> UUID:
    event = uuid7()
    detail: dict[str, Any] = {
        "change": entry.change,
        "roles": sorted({str(role) for role in entry.roles}),
        "gained": [],
        "lost": [],
    }
    if outcome is not None:
        gained, lost = _legacy(outcome)
        detail |= {
            "gained": [row.model_dump(mode="json") for row in gained],
            "lost": [row.model_dump(mode="json") for row in lost],
            **_detail(outcome),
        }
    await ctx.db.execute(
        insert(PermissionEvent).values(
            id=event,
            tenant_id=ctx.tenant_id,
            actor_id=ctx.user_id,
            reason=entry.reason,
            detail=detail,
        )
    )
    counts = (
        {}
        if outcome is None
        else {
            "gained": len(outcome.impact.gained),
            "lost": len(outcome.impact.lost),
            "narrowed": len(outcome.impact.narrowed),
        }
    )
    await record(ctx, entry.kind, ctx.user_id, {"event": str(event), **counts})
    return event


def _validated(grants: Mapping[str, PermissionScope]) -> dict[str, PermissionScope]:
    unknown = {f"grants.{key}": "Not a permission." for key in grants if key not in PERMISSIONS}
    if unknown:
        raise Invalid(
            "permissions.unknown_permission", "Some permissions do not exist.", fields=unknown
        )
    wrong = {
        f"grants.{key}": f"Offered only at {', '.join(PERMISSIONS[key].scopes)} scope."
        for key, scope in grants.items()
        if scope not in PERMISSIONS[key].scopes
    }
    if wrong:
        raise Invalid("permissions.scope_not_offered", "Some scopes are not offered.", fields=wrong)
    return dict(sorted(grants.items()))


def _require_reason(reason: str | None) -> str:
    if reason is None or not reason.strip():
        raise Invalid("permissions.reason_needed", REASON_NEEDED, fields={"reason": REASON_NEEDED})
    return reason


def _own_reach(
    ctx: RequestContext, role: UUID, before: Mapping[str, str], after: Mapping[str, str]
) -> None:
    refusal = rules.check_reach(held(ctx), rules.impact({role: before}, {role: after}).changes, {})
    if refusal is not None:
        raise refused(refusal)


async def _write_grants(ctx: RequestContext, role: UUID, grants: Mapping[str, str]) -> None:
    await ctx.db.execute(delete(RoleGrant).where(RoleGrant.role_id == role))
    for permission, scope in grants.items():
        await ctx.db.execute(
            insert(RoleGrant).values(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                role_id=role,
                permission=permission,
                scope=scope,
            )
        )


async def preview_change(
    ctx: RequestContext, change: PermissionChangeCreate
) -> PermissionImpactPreview:
    ctx.require("permissions.manage")
    found = await _trial(ctx, change, keep=False)
    gained, lost = _legacy(found)
    return PermissionImpactPreview(
        gained=gained,
        lost=lost,
        gains=_changes(found.impact.gained),
        losses=_changes(found.impact.lost),
        narrowings=_changes(found.impact.narrowed),
    )


async def change_permissions(
    ctx: RequestContext, change: PermissionChangeCreate
) -> PermissionChangeOut:
    ctx.require("permissions.manage")
    ctx.require_step_up()
    await ctx.set_command("permissions.change", change.reason)
    found = await _trial(ctx, change, keep=True)
    roles = [edit.subject_id for edit in change.grants] + [
        edit.subject_id for edit in change.memberships
    ]
    event = await _event(
        ctx,
        Entry("permissions.changed", change.reason, change.model_dump(mode="json"), roles),
        found,
    )
    gained, lost = _legacy(found)
    return PermissionChangeOut(
        event_id=event,
        gained=gained,
        lost=lost,
        gains=_changes(found.impact.gained),
        losses=_changes(found.impact.lost),
        narrowings=_changes(found.impact.narrowed),
    )


async def _trial(ctx: RequestContext, change: PermissionChangeCreate, *, keep: bool) -> Outcome:
    if not change.grants and not change.memberships:
        raise Invalid(
            "permissions.empty_change", "Name at least one grant or membership to change."
        )
    if any(edit.kind is MemberOf.DEPARTMENT for edit in change.memberships):
        raise Invalid(
            "permissions.department_via_staff",
            "Change a person's departments through the staff edit.",
        )
    if any(edit.kind is not SubjectKind.ROLE for edit in change.grants):
        raise Invalid(
            "permissions.roles_only",
            "Permissions are given through roles only; give the person a role instead.",
        )
    if any(edit.effect is GrantEffect.DENY for edit in change.grants):
        raise Invalid(
            "permissions.no_deny",
            "Roles only allow; take the permission off the role instead of denying it.",
        )
    known = set(await ctx.db.scalars(select(Capability.key)))
    unknown = {
        f"grants.{index}.capability": "Not a capability."
        for index, edit in enumerate(change.grants)
        if edit.capability not in known
    }
    if unknown:
        raise Invalid(
            "permissions.unknown_capability", "Some capabilities do not exist.", fields=unknown
        )
    named = {edit.subject_id for edit in change.grants} | {
        edit.subject_id for edit in change.memberships
    }
    found = {row.id: row for row in await ctx.db.scalars(select(Role).where(Role.id.in_(named)))}
    if set(found) != named:
        raise NotFound(
            "permissions.unknown_subject", "A role or person in this change does not exist."
        )
    if any(found[edit.subject_id].is_owner for edit in change.grants):
        raise Conflict("permissions.owner_fixed", OWNER_FIXED)
    await lock(ctx)
    mine = (await effective(ctx)).get(ctx.user_id) if ctx.user_id else None
    if mine is None or not rules.covers(mine, "roles.manage", "company"):
        raise Forbidden("permissions.missing", "This needs the permissions.manage permission.")
    edited = sorted({edit.subject_id for edit in change.grants})
    was = {role: await role_access(ctx, role) for role in edited}

    async def apply() -> None:
        await _apply(ctx, change)
        for role in edited:
            _own_reach(ctx, role, was[role], await role_access(ctx, role))

    try:
        return await guarded(ctx, apply, keep=keep)
    except IntegrityError as error:
        if getattr(error.orig, "sqlstate", None) == "23503":
            raise NotFound(
                "permissions.unknown_subject", "A role or person in this change does not exist."
            ) from error
        raise


async def _apply(ctx: RequestContext, change: PermissionChangeCreate) -> None:
    for edit in change.grants:
        for permission, scope in LEGACY.get(edit.capability, ()):
            current = await ctx.db.scalar(
                select(RoleGrant.scope).where(
                    RoleGrant.role_id == edit.subject_id, RoleGrant.permission == permission
                )
            )
            if edit.effect is GrantEffect.ALLOW:
                wanted = widest([scope, *([PermissionScope(current)] if current else [])])
                await ctx.db.execute(
                    pg_insert(RoleGrant)
                    .values(
                        id=uuid7(),
                        tenant_id=ctx.tenant_id,
                        role_id=edit.subject_id,
                        permission=permission,
                        scope=wanted,
                    )
                    .on_conflict_do_update(
                        constraint="uq_role_grants_tenant_id_role_id_permission",
                        set_={"scope": wanted},
                    )
                )
            elif current == scope:
                await ctx.db.execute(
                    delete(RoleGrant).where(
                        RoleGrant.role_id == edit.subject_id, RoleGrant.permission == permission
                    )
                )
    owner = await owner_role(ctx)
    for edit in sorted(change.memberships, key=lambda edit: edit.member):
        seats = await seats_of(ctx, edit.account_id)
        if not edit.member:
            await ctx.db.execute(
                delete(RoleMember).where(
                    RoleMember.account_id == edit.account_id,
                    RoleMember.role_id == edit.subject_id,
                )
            )
            continue
        if any(seat.role_id == edit.subject_id for seat in seats):
            continue
        primary = not any(seat.primary for seat in seats)
        if not primary and edit.subject_id == owner:
            raise Conflict(
                "permissions.owner_second",
                "The Owner role is never a second role; make it the person's job role instead.",
            )
        if not primary and any(not seat.primary for seat in seats):
            raise Conflict(
                "permissions.two_roles",
                "A person holds at most two roles; take one away first.",
            )
        await ctx.db.execute(
            insert(RoleMember).values(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                account_id=edit.account_id,
                role_id=edit.subject_id,
                is_primary=primary,
                given_by=ctx.user_id,
            )
        )
    for account in {edit.account_id for edit in change.memberships}:
        seats = await seats_of(ctx, account)
        if seats and not any(seat.primary for seat in seats):
            raise Conflict(
                "permissions.job_role_needed",
                "This would leave the person with a second role but no job role;"
                " give them another job role in the same change.",
            )


async def create_role(ctx: RequestContext, body: RoleCreate) -> RoleOut:
    ctx.require("permissions.manage")
    if body.from_template is not None and body.copy_of is not None:
        raise Invalid("permissions.one_source", "Start from a template or from a copy, not both.")
    template = None
    if body.from_template is not None:
        template = TEMPLATES.get(body.from_template)
        if template is None:
            raise NotFound("permissions.template_not_found", "There is no such template.")
    if body.grants is not None:
        grants = _validated(body.grants)
    elif template is not None:
        grants = dict(template.grants)
    elif body.copy_of is not None:
        grants = await role_access(ctx, body.copy_of)
    else:
        grants: dict[str, PermissionScope] = {}
    reason = None
    if grants:
        ctx.require_step_up()
        reason = _require_reason(body.reason)
    await ctx.set_command("permissions.create_role", reason)
    await lock(ctx)
    made = uuid7()
    _own_reach(ctx, made, {}, grants)
    created = await ctx.db.scalar(
        pg_insert(Role)
        .values(
            id=made,
            tenant_id=ctx.tenant_id,
            name=body.name.strip(),
            description=body.description,
            template_key=body.from_template if template else None,
            template_version=template.version if template else None,
            reviewed_at=ctx.now,
        )
        .on_conflict_do_nothing(constraint="uq_roles_tenant_id_name")
        .returning(Role.id)
    )
    if created is None:
        raise Conflict("permissions.role_name_taken", "Another role already has that name.")
    await _write_grants(ctx, made, grants)
    if grants and reason is not None:
        await _event(
            ctx,
            Entry(
                "permissions.role_created",
                reason,
                {
                    "role_created": str(made),
                    "from_template": body.from_template,
                    "copy_of": str(body.copy_of) if body.copy_of else None,
                    "grants": grants,
                },
                [made],
            ),
            None,
        )
    return (await _role_rows(ctx, made))[0]


async def change_role(ctx: RequestContext, role: UUID, body: RoleUpdate) -> RoleOut:
    ctx.require("permissions.manage")
    await lock(ctx)
    found = await ctx.db.get(Role, role)
    if found is None:
        raise NotFound("permissions.role_not_found", "There is no such role.")
    grants = None
    reason = None
    if body.grants is not None:
        if found.is_owner:
            raise Conflict("permissions.owner_fixed", OWNER_FIXED)
        grants = _validated(body.grants)
        ctx.require_step_up()
        reason = _require_reason(body.reason)
    await ctx.set_command("permissions.change_role", reason)
    changes = body.model_dump(exclude_unset=True, exclude={"grants", "reason"})
    if changes.get("name") is None:
        changes.pop("name", None)
    else:
        changes["name"] = changes["name"].strip()
    taken = changes.get("name") is not None and await ctx.db.scalar(
        select(Role.id).where(Role.name == changes["name"], Role.id != role)
    )
    if taken:
        raise Conflict("permissions.role_name_taken", "Another role already has that name.")
    for name, value in changes.items():
        setattr(found, name, value)
    found.reviewed_at = ctx.now
    await ctx.db.flush()
    if grants is not None and reason is not None:
        before = await role_access(ctx, role)
        _own_reach(ctx, role, before, grants)
        outcome = await guarded(ctx, lambda: _write_grants(ctx, role, grants))
        await _event(
            ctx,
            Entry(
                "permissions.role_changed",
                reason,
                {"role_changed": str(role), "grants": grants, "was": before},
                [role],
            ),
            outcome,
        )
    return (await _role_rows(ctx, role))[0]


async def preview_role(ctx: RequestContext, body: RolePreviewCreate) -> AccessImpactPreview:
    ctx.require("permissions.manage")
    grants = _validated(body.grants)
    if body.role_id is None:
        return AccessImpactPreview(holders=0, gains=[], losses=[], narrowings=[])
    found = await ctx.db.get(Role, body.role_id)
    if found is None:
        raise NotFound("permissions.role_not_found", "There is no such role.")
    if found.is_owner:
        raise Conflict("permissions.owner_fixed", OWNER_FIXED)
    role = body.role_id
    holders = len(
        list(await ctx.db.scalars(select(RoleMember.id).where(RoleMember.role_id == role, LIVE)))
    )
    outcome = await guarded(ctx, lambda: _write_grants(ctx, role, grants), keep=False)
    return AccessImpactPreview(
        holders=holders,
        gains=_changes(outcome.impact.gained),
        losses=_changes(outcome.impact.lost),
        narrowings=_changes(outcome.impact.narrowed),
    )


async def remove_role(ctx: RequestContext, role: UUID, body: RoleRemove | None = None) -> None:
    ctx.require("permissions.manage")
    ctx.require_step_up()
    wanted = body or RoleRemove()
    await ctx.set_command("permissions.remove_role", wanted.reason)
    await lock(ctx)
    found = await ctx.db.get(Role, role)
    if found is None:
        raise NotFound("permissions.role_not_found", "There is no such role.")
    described = await describe_role(ctx, role)
    if described.is_owner or described.is_default:
        raise Conflict(
            "permissions.built_in_role",
            f"{found.name} is one of the roles every company needs, so it cannot be removed.",
        )
    members = list(
        (
            await ctx.db.execute(
                select(RoleMember.id, RoleMember.account_id, RoleMember.is_primary).where(
                    RoleMember.role_id == role
                )
            )
        ).all()
    )
    target = wanted.move_to
    if members and target is None:
        raise Invalid(
            "permissions.move_to_needed",
            f"{len(members)} people hold {found.name}; choose the role they move to.",
            fields={"move_to": "Choose the role its people move to."},
        )
    if target is not None:
        moving = await describe_role(ctx, target)
        if target == role:
            raise Invalid("permissions.same_role", "Choose a different role to move them to.")
        if moving.is_owner and any(not member.is_primary for member in members):
            raise Conflict(
                "permissions.owner_second",
                "The Owner role is never a second role; move these people to another role.",
            )

    moves = [(member, target) for member in members] if target is not None else []

    async def apply() -> None:
        for member, to in moves:
            already = (
                await ctx.db.execute(
                    select(RoleMember.id, RoleMember.is_primary).where(
                        RoleMember.account_id == member.account_id, RoleMember.role_id == to
                    )
                )
            ).first()
            if already is not None:
                await ctx.db.execute(delete(RoleMember).where(RoleMember.id == member.id))
                if member.is_primary and not already.is_primary:
                    await ctx.db.execute(
                        update(RoleMember)
                        .where(RoleMember.id == already.id)
                        .values(is_primary=True, ends_at=None, given_by=ctx.user_id)
                    )
            else:
                await ctx.db.execute(
                    update(RoleMember)
                    .where(RoleMember.id == member.id)
                    .values(role_id=to, given_by=ctx.user_id)
                )
        await ctx.db.execute(delete(Role).where(Role.id == role))

    outcome = await guarded(ctx, apply)
    await _event(
        ctx,
        Entry(
            "permissions.role_removed",
            wanted.reason or f"Removed the role {found.name}",
            {"role_removed": str(role), "move_to": str(target) if target else None},
            [role, *([target] if target else [])],
        ),
        outcome,
    )


async def _placed(
    ctx: RequestContext, account: UUID, body: AccessCreate, *, keep: bool
) -> tuple[Outcome, list[Seat]]:
    if account == ctx.user_id:
        raise Conflict("permissions.own_access", "Ask another admin to change your own roles.")
    await describe_role(ctx, body.role_id)
    if body.second_role_id is not None:
        await describe_role(ctx, body.second_role_id)
    owner = await owner_role(ctx)
    refusal = rules.check_second(
        Placement(body.role_id, body.second_role_id, body.second_ends_at),
        owner or uuid7(),
        ctx.now,
    )
    if refusal is not None:
        raise refused(refusal)
    seats = [Seat(body.role_id, True, None)]
    if body.second_role_id is not None:
        seats.append(Seat(body.second_role_id, False, body.second_ends_at))
    try:
        return await place(ctx, account, seats, keep=keep), seats
    except IntegrityError as error:
        if getattr(error.orig, "sqlstate", None) == "23503":
            raise NotFound("permissions.unknown_subject", "There is no such person.") from error
        raise


async def _memberships(ctx: RequestContext, seats: list[Seat]) -> list[MembershipOut]:
    names = dict(
        (
            await ctx.db.execute(
                select(Role.id, Role.name).where(Role.id.in_([seat.role_id for seat in seats]))
            )
        )
        .tuples()
        .all()
    )
    return [
        MembershipOut(
            role_id=seat.role_id,
            name=names[seat.role_id],
            primary=seat.primary,
            ends_at=seat.ends_at,
        )
        for seat in seats
    ]


async def preview_access(
    ctx: RequestContext, account: UUID, body: AccessCreate
) -> AccessImpactPreview:
    ctx.require("permissions.manage")
    outcome, _ = await _placed(ctx, account, body, keep=False)
    return AccessImpactPreview(
        holders=1,
        gains=_changes(outcome.impact.gained),
        losses=_changes(outcome.impact.lost),
        narrowings=_changes(outcome.impact.narrowed),
    )


async def change_access(ctx: RequestContext, account: UUID, body: AccessCreate) -> AccessOut:
    ctx.require("permissions.manage")
    ctx.require_step_up()
    await ctx.set_command("permissions.change_access", body.reason)
    outcome, seats = await _placed(ctx, account, body, keep=True)
    event = await _event(
        ctx,
        Entry(
            "permissions.access_changed",
            body.reason,
            {"account_id": str(account), **body.model_dump(mode="json", exclude={"reason"})},
            [seat.role_id for seat in seats],
        ),
        outcome,
    )
    return AccessOut(
        event_id=event,
        memberships=await _memberships(ctx, seats),
        gains=_changes(outcome.impact.gained),
        losses=_changes(outcome.impact.lost),
        narrowings=_changes(outcome.impact.narrowed),
    )
