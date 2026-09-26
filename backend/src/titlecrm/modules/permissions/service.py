from uuid import uuid7

from sqlalchemy import delete, insert, select, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden, Invalid, NotFound, refused
from titlecrm.core.security import record
from titlecrm.modules.permissions import rules
from titlecrm.modules.permissions.models import (
    EFFECTIVE,
    Capability,
    DepartmentMember,
    Grant,
    PermissionEvent,
    RoleMember,
)
from titlecrm.modules.permissions.rules import Held, Impact
from titlecrm.modules.permissions.schemas import (
    HeldOut,
    MemberOf,
    PermissionChangeCreate,
    PermissionChangeOut,
    PermissionImpactPreview,
    SubjectKind,
)

LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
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


async def _effective(ctx: RequestContext) -> frozenset[Held]:
    rows = await ctx.db.execute(select(EFFECTIVE.c.account_id, EFFECTIVE.c.capability))
    return frozenset(Held(row.account_id, row.capability) for row in rows)


async def _trial(ctx: RequestContext, change: PermissionChangeCreate, *, keep: bool) -> Impact:
    if not change.grants and not change.memberships:
        raise Invalid(
            "permissions.empty_change", "Name at least one grant or membership to change."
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
    before = await _effective(ctx)
    if ctx.user_id is None or Held(ctx.user_id, rules.MANAGE) not in before:
        raise Forbidden("permissions.missing", "This needs the permissions.manage permission.")
    nested = await ctx.db.begin_nested()
    try:
        await _apply(ctx, change)
        after = await _effective(ctx)
    except IntegrityError as error:
        await nested.rollback()
        if getattr(error.orig, "sqlstate", None) == "23503":
            raise NotFound(
                "permissions.unknown_subject", "A role or person in this change does not exist."
            ) from error
        raise
    refusal = rules.check_managers(after)
    await (nested.commit() if keep and refusal is None else nested.rollback())
    if refusal is not None:
        raise refused(refusal)
    return rules.impact(before, after)


async def _apply(ctx: RequestContext, change: PermissionChangeCreate) -> None:
    for edit in change.grants:
        subject = SUBJECT[edit.kind]
        await ctx.db.execute(
            delete(Grant).where(Grant.capability == edit.capability, subject == edit.subject_id)
        )
        if edit.effect is not None:
            await ctx.db.execute(
                insert(Grant).values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    capability=edit.capability,
                    effect=edit.effect,
                    **{subject.key: edit.subject_id},
                )
            )
    for edit in change.memberships:
        model, column = (
            (RoleMember, RoleMember.role_id)
            if edit.kind is MemberOf.ROLE
            else (DepartmentMember, DepartmentMember.department_id)
        )
        if edit.member:
            await ctx.db.execute(
                pg_insert(model)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    account_id=edit.account_id,
                    **{column.key: edit.subject_id},
                )
                .on_conflict_do_nothing()
            )
        else:
            await ctx.db.execute(
                delete(model).where(model.account_id == edit.account_id, column == edit.subject_id)
            )
