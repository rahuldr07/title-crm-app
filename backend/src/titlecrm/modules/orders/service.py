from collections import defaultdict
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import replace
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError

from titlecrm.core.context import RequestContext
from titlecrm.core.counters import next_number
from titlecrm.core.database import lock_assignment
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, refused
from titlecrm.core.jobs import app, defer
from titlecrm.core.models import Counter
from titlecrm.core.refusal import Refusal
from titlecrm.modules.assignment import (
    ADVICE,
    Loads,
    Placed,
    Plan,
    Unplaced,
    assess,
    ensure_settings,
    level_names,
    load_world,
    override_keys,
    person_of,
    place_order,
    refuse_hard,
    soft_codes,
    trace_json,
)
from titlecrm.modules.clients import client_labels, product_labels
from titlecrm.modules.orders import placement, rules
from titlecrm.modules.orders.loading import (
    check_work,
    holder_of,
    load_statuses,
    load_waits,
    lock_order,
    present,
    present_detail,
    record_event,
    set_parties,
    state_of,
    stop_marks,
    works_of,
)
from titlecrm.modules.orders.models import (
    Order,
    OrderNote,
    OrderRating,
    OrderRatingRevision,
    OrderStage,
    OrderWait,
    QualitySettings,
)
from titlecrm.modules.orders.placement import (
    Placement,
    auto_place,
    carry,
    clear,
    has_unplaced,
    holders_moved,
    load_counts,
    own_load,
    rest_of,
    stages_of,
    waiting_orders,
    write,
)
from titlecrm.modules.orders.placement import (
    facts_of as placement_facts,
)
from titlecrm.modules.orders.planning import open_for_placing, plan_order, rest_out
from titlecrm.modules.orders.ratings import (
    missing_ratings,
    present_ratings,
    quality_row,
    settings_out,
)
from titlecrm.modules.orders.schemas import (
    AssignAll,
    AssignAllOut,
    GiveOut,
    GiveOutOrder,
    GiveOutOut,
    GiveOutPreview,
    GiveOutStage,
    NoteCreate,
    NoteOut,
    OrderCancel,
    OrderChange,
    OrderCreate,
    OrderDetail,
    OrderMove,
    OrderOut,
    OrderReopen,
    PlacementStep,
    QualitySettingsOut,
    QualitySettingsUpdate,
    RatingCreate,
    RatingOut,
    ReplaceOut,
    StageAssign,
    StageUnassign,
)
from titlecrm.modules.sla import SlaCalendar, load_calendar
from titlecrm.modules.staff import names_of_accounts

ALERT_JOB = "notifications.order_alert"
RUSH_JOB = "notifications.rush_waiting"
NUMBER_PREFIX = "ORD"
NUMBER_WIDTH = 5
INVOICED = "orders_not_reopened_while_invoiced"


def _number(value: int) -> str:
    return f"{NUMBER_PREFIX}-{value:0{NUMBER_WIDTH}d}"


async def create_order(
    ctx: RequestContext,
    body: OrderCreate,
    source: dict[str, str] | None = None,
    held: Callable[[], Awaitable[None]] | None = None,
    *,
    wait: bool = False,
) -> OrderDetail:
    ctx.require("orders.create")
    await ctx.set_command("orders.create")
    await lock_assignment(ctx)
    if held is not None:
        await held()
    await ensure_settings(ctx)
    planned = await plan_order(ctx, body, wait=wait)
    plan = planned.plan
    made = Order(
        tenant_id=ctx.tenant_id,
        number=_number(await next_number(ctx, Counter.ORDER)),
        client_id=body.client_id,
        product_id=body.product_id,
        client_file_number=body.client_file_number,
        tier=body.tier,
        status_code=plan.status,
        property_street=body.property_street,
        property_city=body.property_city,
        property_state=body.property_state,
        property_zip=body.property_zip,
        parcel_number=body.parcel_number,
        effective_on=body.effective_on,
        instructions=body.instructions,
        county_id=body.county_id,
        received_at=planned.received_at,
        promise_hours=planned.promise.hours,
        turnaround_hours=plan.turnaround_hours,
        due_at=planned.due_at,
        deadline_zone=planned.found.timezone,
        rate_card_id=planned.found.rate_card_id,
        fee=plan.fee,
        fee_breakdown=planned.breakdown,
        created_by_id=ctx.user_id,
        give_out_pending=wait,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await set_parties(ctx, made, {"buyer": body.buyers, "seller": body.sellers})
    rows = {
        stage: OrderStage(
            tenant_id=ctx.tenant_id,
            order_id=made.id,
            stage=stage,
            status=rules.StageStatus.UNPLACED,
            checkpoint_at=planned.checkpoints[stage.value],
        )
        for stage in rules.Stage
    }
    ctx.db.add_all(rows.values())
    await ctx.db.flush()
    for one in planned.placed:
        write(
            ctx,
            rows[rules.Stage(one.stage)],
            Placement(one.person.account_id, one.day, "auto", trace_json(one.trace), one.reason),
        )
    await ctx.db.flush()
    await record_event(
        ctx,
        made.id,
        rules.Logged.CREATED,
        to_status_code=plan.status,
        data={
            "number": made.number,
            "due_at": planned.due_at.isoformat(),
            "tier": body.tier.value,
            **(source or {}),
        },
    )
    if wait and body.tier is rules.Tier.RUSH and RUSH_JOB in app.tasks:
        await defer(ctx, RUSH_JOB, order_id=made.id)
    return await present_detail(ctx, made, planned.calendar)


REQUIRED = {"property_street", "property_city", "property_state"}


async def change_order(ctx: RequestContext, order_id: UUID, body: OrderChange) -> OrderDetail:
    ctx.require("orders.edit")
    return await _change(ctx, order_id, body, {})


async def revise_order(
    ctx: RequestContext, order_id: UUID, body: OrderChange, source: dict[str, str]
) -> OrderDetail:
    ctx.require("orders.edit")
    return await _change(ctx, order_id, body, source)


async def _change(
    ctx: RequestContext, order_id: UUID, body: OrderChange, source: dict[str, str]
) -> OrderDetail:
    await ctx.set_command("orders.change")
    order = await lock_order(ctx, order_id)
    seen = rules.Seen(body.expected_status, body.lock_version, None, None, None)
    refusal = rules.check_edit(state_of(order), await load_statuses(ctx), seen)
    if refusal is not None:
        raise refused(refusal)
    fields = sorted(body.model_fields_set - {"expected_status", "lock_version"})
    for name in fields:
        value = getattr(body, name)
        if name in ("buyers", "sellers"):
            await set_parties(ctx, order, {name[:-1]: value or []})
        elif value is not None or name not in REQUIRED:
            setattr(order, name, value)
    order.lock_version += 1
    await record_event(ctx, order.id, rules.Logged.CHANGED, data={"fields": fields, **source})
    return await present_detail(ctx, order)


async def add_note(ctx: RequestContext, order_id: UUID, body: NoteCreate) -> NoteOut:
    ctx.require("orders.view")
    await ctx.set_command("orders.add_note")
    order = await lock_order(ctx, order_id)
    await check_work(ctx, order)
    made = OrderNote(
        tenant_id=ctx.tenant_id,
        order_id=order.id,
        author_id=ctx.user_id,
        created_at=ctx.now,
        **dict(body),
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.Logged.NOTE_ADDED,
        data={"note_id": str(made.id), "visibility": made.visibility},
    )
    names = await names_of_accounts(ctx, {made.author_id})
    return NoteOut.model_validate(made, from_attributes=True).model_copy(
        update={"author_name": names.get(made.author_id)}
    )


async def note_from_chat(
    ctx: RequestContext, order_id: UUID, body: str, author_id: UUID, at: datetime
) -> None:
    ctx.require("orders.view")
    order = await lock_order(ctx, order_id)
    await check_work(ctx, order)
    name = (await names_of_accounts(ctx, {author_id})).get(author_id, "someone")
    made = OrderNote(
        tenant_id=ctx.tenant_id,
        order_id=order.id,
        author_id=ctx.user_id,
        created_at=ctx.now,
        body=f"From chat, {name}, {at:%Y-%m-%d %H:%M} UTC: {body}",
        visibility="internal",
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.Logged.NOTE_ADDED,
        data={"note_id": str(made.id), "visibility": made.visibility, "from": "chat"},
    )


async def remove_note(ctx: RequestContext, order_id: UUID, note_id: UUID) -> None:
    ctx.require("orders.view")
    await ctx.set_command("orders.remove_note")
    await check_work(ctx, await lock_order(ctx, order_id))
    found = await _removed(ctx, OrderNote, order_id, note_id, "note")
    if found.author_id != ctx.user_id:
        raise Forbidden("orders.not_your_note", "Only the person who wrote a note can remove it.")


async def _removed[T: OrderNote](
    ctx: RequestContext, model: type[T], order_id: UUID, row_id: UUID, kind: str
) -> T:
    found = await ctx.db.scalar(
        select(model).where(
            model.id == row_id, model.order_id == order_id, model.removed_at.is_(None)
        )
    )
    if found is None:
        raise NotFound(f"orders.{kind}_not_found", f"There is no such {kind}.")
    found.removed_at = ctx.now
    return found


async def _rewait(
    ctx: RequestContext,
    order: Order,
    before: str,
    change: rules.Change,
    entered: tuple[rules.Status, str | None] | None,
) -> None:
    status, waiting_on = entered or (None, None)
    if order.resume_status_code is None and status is None:
        return
    held = await ctx.db.scalar(
        select(OrderWait).where(OrderWait.order_id == order.id, OrderWait.ended_at.is_(None))
    )
    if held is not None:
        held.ended_at = ctx.now
        held.ended_by_id = ctx.user_id
        held.end_note = change.note
        await ctx.db.flush()
        await record_event(
            ctx,
            order.id,
            rules.Logged.WAIT_ENDED,
            from_status_code=held.status_code,
            to_status_code=change.status,
            note=change.note,
            data={
                "wait_id": str(held.id),
                "status": held.status_code,
                "resume_status": held.from_status_code,
                "started_at": held.started_at.isoformat(),
            },
        )
    if status is None or change.resume_status is None:
        return
    made = OrderWait(
        tenant_id=ctx.tenant_id,
        order_id=order.id,
        status_code=status.code,
        from_status_code=change.resume_status,
        reason=change.reason,
        waiting_on=waiting_on or status.waiting_on,
        started_at=ctx.now,
        set_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.Logged.WAIT_STARTED,
        from_status_code=before,
        to_status_code=status.code,
        reason=change.reason,
        data={
            "wait_id": str(made.id),
            "status": status.code,
            "resume_status": change.resume_status,
            "waiting_on": made.waiting_on,
        },
    )


async def _apply(
    ctx: RequestContext,
    order: Order,
    change: rules.Change,
    kind: rules.Logged,
    entered: tuple[rules.Status, str | None] | None = None,
) -> SlaCalendar:
    before = order.status_code
    order.status_code = change.status
    await _rewait(ctx, order, before, change, entered)
    order.resume_status_code = change.resume_status
    live = (await load_calendar(ctx)).in_zone(order.deadline_zone)
    calendar = live.under(order.pause_clock) if change.resumed_from is not None else live
    if order.paused_at is None and change.paused_at is not None:
        order.pause_clock = live.snapshot()
    if change.paused_at is None:
        order.pause_clock = None
    order.paused_at = change.paused_at
    paused_for = timedelta(0)
    if change.resumed_from is not None:
        paused_for = calendar.working_between(change.resumed_from, ctx.now)
        order.paused_working_seconds += int(paused_for.total_seconds())
    previous_due = order.due_at
    order.due_at = calendar.push(change.due_at, paused_for) if paused_for else change.due_at
    shifted = order.due_at != previous_due
    order.lock_version += 1
    if change.status == rules.SENT:
        order.delivered_at = ctx.now
    await _touch_stages(ctx, order.id, change, calendar, paused_for)
    data: dict[str, object] = {}
    if shifted:
        data = {
            "due_at_was": previous_due.isoformat(),
            "due_at": order.due_at.isoformat(),
            "paused_at": change.resumed_from.isoformat() if change.resumed_from else None,
            "paused_working_seconds": int(paused_for.total_seconds()),
            "clock": calendar.clock.mode.value,
        }
    await record_event(
        ctx,
        order.id,
        kind,
        from_status_code=before,
        to_status_code=change.status,
        reason=change.reason,
        note=change.note,
        data=data,
    )
    await ctx.db.flush()
    await holders_moved(ctx, [order.id])
    return live


async def _touch_stages(
    ctx: RequestContext,
    order_id: UUID,
    change: rules.Change,
    calendar: SlaCalendar,
    paused_for: timedelta,
) -> None:
    held = {
        s.stage: s
        for s in await ctx.db.scalars(
            select(OrderStage)
            .where(OrderStage.order_id == order_id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )
    }
    now_on = rules.STAGE_OF_STATUS.get(change.status)
    for row in held.values():
        if row.working_since is not None and row.stage is not now_on:
            await stop_marks(ctx, [row], _stop_reason(change, row.stage))
    if paused_for:
        for row in held.values():
            if row.checkpoint_at is not None and row.status is not rules.StageStatus.FINISHED:
                row.checkpoint_at = calendar.push(row.checkpoint_at, paused_for)
    for stage in change.finish_stages:
        row = held[stage]
        if row.status is rules.StageStatus.FINISHED:
            continue
        row.status = rules.StageStatus.FINISHED
        row.started_at = row.started_at or ctx.now
        row.finished_at = ctx.now
        row.finished_by_id = row.assignee_id or ctx.user_id
    for stage in change.reopen_stages:
        row = held[stage]
        row.status = (
            rules.StageStatus.UNPLACED if row.assignee_id is None else rules.StageStatus.ASSIGNED
        )
        row.started_at = None
        row.finished_at = None
        row.finished_by_id = None
    if change.start_stage is not None:
        row = held[change.start_stage]
        if row.status is not rules.StageStatus.FINISHED:
            row.status = rules.StageStatus.IN_PROGRESS
            row.started_at = row.started_at or ctx.now


def _stop_reason(change: rules.Change, stage: rules.Stage) -> rules.StopReason:
    if stage in change.finish_stages:
        return rules.StopReason.FINISHED
    if change.status == rules.CANCELED:
        return rules.StopReason.CANCELLED
    if change.resume_status is not None:
        return rules.StopReason.HELD
    return rules.StopReason.MOVED


def _seen(
    body: OrderMove | OrderCancel | OrderReopen, to: str | None, reason: str | None
) -> rules.Seen:
    return rules.Seen(body.expected_status, body.lock_version, to, reason, body.note)


def _entered(
    statuses: tuple[rules.Status, ...], change: rules.Change, body: OrderMove
) -> tuple[rules.Status, str | None] | None:
    target = next(s for s in statuses if s.code == change.status)
    if target.kind != rules.EXCEPTION:
        if body.waiting_on is not None:
            raise Invalid(
                "orders.waiting_on_needs_wait",
                "Say whom the order waits on only when you set a waiting status.",
            )
        return None
    return target, body.waiting_on.value if body.waiting_on else None


async def move_order(ctx: RequestContext, order_id: UUID, body: OrderMove) -> OrderOut:
    ctx.require("orders.move.own")
    await ctx.set_command("orders.move", body.reason)
    statuses = await load_statuses(ctx)
    placing = await has_unplaced(ctx, order_id) or rules.goes_back(
        statuses, body.expected_status, body.to
    )
    if placing:
        await lock_assignment(ctx)
    order = await lock_order(ctx, order_id)
    change = rules.move(state_of(order), statuses, _seen(body, body.to, body.reason), ctx.now)
    if isinstance(change, Refusal):
        raise refused(change)
    if body.delivery_method and body.to != rules.SENT:
        raise Invalid(
            "orders.delivery_only_on_send", "A delivery method goes only with a move to Sent."
        )
    if body.to == rules.SENT:
        order.delivery_method = body.delivery_method or "email"
    if "orders.move" not in ctx.capabilities:
        mover = rules.Mover(
            await holder_of(ctx, order, statuses), ctx.user_id, await works_of(ctx, ctx.user_id)
        )
        own = rules.own_move(
            state_of(order),
            statuses,
            await load_waits(ctx),
            _seen(body, body.to, body.reason),
            mover,
        )
        if own is not None:
            raise refused(own)
    entered = _entered(statuses, change, body)
    if body.rating is not None:
        await _rate_on_move(ctx, order, statuses, body)
    unrated = await missing_ratings(
        ctx, order.id, change.finish_stages, change.status == rules.SENT
    )
    if unrated is not None:
        raise refused(unrated)
    left = body.expected_status
    live = await _apply(ctx, order, change, rules.Logged.MOVED, entered)
    if placing:
        await _replan(ctx, order, change.reopen_stages)
    moved = await present(ctx, order, live)
    await _alert(ctx, order, statuses, left)
    return moved


async def _rate_on_move(
    ctx: RequestContext, order: Order, statuses: tuple[rules.Status, ...], body: OrderMove
) -> None:
    ctx.require("quality.rate.own")
    checker = rules.stage_owning(statuses, order.status_code)
    stage = rules.CHECKED.get(checker) if checker is not None else None
    if stage is None or body.rating is None:
        raise Invalid(
            "orders.nothing_to_rate",
            "This order is not on a QC stage, so there is nothing to rate.",
        )
    score = body.rating.score
    await _rate(ctx, order, stage, rules.Scores(score, score, score), body.rating.note)


async def _alert(
    ctx: RequestContext, order: Order, statuses: tuple[rules.Status, ...], left: str
) -> None:
    if ALERT_JOB not in app.tasks:
        return
    alert = rules.alert_of(statuses, left, order.status_code, "orders.move" in ctx.capabilities)
    if alert is None:
        return
    if alert is rules.OrderAlert.WAITED:
        await defer(ctx, ALERT_JOB, order_id=order.id, alert=alert, at=ctx.now)
        return
    holder = await holder_of(ctx, order, statuses)
    if holder is not None and holder != ctx.user_id:
        await defer(ctx, ALERT_JOB, order_id=order.id, alert=alert, at=ctx.now, holder_id=holder)


async def _replan(ctx: RequestContext, order: Order, reopened: tuple[rules.Stage, ...]) -> None:
    world = await load_world(ctx)
    held = await stages_of(ctx, order.id)
    for stage in reopened:
        carry(held[stage], world, {})
    await ctx.db.flush()
    await auto_place(ctx, order, world)


async def cancel_order(ctx: RequestContext, order_id: UUID, body: OrderCancel) -> OrderOut:
    ctx.require("orders.cancel")
    await ctx.set_command("orders.cancel", body.reason)
    order = await lock_order(ctx, order_id)
    change = rules.cancel(state_of(order), await load_statuses(ctx), _seen(body, None, body.reason))
    if isinstance(change, Refusal):
        raise refused(change)
    order.cancelled_at = ctx.now
    order.cancelled_by_id = ctx.user_id
    order.cancel_reason = body.reason
    order.cancel_note = body.note
    return await present(ctx, order, await _apply(ctx, order, change, rules.Logged.CANCELLED))


async def reopen_order(ctx: RequestContext, order_id: UUID, body: OrderReopen) -> OrderOut:
    ctx.require("orders.reopen")
    await ctx.set_command("orders.reopen", body.reason)
    await lock_assignment(ctx)
    order = await lock_order(ctx, order_id)
    change = rules.reopen(
        state_of(order), await load_statuses(ctx), _seen(body, body.to, body.reason)
    )
    if isinstance(change, Refusal):
        raise refused(change)
    if order.status_code == rules.CANCELED:
        order.cancelled_at = None
        order.cancelled_by_id = None
        order.cancel_reason = None
        order.cancel_note = None
    order.reopened_at = ctx.now
    order.reopened_by_id = ctx.user_id
    order.reopen_reason = body.reason
    order.reopen_note = body.note
    order.delivered_at = None
    order.delivery_method = None
    try:
        live = await _apply(ctx, order, change, rules.Logged.REOPENED)
    except DBAPIError as error:
        if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == INVOICED:
            raise Conflict(
                "orders.invoiced",
                "This order is on an issued invoice; credit the invoice before reopening it.",
            ) from error
        raise
    await _replan(ctx, order, change.reopen_stages)
    return await present(ctx, order, live)


async def rate_order(ctx: RequestContext, order_id: UUID, body: RatingCreate) -> RatingOut:
    ctx.require("quality.rate.own")
    await ctx.set_command("quality.rate")
    order = await lock_order(ctx, order_id)
    scores = (
        rules.Scores(body.score, body.score, body.score)
        if body.score is not None
        else rules.Scores(body.accuracy or 0, body.completeness or 0, body.format or 0)
    )
    rated = await _rate(ctx, order, rules.Stage(body.stage.value), scores, body.note)
    return (await present_ratings(ctx, [rated]))[0]


async def _rate(
    ctx: RequestContext,
    order: Order,
    stage: rules.Stage,
    scores: rules.Scores,
    note: str | None,
) -> OrderRating:
    held = {
        s.stage: s
        for s in await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order.id))
    }
    work, checker = held[stage], held[rules.CHECKER_OF[stage]]
    current = await ctx.db.scalar(
        select(OrderRating).where(OrderRating.order_id == order.id, OrderRating.stage == stage)
    )
    score = rules.score_of(scores)
    threshold = (await quality_row(ctx)).defect_threshold
    refusal = (
        rules.rate(
            rules.RateFacts(
                order.status_code,
                ctx.user_id or UUID(int=0),
                work.status is rules.StageStatus.FINISHED,
                work.finished_by_id,
                checker.status,
                checker.finished_by_id,
                checker.assignee_id,
                "quality.rate" in ctx.capabilities,
                score,
                threshold,
                note,
            )
        )
        or rules.check_scores(scores)
        or rules.check_threshold(threshold)
    )
    rated = work.finished_by_id
    if refusal is not None or rated is None:
        raise refused(refusal or rules.rate_unfinished())
    figures = {
        "rater_id": ctx.user_id,
        "accuracy": scores.accuracy,
        "completeness": scores.completeness,
        "format": scores.format,
        "score": score,
        "overall": rules.overall(scores),
        "defect": rules.is_defect(score, threshold),
        "note": note,
        "rated_at": ctx.now,
    }
    if current is None:
        current = OrderRating(
            tenant_id=ctx.tenant_id,
            order_id=order.id,
            stage=stage,
            rated_id=rated,
            revision=1,
            **figures,
        )
        ctx.db.add(current)
    else:
        ctx.db.add(
            OrderRatingRevision(
                tenant_id=ctx.tenant_id,
                rating_id=current.id,
                revision=current.revision,
                **{name: getattr(current, name) for name in figures},
            )
        )
        for name, value in figures.items():
            setattr(current, name, value)
        current.rated_id = rated
        current.revision += 1
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.Logged.RATED,
        note=note,
        data={
            "stage": stage.value,
            "score": score,
            "overall": f"{figures['overall']:.2f}",
            "defect": figures["defect"],
            "revision": current.revision,
        },
    )
    return current


async def change_quality_settings(
    ctx: RequestContext, body: QualitySettingsUpdate
) -> QualitySettingsOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("quality.change_settings")
    await ctx.db.execute(
        insert(QualitySettings)
        .values(tenant_id=ctx.tenant_id)
        .on_conflict_do_nothing(index_elements=["tenant_id"])
    )
    row = await quality_row(ctx)
    for name, value in body.model_dump(exclude_none=True).items():
        setattr(row, name, value)
    await ctx.db.flush()
    return settings_out(row)


def _check_holder(expected: UUID | None, row: OrderStage) -> None:
    if expected not in (None, row.assignee_id):
        raise Conflict(
            "assignment.holder_changed",
            "Someone changed who holds that stage after you opened it; reload to see who has it"
            " now.",
        )


def _require_override(
    body: StageAssign | AssignAll, codes: list[str], blocked: str, why: tuple[str, str]
) -> str | None:
    if set(codes) - set(body.confirm):
        raise Conflict("assignment.soft_block", blocked, confirm=codes)
    if not codes:
        return None
    if not (body.override_reason and body.override_reason.strip()):
        raise Invalid("assignment.reason_required", why[0], fields={"override_reason": why[1]})
    return body.override_reason


async def _place_by_hand(
    ctx: RequestContext, order_id: UUID, stage: rules.Stage, body: StageAssign, *, again: bool
) -> OrderOut:
    await lock_assignment(ctx)
    await ctx.set_command("orders.reassign_stage" if again else "orders.assign_stage")
    order = await lock_order(ctx, order_id)
    if order.status_code in (rules.SENT, rules.CANCELED):
        raise Conflict("orders.locked", "A closed order cannot be placed.")
    held = await stages_of(ctx, order.id)
    row = held[stage]
    if row.status is rules.StageStatus.FINISHED:
        raise Conflict("orders.stage_finished", "That stage is finished, so it cannot be placed.")
    if again and row.assignee_id is None:
        raise Conflict("assignment.not_placed", "That stage is not placed yet; assign it instead.")
    if not again and row.assignee_id is not None:
        raise Conflict(
            "assignment.already_placed",
            "Someone placed that stage after you opened it; reload, or reassign it instead.",
        )
    _check_holder(body.expected_assignee_id, row)
    world = await load_world(ctx, {body.planned_on} if body.planned_on else ())
    day = body.planned_on or world.plan_day
    if day < world.today:
        raise Invalid("assignment.day_past", "A stage cannot be planned for a day that has passed.")
    person = person_of(world, body.staff_member_id)
    if person is None:
        raise Invalid(
            "assignment.person_not_active", "That person is not an active member of the staff."
        )
    facts = placement_facts(order, held.values())
    loads = own_load(await load_counts(ctx, {day}), row, day)
    verdict = assess(world, facts, stage.value, person, Plan(loads, day)).verdict
    blocked = refuse_hard(verdict)
    if blocked is not None:
        raise refused(blocked)
    codes = soft_codes(verdict)
    reason = _require_override(
        body,
        codes,
        "; ".join(v.detail for v in verdict.soft)
        + ". Resend with these codes in confirm and a reason to place anyway.",
        (
            "Placing past a soft block needs a recorded reason.",
            "Say why this person takes the stage.",
        ),
    )
    before = row.assignee_id
    if before != person.account_id:
        await stop_marks(ctx, [row], rules.StopReason.REASSIGNED)
    write(
        ctx,
        row,
        Placement(
            person.account_id,
            day,
            "manual",
            [
                {"rule": "manual", "left": 1, "note": f"placed by hand on {person.name}"},
                *[{"rule": v.code, "left": 1, "note": v.detail} for v in verdict.soft],
            ],
            f"placed by hand on {person.name}",
            tuple(override_keys(*verdict.soft)),
            reason,
        ),
    )
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.Logged.PLACED,
        reason=reason,
        data={
            "stage": stage.value,
            "from": str(before) if before else None,
            "to": str(person.account_id),
            "source": "manual",
            "overridden": codes,
            "planned_on": day.isoformat(),
        },
    )
    await holders_moved(ctx, [order.id])
    return await present(ctx, order)


async def assign_stage(
    ctx: RequestContext, order_id: UUID, stage: rules.Stage, body: StageAssign
) -> OrderOut:
    ctx.require("assign.manage")
    return await _place_by_hand(ctx, order_id, stage, body, again=False)


async def reassign_stage(
    ctx: RequestContext, order_id: UUID, stage: rules.Stage, body: StageAssign
) -> OrderOut:
    ctx.require("assign.manage")
    return await _place_by_hand(ctx, order_id, stage, body, again=True)


OVER_TARGET = "assignment.over_target"


async def assign_all(ctx: RequestContext, order_id: UUID, body: AssignAll) -> AssignAllOut:
    ctx.require("assign.manage")
    await lock_assignment(ctx)
    await ctx.set_command("orders.assign_all", body.override_reason)
    order = open_for_placing(await lock_order(ctx, order_id))
    order.give_out_pending = False
    rows = await stages_of(ctx, order.id)
    rest = await rest_of(ctx, order, rows.values())
    over = [one for one in rest.picks if one.over]
    names = ", ".join(
        f"{one.placed.person.name} is at {one.load} of a {one.placed.person.target} target"
        for one in over
    )
    reason = _require_override(
        body,
        [OVER_TARGET] if over else [],
        f"{names} on {rest.day.isoformat()}, so this plan puts them over it. Resend with"
        f" {OVER_TARGET} in confirm and a reason, or assign those stages by hand to someone"
        " with room.",
        (
            "Going past a daily target needs a recorded reason.",
            "Say why these people take more than their target.",
        ),
    )
    for one in rest.picks:
        placed = one.placed
        write(
            ctx,
            rows[rules.Stage(placed.stage)],
            Placement(
                placed.person.account_id,
                placed.day,
                "manual",
                trace_json(placed.trace),
                placed.reason,
                (OVER_TARGET,) if one.over else (),
                reason if one.over else None,
            ),
        )
    await ctx.db.flush()
    for one in rest.picks:
        await record_event(
            ctx,
            order.id,
            rules.Logged.PLACED,
            reason=reason if one.over else None,
            data={
                "stage": one.placed.stage,
                "from": None,
                "to": str(one.placed.person.account_id),
                "source": "assign_all",
                "overridden": [OVER_TARGET] if one.over else [],
                "planned_on": one.placed.day.isoformat(),
            },
        )
    await holders_moved(ctx, [order.id])
    return AssignAllOut(**dict(rest_out(rest)), order=await present(ctx, order))


async def unassign_stage(
    ctx: RequestContext, order_id: UUID, stage: rules.Stage, body: StageUnassign
) -> OrderOut:
    ctx.require("assign.manage")
    await lock_assignment(ctx)
    await ctx.set_command("orders.unassign_stage")
    order = open_for_placing(await lock_order(ctx, order_id))
    row = (await stages_of(ctx, order.id))[stage]
    if row.status is rules.StageStatus.FINISHED or row.assignee_id is None:
        raise Conflict("assignment.not_placed", "That stage has no one to take off it.")
    _check_holder(body.expected_assignee_id, row)
    before = row.assignee_id
    await stop_marks(ctx, [row], rules.StopReason.UNASSIGNED)
    clear(row)
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.Logged.PLACED,
        data={"stage": stage.value, "from": str(before), "to": None, "source": "manual"},
    )
    await holders_moved(ctx, [order.id])
    return await present(ctx, order)


async def replace_now(ctx: RequestContext) -> ReplaceOut:
    ctx.require("assign.manage")
    await lock_assignment(ctx)
    await ctx.set_command("orders.replace_unavailable_staff")
    done = await placement.replace_stale(ctx, rules_changed=True)
    return ReplaceOut(
        placed=done.placed,
        replaced=done.replaced,
        cleared=done.cleared,
        kept=done.kept,
        carried=done.carried,
    )


def _steps(one: Placed | Unplaced) -> list[PlacementStep]:
    return [PlacementStep.model_validate(step) for step in trace_json(one.trace)]


def _given(
    names: Mapping[str, str],
    levels: dict[UUID, str],
    start: Loads,
    checkpoint: datetime,
    one: Placed | Unplaced,
) -> GiveOutStage:
    if isinstance(one, Unplaced):
        return GiveOutStage(
            stage=rules.Stage(one.stage),
            checkpoint_at=checkpoint,
            department_name=names.get(one.stage),
            person_id=None,
            person_name=None,
            level_name=None,
            load=None,
            target=None,
            day=None,
            reason=one.detail,
            cause=one.cause.value,
            advice=ADVICE[one.cause][1],
            trace=_steps(one),
        )
    who = one.person
    return GiveOutStage(
        stage=rules.Stage(one.stage),
        checkpoint_at=checkpoint,
        department_name=names.get(one.stage),
        person_id=who.account_id,
        person_name=who.name,
        level_name=levels.get(who.account_id),
        load=start.get((who.account_id, one.day), 0),
        target=who.target,
        day=one.day,
        reason=one.reason,
        cause=None,
        advice=None,
        trace=_steps(one),
    )


async def _hand_out(
    ctx: RequestContext,
    order: Order,
    held: dict[rules.Stage, OrderStage],
    placed: list[Placed],
    checkpoints: dict[rules.Stage, datetime],
) -> None:
    for row in held.values():
        if row.status is not rules.StageStatus.FINISHED:
            row.checkpoint_at = checkpoints[row.stage]
    for one in placed:
        write(
            ctx,
            held[rules.Stage(one.stage)],
            Placement(
                one.person.account_id, one.day, "given_out", trace_json(one.trace), one.reason
            ),
        )
    order.give_out_pending = False
    await ctx.db.flush()
    for one in placed:
        await record_event(
            ctx,
            order.id,
            rules.Logged.PLACED,
            data={
                "stage": one.stage,
                "from": None,
                "to": str(one.person.account_id),
                "source": "given_out",
            },
        )


async def give_out(
    ctx: RequestContext, body: GiveOutPreview | GiveOut, *, commit: bool
) -> GiveOutOut:
    ctx.require("assign.manage")
    if commit:
        await lock_assignment(ctx)
        await ctx.set_command("orders.give_out")
    orders = await waiting_orders(ctx, body.order_ids, lock=commit)
    query = select(OrderStage).where(OrderStage.order_id.in_([o.id for o in orders]))
    rows: dict[UUID, dict[rules.Stage, OrderStage]] = defaultdict(dict)
    for row in await ctx.db.scalars(query.with_for_update() if commit else query):
        rows[row.order_id][row.stage] = row
    loaded = await load_world(ctx)
    world = replace(loaded, auto_place=True, enforce=replace(loaded.enforce, target=True))
    day = world.plan_day
    loads = await load_counts(ctx, {day})
    start = dict(loads)
    calendar = await load_calendar(ctx)
    levels = await level_names(ctx)
    clients = await client_labels(ctx, {o.client_id for o in orders})
    products = await product_labels(ctx, {o.product_id for o in orders})
    handed: list[GiveOutOrder] = []
    for order in orders:
        held = rows[order.id]
        placed, left = place_order(world, placement_facts(order, held.values()), loads, day)
        split = dict(
            calendar.in_zone(order.deadline_zone).checkpoints(
                ctx.now, order.turnaround_hours, order.product_id, order.tier.value
            )
        )
        checkpoints = {stage: min(split[stage.value], order.due_at) for stage in held}
        if commit:
            await _hand_out(ctx, order, held, placed, checkpoints)
        acted = sorted(
            [*placed, *left], key=lambda one: rules.STAGE_ORDER.index(rules.Stage(one.stage))
        )
        handed.append(
            GiveOutOrder(
                order_id=order.id,
                number=order.number,
                client_name=clients[order.client_id].name,
                product_name=products[order.product_id].name,
                tier=order.tier,
                due_at=order.due_at,
                stages=[
                    _given(world.names, levels, start, checkpoints[rules.Stage(one.stage)], one)
                    for one in acted
                ],
            )
        )
    if commit:
        await holders_moved(ctx, [o.order_id for o in handed if any(s.person_id for s in o.stages)])
    missing = set(body.order_ids or ()) - {o.id for o in orders}
    skipped = (
        list(
            await ctx.db.scalars(
                select(Order.number).where(Order.id.in_(missing)).order_by(Order.number)
            )
        )
        if missing
        else []
    )
    return GiveOutOut(orders=handed, skipped=skipped)
