from uuid import UUID

from sqlalchemy import delete, select, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.database import constraint_of
from titlecrm.core.errors import Conflict, Invalid, NotFound, refused
from titlecrm.modules.company import workflow
from titlecrm.modules.company.models import (
    CompanySettings,
    Holiday,
    OrderStatus,
    StageAccess,
    StatusKind,
    WaitingRule,
    WorkflowSettings,
    WorkflowStage,
)
from titlecrm.modules.company.queries import _profile
from titlecrm.modules.company.rules import WorkflowDraft, check_workflow
from titlecrm.modules.company.schemas import (
    CompanyOut,
    CompanyUpdate,
    HolidayCreate,
    HolidayOut,
    StatusOut,
    StatusUpdate,
    WorkflowChange,
    WorkflowOut,
)

UNKNOWN_DEPARTMENT = "fk_stage_access_tenant_id_department_id_departments"
LIVE_DEPARTMENTS = text("SELECT id FROM public.departments WHERE retired_at IS NULL")


async def change_company(ctx: RequestContext, body: CompanyUpdate) -> CompanyOut:
    ctx.require("company.manage")
    await ctx.set_command("company.change")
    changes = body.model_dump(exclude_none=True, mode="json")
    if changes:
        await ctx.db.execute(update(CompanySettings).values(**changes))
    return await _profile(ctx)


async def pause_intake(ctx: RequestContext, paused: bool) -> None:
    await ctx.db.execute(
        insert(CompanySettings)
        .values(tenant_id=ctx.tenant_id, intake_automatic_paused=paused)
        .on_conflict_do_update(
            index_elements=["tenant_id"], set_={"intake_automatic_paused": paused}
        )
    )


async def add_holiday(ctx: RequestContext, body: HolidayCreate) -> HolidayOut:
    ctx.require("company.manage")
    await ctx.set_command("company.add_holiday")
    made = await ctx.db.scalar(
        insert(Holiday)
        .values(tenant_id=ctx.tenant_id, day=body.day, name=body.name, calendar=body.calendar)
        .on_conflict_do_nothing(
            index_elements=["tenant_id", "calendar", "day"],
            index_where=Holiday.removed_at.is_(None),
        )
        .returning(Holiday)
    )
    if made is None:
        raise Conflict("company.holiday_exists", "That day is already a holiday in this calendar.")
    return HolidayOut.model_validate(made)


async def remove_holiday(ctx: RequestContext, holiday: UUID) -> None:
    ctx.require("company.manage")
    await ctx.set_command("company.remove_holiday")
    gone = await ctx.db.scalar(
        update(Holiday)
        .where(Holiday.id == holiday, Holiday.removed_at.is_(None))
        .values(removed_at=ctx.now)
        .returning(Holiday.id)
    )
    if gone is None:
        raise NotFound("company.holiday_not_found", "There is no such holiday.")


def _check_flags(found: OrderStatus, changes: dict[str, object]) -> None:
    flips = {
        name
        for name in ("pauses_clock", "needs_reason")
        if name in changes and changes[name] != getattr(found, name)
    }
    if flips and (found.is_locked or found.kind is StatusKind.TERMINAL):
        raise Invalid(
            "company.status_locked",
            f"{found.name} is a closing status; its pause and reason flags cannot change.",
        )
    if changes.get("pauses_clock") and found.kind is StatusKind.MAIN:
        raise Invalid(
            "company.main_status_cannot_pause",
            f"{found.name} is a main status; only an exception status can pause the clock.",
        )


async def change_status(ctx: RequestContext, status_id: UUID, body: StatusUpdate) -> StatusOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("company.change_status")
    found = await ctx.db.get(OrderStatus, status_id)
    if found is None:
        raise NotFound("company.status_not_found", "There is no such status.")
    changes = body.model_dump(exclude_none=True)
    _check_flags(found, changes)
    for name, value in changes.items():
        setattr(found, name, value)
    await ctx.db.flush()
    return StatusOut.model_validate(found)


def _draft(body: WorkflowChange) -> WorkflowDraft:
    return WorkflowDraft(
        statuses=frozenset(s.code for s in body.statuses),
        waits=frozenset((w.status, w.stage.value, w.who.value) for w in body.waits),
        access=frozenset((a.stage.value, a.department_id, a.access.value) for a in body.access),
        scale=tuple(body.scale),
    )


async def _saved(
    ctx: RequestContext, scale: list[str]
) -> tuple[WorkflowDraft, dict[str, OrderStatus]]:
    rows = await ctx.db.scalars(select(OrderStatus).where(OrderStatus.kind == StatusKind.EXCEPTION))
    statuses = {row.code: row for row in rows}
    waits = await workflow.waiting_rules(ctx)
    access = await workflow.stage_access(ctx)
    return WorkflowDraft(
        statuses=frozenset(statuses),
        waits=frozenset((w.status, w.stage, w.who) for w in waits),
        access=frozenset((a.stage, a.department_id, a.access) for a in access),
        scale=tuple(scale),
    ), statuses


async def _replace_access(ctx: RequestContext, body: WorkflowChange) -> None:
    nested = await ctx.db.begin_nested()
    try:
        await ctx.db.execute(delete(StageAccess))
        ctx.db.add_all(
            StageAccess(
                tenant_id=ctx.tenant_id,
                stage=a.stage,
                department_id=a.department_id,
                access=a.access,
            )
            for a in body.access
        )
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        if constraint_of(error) != UNKNOWN_DEPARTMENT:
            raise
        raise Invalid(
            "workflow.unknown_department", "One of the departments does not exist here."
        ) from error
    await nested.commit()


async def change_workflow(ctx: RequestContext, body: WorkflowChange) -> WorkflowOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("workflow.change")
    found = (await ctx.db.execute(select(WorkflowSettings).with_for_update())).scalar_one()
    if found.version != body.expected_version:
        raise Conflict(
            "workflow.version_changed",
            "Someone else saved the workflow first; reload to see their changes.",
        )
    saved, statuses = await _saved(ctx, found.scale_words)
    names = {code: row.name for code, row in statuses.items()}
    live = frozenset((await ctx.db.execute(LIVE_DEPARTMENTS)).scalars())
    stages = tuple(s.value for s in WorkflowStage)
    problem = check_workflow(_draft(body), saved, stages, names, live)
    if problem is not None:
        raise refused(problem)
    for change in body.statuses:
        row = statuses[change.code]
        row.needs_reason = change.needs_reason
        row.waiting_on = change.waiting_on
        if not change.retired:
            row.retired_at = None
        elif row.retired_at is None:
            row.retired_at = ctx.now
    await ctx.db.execute(delete(WaitingRule))
    ctx.db.add_all(
        WaitingRule(
            tenant_id=ctx.tenant_id,
            status_id=statuses[w.status].id,
            stage=w.stage,
            who=w.who,
        )
        for w in body.waits
    )
    await _replace_access(ctx, body)
    found.version += 1
    found.scale_words = list(body.scale)
    await ctx.db.flush()
    return await workflow.workflow_out(ctx)
