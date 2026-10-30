from uuid import UUID, uuid7

from sqlalchemy import delete, insert, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, refused
from titlecrm.core.security import record
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.membership import (
    LOCK,
    base,
    check_roles,
    default_role,
    effective,
    guarded,
)
from titlecrm.modules.permissions.models import (
    Capability,
    Grant,
    GrantEffect,
    PermissionEvent,
    Role,
    RoleMember,
)
from titlecrm.modules.permissions.queries import _role_rows
from titlecrm.modules.permissions.rules import Held, Impact
from titlecrm.modules.permissions.schemas import (
    HeldOut,
    MemberOf,
    PermissionChangeCreate,
    PermissionChangeOut,
    PermissionImpactPreview,
    RoleCreate,
    RoleOut,
    RoleUpdate,
    SubjectKind,
)

SUBJECT = {
    SubjectKind.ROLE: Grant.role_id,
    SubjectKind.DEPARTMENT: Grant.department_id,
    SubjectKind.PERSON: Grant.account_id,
}


async def preview_change(
    ctx: RequestContext, change: PermissionChangeCreate
) -> PermissionImpactPreview:
    ctx.require("permissions.manage")
    found = await _trial(ctx, change, keep=False)
    return PermissionImpactPreview(gained=_out(found.gained), lost=_out(found.lost))


async def change_permissions(
    ctx: RequestContext, change: PermissionChangeCreate
) -> PermissionChangeOut:
    ctx.require("permissions.manage")
    ctx.require_step_up()
    await ctx.set_command("permissions.change", change.reason)
    found = await _trial(ctx, change, keep=True)
    event = uuid7()
    gained, lost = _out(found.gained), _out(found.lost)
    await ctx.db.execute(
        insert(PermissionEvent).values(
            id=event,
            tenant_id=ctx.tenant_id,
            actor_id=ctx.user_id,
            reason=change.reason,
            detail={
                "change": change.model_dump(mode="json"),
                "gained": [held.model_dump(mode="json") for held in gained],
                "lost": [held.model_dump(mode="json") for held in lost],
            },
        )
    )
    await record(
        ctx,
        "permissions.changed",
        ctx.user_id,
        {"event": str(event), "gained": len(gained), "lost": len(lost)},
    )
    return PermissionChangeOut(event_id=event, gained=gained, lost=lost)


def _out(found: tuple[Held, ...]) -> list[HeldOut]:
    return [HeldOut(account_id=held.account_id, capability=held.capability) for held in found]


async def _trial(ctx: RequestContext, change: PermissionChangeCreate, *, keep: bool) -> Impact:
    if not change.grants and not change.memberships:
        raise Invalid(
            "permissions.empty_change", "Name at least one grant or membership to change."
        )
    if any(edit.kind is MemberOf.DEPARTMENT for edit in change.memberships):
        raise Invalid(
            "permissions.department_via_staff",
            "Change a person's departments through the staff edit.",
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
    await ctx.db.execute(LOCK, {"key": f"permissions:{ctx.tenant_id}"})
    for edit in change.memberships:
        if edit.member:
            await check_roles(ctx, edit.account_id, [edit.subject_id])
    before = await effective(ctx)
    if ctx.user_id is None or Held(ctx.user_id, rules.MANAGE) not in before:
        raise Forbidden("permissions.missing", "This needs the permissions.manage permission.")
    nested = await ctx.db.begin_nested()
    try:
        await _apply(ctx, change)
        after = await effective(ctx)
    except IntegrityError as error:
        await nested.rollback()
        if getattr(error.orig, "sqlstate", None) == "23503":
            raise NotFound(
                "permissions.unknown_subject", "A role or person in this change does not exist."
            ) from error
        raise
    found = rules.impact(before, after)
    refusal = rules.check_reach(
        ctx.user_id, before, found.gained, await base(ctx)
    ) or rules.check_managers(after)
    await (nested.commit() if keep and refusal is None else nested.rollback())
    if refusal is not None:
        raise refused(refusal)
    return found


async def _apply(ctx: RequestContext, change: PermissionChangeCreate) -> None:
    for edit in change.grants:
        subject = SUBJECT[edit.kind]
        await ctx.db.execute(
            delete(Grant).where(Grant.capability == edit.capability, subject == edit.subject_id)
        )
        if edit.effect is not None:
            await _grant(ctx, edit.kind, edit.subject_id, edit.capability, edit.effect)
        paired = rules.PAIRED.get(edit.capability)
        if (
            paired
            and edit.effect is GrantEffect.ALLOW
            and not await ctx.db.scalar(
                select(Grant.id).where(Grant.capability == paired, subject == edit.subject_id)
            )
        ):
            await _grant(ctx, edit.kind, edit.subject_id, paired, GrantEffect.ALLOW)
    for edit in change.memberships:
        if edit.member:
            await ctx.db.execute(
                pg_insert(RoleMember)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    account_id=edit.account_id,
                    role_id=edit.subject_id,
                )
                .on_conflict_do_nothing()
            )
        else:
            await ctx.db.execute(
                delete(RoleMember).where(
                    RoleMember.account_id == edit.account_id, RoleMember.role_id == edit.subject_id
                )
            )


async def _grant(
    ctx: RequestContext, kind: SubjectKind, subject: UUID, capability: str, effect: GrantEffect
) -> None:
    await ctx.db.execute(
        insert(Grant).values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            capability=capability,
            effect=effect,
            **{SUBJECT[kind].key: subject},
        )
    )


async def create_role(ctx: RequestContext, body: RoleCreate) -> RoleOut:
    ctx.require("permissions.manage")
    await ctx.set_command("permissions.create_role")
    made = await ctx.db.scalar(
        pg_insert(Role)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            name=body.name.strip(),
            description=body.description,
        )
        .on_conflict_do_nothing(constraint="uq_roles_tenant_id_name")
        .returning(Role.id)
    )
    if made is None:
        raise Conflict("permissions.role_name_taken", "Another role already has that name.")
    return (await _role_rows(ctx, made))[0]


async def change_role(ctx: RequestContext, role: UUID, body: RoleUpdate) -> RoleOut:
    ctx.require("permissions.manage")
    await ctx.set_command("permissions.change_role")
    found = await ctx.db.get(Role, role)
    if found is None:
        raise NotFound("permissions.role_not_found", "There is no such role.")
    changes = body.model_dump(exclude_unset=True)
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
    await ctx.db.flush()
    return (await _role_rows(ctx, role))[0]


async def remove_role(ctx: RequestContext, role: UUID) -> None:
    ctx.require("permissions.manage")
    ctx.require_step_up()
    await ctx.set_command("permissions.remove_role")
    found = await ctx.db.get(Role, role)
    if found is None:
        raise NotFound("permissions.role_not_found", "There is no such role.")
    if found.key is not None:
        raise Conflict(
            "permissions.built_in_role",
            f"{found.name} is one of the roles every company needs, so it cannot be removed.",
        )
    fallback = await default_role(ctx)

    async def apply() -> None:
        members = list(
            await ctx.db.scalars(select(RoleMember.account_id).where(RoleMember.role_id == role))
        )
        for account in members:
            await ctx.db.execute(
                pg_insert(RoleMember)
                .values(id=uuid7(), tenant_id=ctx.tenant_id, role_id=fallback, account_id=account)
                .on_conflict_do_nothing()
            )
        await ctx.db.execute(delete(Role).where(Role.id == role))

    await ctx.db.execute(LOCK, {"key": f"permissions:{ctx.tenant_id}"})
    await guarded(ctx, apply)
    await record(ctx, "permissions.role_removed", ctx.user_id, {"role": str(role)})
