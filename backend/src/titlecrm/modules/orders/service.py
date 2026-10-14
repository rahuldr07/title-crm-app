from datetime import UTC, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import DBAPIError

from titlecrm.core.context import RequestContext
from titlecrm.core.counters import next_number
from titlecrm.core.errors import Conflict, refused
from titlecrm.core.models import Counter
from titlecrm.core.refusal import Refusal
from titlecrm.modules.clients import Quote, quote
from titlecrm.modules.counties import require_county
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import (
    load_statuses,
    lock_order,
    present,
    present_detail,
    state_of,
)
from titlecrm.modules.orders.models import (
    Order,
    OrderEvent,
    OrderRating,
    OrderRatingRevision,
    OrderStage,
    QualitySettings,
)
from titlecrm.modules.orders.ratings import (
    missing_ratings,
    present_rating,
    quality_row,
    settings_out,
)
from titlecrm.modules.orders.schemas import (
    OrderCancel,
    OrderCreate,
    OrderDetail,
    OrderMove,
    OrderOut,
    OrderReopen,
    QualitySettingsOut,
    QualitySettingsUpdate,
    RatingCreate,
    RatingOut,
)
from titlecrm.modules.sla import Promised, SlaCalendar, load_calendar, promised_hours

NUMBER_PREFIX = "ORD"
NUMBER_WIDTH = 5
INVOICED = "orders_not_reopened_while_invoiced"


def _number(value: int) -> str:
    return f"{NUMBER_PREFIX}-{value:0{NUMBER_WIDTH}d}"


def _breakdown(
    plan: rules.NewOrderPlan,
    found: Quote,
    promise: Promised,
    tier: rules.Tier,
    calendar: SlaCalendar,
) -> dict[str, object]:
    return {
        "rate_card_id": str(found.rate_card_id),
        "promise_rule_id": str(promise.rule_id),
        "tier": tier.value,
        "base": f"{plan.base_price:.2f}",
        "surcharge": f"{plan.surcharge:.2f}",
        "total": f"{plan.fee:.2f}",
        "promise_hours": promise.hours,
        "turnaround_hours": plan.turnaround_hours,
        "clock": calendar.clock.mode.value,
        "zone": calendar.zone.key,
    }


async def create_order(ctx: RequestContext, body: OrderCreate) -> OrderDetail:
    ctx.require("orders.create")
    await ctx.set_command("orders.create")
    received_at = body.received_at or ctx.now
    late = rules.check_received(received_at, ctx.now, "orders.backdate" in ctx.capabilities)
    if late is not None:
        raise refused(late)
    received_at = received_at.astimezone(UTC)
    if body.county_id is not None:
        await require_county(ctx, body.county_id)
    found = await quote(ctx, body.client_id, body.product_id, body.tier.value, received_at)
    promise = await promised_hours(ctx, body.client_id, body.product_id)
    plan = rules.plan_new_order(
        rules.NewOrder(
            tier=body.tier,
            promise_hours=promise.hours,
            terms=rules.TierTerms(
                found.priority_divisor, found.rush_divisor, found.rush_minimum_hours
            ),
            base_price=found.base_price,
            fee=found.price,
            received_at=received_at,
            statuses=await load_statuses(ctx),
            may_backdate="orders.backdate" in ctx.capabilities,
        ),
        ctx.now,
    )
    if isinstance(plan, Refusal):
        raise refused(plan)
    calendar = (await load_calendar(ctx)).in_zone(found.timezone)
    due_at = calendar.due_at(received_at, plan.turnaround_hours)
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
        county_id=body.county_id,
        received_at=received_at,
        promise_hours=promise.hours,
        turnaround_hours=plan.turnaround_hours,
        due_at=due_at,
        deadline_zone=found.timezone,
        rate_card_id=found.rate_card_id,
        fee=plan.fee,
        fee_breakdown=_breakdown(plan, found, promise, body.tier, calendar),
        created_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    checkpoints = dict(
        calendar.checkpoints(received_at, plan.turnaround_hours, body.product_id, body.tier.value)
    )
    ctx.db.add_all(
        OrderStage(
            tenant_id=ctx.tenant_id,
            order_id=made.id,
            stage=stage,
            status=rules.StageStatus.UNPLACED,
            checkpoint_at=checkpoints[stage.value],
        )
        for stage in rules.Stage
    )
    await ctx.db.flush()
    await _record(
        ctx,
        made.id,
        rules.EventKind.CREATED,
        to_status_code=plan.status,
        data={"number": made.number, "due_at": due_at.isoformat(), "tier": body.tier.value},
    )
    return await present_detail(ctx, made, calendar)


async def _record(
    ctx: RequestContext, order_id: UUID, kind: rules.EventKind, **fields: Any
) -> None:
    ctx.db.add(
        OrderEvent(
            tenant_id=ctx.tenant_id,
            order_id=order_id,
            kind=kind,
            actor_id=ctx.user_id,
            occurred_at=ctx.now,
            data=fields.pop("data", {}),
            **fields,
        )
    )


async def _apply(
    ctx: RequestContext, order: Order, change: rules.Change, kind: rules.EventKind
) -> OrderOut:
    before = order.status_code
    order.status_code = change.status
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
    await _record(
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
    return await present(ctx, order, live)


async def _touch_stages(
    ctx: RequestContext,
    order_id: UUID,
    change: rules.Change,
    calendar: SlaCalendar,
    paused_for: timedelta,
) -> None:
    held = {
        s.stage: s
        for s in await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order_id))
    }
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
        row.finished_by_id = ctx.user_id
    for stage in change.reopen_stages:
        row = held[stage]
        row.status = rules.StageStatus.UNPLACED
        row.started_at = None
        row.finished_at = None
        row.finished_by_id = None
    if change.start_stage is not None:
        row = held[change.start_stage]
        if row.status is not rules.StageStatus.FINISHED:
            row.status = rules.StageStatus.IN_PROGRESS
            row.started_at = row.started_at or ctx.now


def _seen(
    body: OrderMove | OrderCancel | OrderReopen, to: str | None, reason: str | None
) -> rules.Seen:
    return rules.Seen(body.expected_status, body.lock_version, to, reason, body.note)


async def move_order(ctx: RequestContext, order_id: UUID, body: OrderMove) -> OrderOut:
    ctx.require("orders.move")
    await ctx.set_command("orders.move", body.reason)
    order = await lock_order(ctx, order_id)
    change = rules.move(
        state_of(order), await load_statuses(ctx), _seen(body, body.to, body.reason), ctx.now
    )
    if isinstance(change, Refusal):
        raise refused(change)
    unrated = await missing_ratings(
        ctx, order.id, change.finish_stages, change.status == rules.SENT
    )
    if unrated is not None:
        raise refused(unrated)
    return await _apply(ctx, order, change, rules.EventKind.MOVED)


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
    return await _apply(ctx, order, change, rules.EventKind.CANCELLED)


async def reopen_order(ctx: RequestContext, order_id: UUID, body: OrderReopen) -> OrderOut:
    ctx.require("orders.reopen")
    await ctx.set_command("orders.reopen", body.reason)
    order = await lock_order(ctx, order_id)
    change = rules.reopen(
        state_of(order), await load_statuses(ctx), _seen(body, body.to, body.reason)
    )
    if isinstance(change, Refusal):
        raise refused(change)
    order.reopened_at = ctx.now
    order.reopened_by_id = ctx.user_id
    order.reopen_reason = body.reason
    order.reopen_note = body.note
    order.delivered_at = None
    try:
        return await _apply(ctx, order, change, rules.EventKind.REOPENED)
    except DBAPIError as error:
        if getattr(getattr(error.orig, "diag", None), "constraint_name", None) == INVOICED:
            raise Conflict(
                "orders.invoiced",
                "This order is on an issued invoice; credit the invoice before reopening it.",
            ) from error
        raise


async def rate_order(ctx: RequestContext, order_id: UUID, body: RatingCreate) -> RatingOut:
    ctx.require("quality.rate")
    await ctx.set_command("quality.rate")
    order = await lock_order(ctx, order_id)
    stage = rules.Stage(body.stage.value)
    held = {
        s.stage: s
        for s in await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order.id))
    }
    work, checker = held[stage], held[rules.CHECKER_OF[stage]]
    current = await ctx.db.scalar(
        select(OrderRating).where(OrderRating.order_id == order.id, OrderRating.stage == stage)
    )
    scores = rules.Scores(body.accuracy, body.completeness, body.format)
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
        "overall": rules.overall(scores),
        "defect": rules.is_defect(scores, threshold),
        "note": body.note,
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
    await _record(
        ctx,
        order.id,
        rules.EventKind.RATED,
        note=body.note,
        data={
            "stage": stage.value,
            "overall": f"{figures['overall']:.2f}",
            "defect": figures["defect"],
            "revision": current.revision,
        },
    )
    return await present_rating(ctx, current)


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
