from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.modules.assignment import (
    GONE,
    Builtin,
    Pick,
    Soft,
    World,
    bump,
    diagnose,
    ensure_settings,
    find_stale,
    load_world,
    place_order,
    trace_json,
    without,
)
from titlecrm.modules.assignment import (
    OrderFacts as Facts,
)
from titlecrm.modules.assignment import (
    StageFacts as StageFact,
)
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import record_event
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.staff import account_of_member

type Loads = dict[tuple[UUID, date], int]
CLOSED = (rules.SENT, rules.CANCELED)
STAGE_ORDER = list(rules.Stage)
URGENT = {GONE, Soft.UNAVAILABLE.value, Builtin.DEPARTMENT.value, Builtin.SELF_REVIEW.value}


@dataclass(frozen=True, slots=True)
class Replaced:
    placed: int = 0
    replaced: int = 0
    cleared: int = 0
    kept: int = 0
    carried: int = 0


async def load_counts(ctx: RequestContext, days: Iterable[date]) -> Loads:
    wanted = set(days)
    if not wanted:
        return {}
    rows = await ctx.db.execute(
        select(OrderStage.assignee_id, OrderStage.planned_on, func.count())
        .join(Order, Order.id == OrderStage.order_id)
        .where(
            OrderStage.assignee_id.is_not(None),
            OrderStage.planned_on.in_(wanted),
            Order.status_code != rules.CANCELED,
        )
        .group_by(OrderStage.assignee_id, OrderStage.planned_on)
    )
    return {(who, day): count for who, day, count in rows.tuples() if who and day}


def facts_of(order: Order, stages: Iterable[OrderStage]) -> Facts:
    ordered = sorted(stages, key=lambda s: STAGE_ORDER.index(s.stage))
    return Facts(
        client_id=order.client_id,
        product_id=order.product_id,
        state=order.property_state,
        county_id=order.county_id,
        stages=tuple(
            StageFact(
                s.stage.value,
                s.status is rules.StageStatus.FINISHED,
                s.assignee_id,
                s.finished_by_id,
                s.planned_on,
                tuple(s.overridden),
            )
            for s in ordered
        ),
    )


async def stages_of(ctx: RequestContext, order_id: UUID) -> dict[rules.Stage, OrderStage]:
    rows = await ctx.db.scalars(
        select(OrderStage).where(OrderStage.order_id == order_id).with_for_update()
    )
    return {row.stage: row for row in rows}


@dataclass(frozen=True, slots=True)
class Placement:
    account_id: UUID
    day: date
    source: str
    trace: list[dict[str, object]]
    reason: str | None
    overridden: tuple[str, ...] = ()
    override_reason: str | None = None


def write(ctx: RequestContext, row: OrderStage, made: Placement) -> None:
    row.assignee_id = made.account_id
    row.planned_on = made.day
    row.placed_by_id = ctx.user_id
    row.placed_at = ctx.now
    row.placement_source = made.source
    row.placement_reason = made.reason
    row.override_reason = made.override_reason
    row.overridden = sorted(set(made.overridden))
    row.placement_trace = made.trace
    if row.status is rules.StageStatus.UNPLACED:
        row.status = rules.StageStatus.ASSIGNED


def clear(row: OrderStage) -> None:
    row.assignee_id = None
    row.planned_on = None
    row.placed_by_id = None
    row.placed_at = None
    row.placement_source = None
    row.placement_reason = None
    row.override_reason = None
    row.overridden = []
    row.placement_trace = []
    if row.status is rules.StageStatus.ASSIGNED:
        row.status = rules.StageStatus.UNPLACED


async def auto_place(ctx: RequestContext, order: Order, world: World | None = None) -> None:
    held = await stages_of(ctx, order.id)
    facts = facts_of(order, held.values())
    if all(s.finished or s.assignee is not None for s in facts.stages):
        return
    await ensure_settings(ctx)
    world = world or await load_world(ctx)
    day = world.plan_day
    loads = await load_counts(ctx, {day})
    placed, _ = place_order(world, facts, loads, day)
    for one in placed:
        write(
            ctx,
            held[rules.Stage(one.stage)],
            Placement(one.person.account_id, one.day, "auto", trace_json(one.trace), one.reason),
        )
    await ctx.db.flush()


async def _open_placed(
    ctx: RequestContext, member: UUID | None, first: date | None, last: date | None
) -> list[tuple[Order, OrderStage]]:
    query = (
        select(Order, OrderStage)
        .join(OrderStage, OrderStage.order_id == Order.id)
        .where(
            OrderStage.assignee_id.is_not(None),
            OrderStage.status != rules.StageStatus.FINISHED,
            Order.status_code.not_in(CLOSED),
        )
        .order_by(Order.received_at, Order.id)
    )
    if first is not None:
        query = query.where(OrderStage.planned_on >= first)
    if last is not None:
        query = query.where(OrderStage.planned_on <= last)
    rows = [(o, s) for o, s in (await ctx.db.execute(query)).tuples()]
    return sorted(rows, key=lambda r: (r[0].received_at, r[0].id, STAGE_ORDER.index(r[1].stage)))


async def _account_of(ctx: RequestContext, member: UUID | None) -> UUID | None:
    return await account_of_member(ctx, member) if member is not None else None


async def replace_stale(
    ctx: RequestContext,
    *,
    member: UUID | None = None,
    first: date | None = None,
    last: date | None = None,
    rules_changed: bool = False,
) -> Replaced:
    await ensure_settings(ctx)
    account = await _account_of(ctx, member)
    if member is not None and account is None:
        return Replaced()
    pairs = await _open_placed(ctx, member, first, last)
    if account is not None:
        pairs = [(o, s) for o, s in pairs if s.assignee_id == account]
    world = await load_world(ctx, {s.planned_on for _, s in pairs if s.planned_on})
    days = {world.plan_day, *(s.planned_on for _, s in pairs if s.planned_on)}
    loads = await load_counts(ctx, days)
    strict = rules_changed and world.rerun
    tally: defaultdict[str, int] = defaultdict(int)
    by_order: dict[UUID, tuple[Order, dict[rules.Stage, OrderStage]]] = {}
    for order, row in pairs:
        if order.id not in by_order:
            by_order[order.id] = (order, await stages_of(ctx, order.id))
        held = by_order[order.id][1]
        facts = facts_of(order, held.values())
        stage = row.stage.value
        stale = find_stale(world, facts, stage, loads, strict=strict)
        old, was = row.assignee_id, row.planned_on
        if old is None or was is None:
            continue
        if not stale:
            target = max(was, world.plan_day)
            if target != was:
                bump(loads, old, was, -1)
                bump(loads, old, target)
                row.planned_on = target
                tally["carried"] += 1
            continue
        bump(loads, old, was, -1)
        found = diagnose(world, without(facts, {stage}), stage, loads, world.plan_day)
        codes = [v.code for v in stale]
        if isinstance(found, Pick):
            who = found.person
            bump(loads, who.account_id, world.plan_day)
            write(
                ctx,
                row,
                Placement(
                    who.account_id,
                    world.plan_day,
                    "replaced",
                    trace_json(found.trace),
                    found.reason,
                ),
            )
            tally["replaced"] += 1
            await _announce(ctx, order, stage, (old, who.account_id), codes)
        elif any(code in URGENT or code == GONE for code in codes):
            clear(row)
            tally["cleared"] += 1
            await _announce(ctx, order, stage, (old, None), codes)
        else:
            bump(loads, old, was)
            tally["kept"] += 1
    await ctx.db.flush()
    again = await retry_unplaced(ctx, world, loads)
    return Replaced(again, tally["replaced"], tally["cleared"], tally["kept"], tally["carried"])


async def _announce(
    ctx: RequestContext, order: Order, stage: str, moved: tuple[UUID, UUID | None], codes: list[str]
) -> None:
    old, new = moved
    await record_event(
        ctx,
        order.id,
        rules.EventKind.PLACED,
        data={
            "stage": stage,
            "from": str(old),
            "to": str(new) if new else None,
            "source": "replaced",
            "because": codes,
        },
    )


async def retry_unplaced(ctx: RequestContext, world: World, loads: Loads) -> int:
    day = world.plan_day
    open_orders = list(
        await ctx.db.scalars(
            select(Order)
            .where(
                Order.status_code.not_in(CLOSED),
                Order.id.in_(
                    select(OrderStage.order_id).where(
                        OrderStage.assignee_id.is_(None),
                        OrderStage.status != rules.StageStatus.FINISHED,
                    )
                ),
            )
            .order_by(Order.received_at, Order.id)
        )
    )
    count = 0
    for order in open_orders:
        held = await stages_of(ctx, order.id)
        placed, _ = place_order(world, facts_of(order, held.values()), loads, day)
        for one in placed:
            write(
                ctx,
                held[rules.Stage(one.stage)],
                Placement(
                    one.person.account_id, one.day, "auto", trace_json(one.trace), one.reason
                ),
            )
            count += 1
    await ctx.db.flush()
    return count


async def has_unplaced(ctx: RequestContext, order_id: UUID) -> bool:
    found = await ctx.db.scalar(
        select(OrderStage.id)
        .where(
            OrderStage.order_id == order_id,
            OrderStage.assignee_id.is_(None),
            OrderStage.status != rules.StageStatus.FINISHED,
        )
        .limit(1)
    )
    return found is not None


def own_load(loads: Loads, row: OrderStage, day: date) -> Loads:
    if row.assignee_id is not None and row.planned_on == day:
        loads = dict(loads)
        bump(loads, row.assignee_id, day, -1)
    return loads
