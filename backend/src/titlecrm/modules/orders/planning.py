from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import zone
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.core.refusal import Refusal
from titlecrm.modules.assignment import (
    OrderFacts,
    Placed,
    StageFacts,
    Unplaced,
    load_world,
    place_order,
    trace_json,
)
from titlecrm.modules.clients import Quote, quote
from titlecrm.modules.company import staff_zone
from titlecrm.modules.counties import FAILING, Coverage, coverage_of
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import load_statuses, visible_orders
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.orders.placement import CLOSED, Rest, load_counts, rest_of
from titlecrm.modules.orders.schemas import (
    AssignAllLeft,
    AssignAllPick,
    AssignAllPreview,
    OrderCreate,
    OrderPreview,
    PreviewAssignee,
    PreviewCounty,
    PreviewFee,
    PreviewLink,
)
from titlecrm.modules.sla import Promised, SlaCalendar, load_calendar, promised_hours


@dataclass(frozen=True, slots=True)
class OrderPlan:
    received_at: datetime
    found: Quote
    promise: Promised
    plan: rules.NewOrderPlan
    calendar: SlaCalendar
    due_at: datetime
    checkpoints: dict[str, datetime]
    breakdown: dict[str, object]
    county: Coverage | None
    placed: list[Placed]
    unplaced: list[Unplaced]
    names: dict[UUID, str]


def breakdown(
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


async def plan_order(ctx: RequestContext, body: OrderCreate, *, wait: bool = False) -> OrderPlan:
    received_at = body.received_at or ctx.now
    late = rules.check_received(received_at, ctx.now, "orders.backdate" in ctx.capabilities)
    if late is not None:
        raise refused(late)
    received_at = received_at.astimezone(UTC)
    county = await coverage_of(ctx, body.county_id) if body.county_id is not None else None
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
    checkpoints = dict(
        calendar.checkpoints(received_at, plan.turnaround_hours, body.product_id, body.tier.value)
    )
    placed: list[Placed] = []
    unplaced: list[Unplaced] = []
    names: dict[UUID, str] = {}
    if not wait:
        world = await load_world(ctx)
        facts = OrderFacts(
            client_id=body.client_id,
            product_id=body.product_id,
            stages=tuple(
                StageFacts(stage.value, False, None, None, None, ()) for stage in rules.Stage
            ),
        )
        placed, unplaced = place_order(
            world, facts, await load_counts(ctx, {world.plan_day}), world.plan_day
        )
        names = {p.account_id: p.name for p in world.people}
    return OrderPlan(
        received_at=received_at,
        found=found,
        promise=promise,
        plan=plan,
        calendar=calendar,
        due_at=calendar.due_at(received_at, plan.turnaround_hours),
        checkpoints=checkpoints,
        breakdown=breakdown(plan, found, promise, body.tier, calendar),
        county=county,
        placed=placed,
        unplaced=unplaced,
        names=names,
    )


def preview_of(
    ctx: RequestContext, body: OrderCreate, planned: OrderPlan, home_zone: str
) -> OrderPreview:
    placed = {one.stage: one for one in planned.placed}
    left = {one.stage: one for one in planned.unplaced}
    inside = "assign.view" in ctx.capabilities
    rows = [
        _assignee(stage, placed.get(stage.value), left.get(stage.value), inside)
        for stage in rules.Stage
    ]
    county = planned.county
    links = (
        [
            PreviewLink(
                kind=link.kind,
                url=link.url,
                health=link.last_status.value,
                last_checked_at=link.last_checked_at,
            )
            for link in county.links
        ]
        if county
        else []
    )
    failing = sum(1 for link in county.links if link.last_status in FAILING) if county else 0
    return OrderPreview(
        received_at=planned.received_at,
        tier=body.tier,
        promise_hours=planned.promise.hours,
        turnaround_hours=planned.plan.turnaround_hours,
        due_at=planned.due_at,
        due_client=planned.due_at.astimezone(planned.calendar.zone),
        client_zone=planned.calendar.zone.key,
        due_staff=planned.due_at.astimezone(zone(home_zone)),
        staff_zone=home_zone,
        pricing=PreviewFee(fee=planned.plan.fee, breakdown=planned.breakdown)
        if "pricing" in ctx.capabilities
        else None,
        checkpoints=planned.checkpoints,
        assignees=rows,
        first_assignee=rows[0],
        county=PreviewCounty(
            county_id=county.id,
            state=county.state,
            name=county.name,
            exists=True,
            links=links,
            failing=failing,
            healthy=bool(links) and failing == 0,
        )
        if county
        else None,
    )


def _assignee(
    stage: rules.Stage, one: Placed | None, stop: Unplaced | None, inside: bool
) -> PreviewAssignee:
    if one is not None:
        return PreviewAssignee(
            stage=stage,
            placed=True,
            account_id=one.person.account_id,
            name=one.person.name,
            day=one.day,
            reason=one.reason,
            cause=None,
            detail=None,
            trace=trace_json(one.trace) if inside else [],
        )
    return PreviewAssignee(
        stage=stage,
        placed=False,
        account_id=None,
        name=None,
        day=None,
        reason=None,
        cause=stop.cause.value if stop else None,
        detail=stop.detail if stop and inside else None,
        trace=trace_json(stop.trace) if stop and inside else [],
    )


async def preview_order(ctx: RequestContext, body: OrderCreate) -> OrderPreview:
    ctx.require("orders.create")
    return preview_of(ctx, body, await plan_order(ctx, body), await staff_zone(ctx))


def open_for_placing(order: Order | None) -> Order:
    if order is None:
        raise NotFound("orders.not_found", "There is no such order.")
    if order.status_code in CLOSED:
        raise Conflict("orders.locked", "A closed order cannot be placed.")
    return order


def rest_out(rest: Rest) -> AssignAllPreview:
    return AssignAllPreview(
        day=rest.day,
        picks=[
            AssignAllPick(
                stage=rules.Stage(one.placed.stage),
                staff_member_id=one.placed.person.member_id,
                account_id=one.placed.person.account_id,
                name=one.placed.person.name,
                day=one.placed.day,
                load=one.load,
                target=one.placed.person.target,
                over_target=one.over,
                reason=one.placed.reason,
                trace=trace_json(one.placed.trace),
            )
            for one in rest.picks
        ],
        left=[
            AssignAllLeft(
                stage=rules.Stage(one.stage),
                cause=one.cause.value,
                detail=one.detail,
                trace=trace_json(one.trace),
            )
            for one in rest.left
        ],
        over_target=any(one.over for one in rest.picks),
    )


async def preview_assign_all(ctx: RequestContext, order_id: UUID) -> AssignAllPreview:
    ctx.require("assign.manage")
    order = open_for_placing(
        await ctx.db.scalar((await visible_orders(ctx)).where(Order.id == order_id))
    )
    stages = await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order.id))
    return rest_out(await rest_of(ctx, order, stages))
