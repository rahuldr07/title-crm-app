from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from datetime import date
from uuid import UUID

from sqlalchemy import ColumnElement, and_, case, func, or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import defer
from titlecrm.modules.assignment import (
    GONE,
    Builtin,
    Loads,
    Pick,
    Placed,
    Soft,
    Unplaced,
    World,
    bump,
    by_hand,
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
from titlecrm.modules.orders.loading import load_statuses, record_event, stop_marks
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.staff import account_of_member

THREAD_JOB = "chat.sync_order_thread"
CLOSED = (rules.SENT, rules.CANCELED)
URGENT = {GONE, Soft.UNAVAILABLE.value, Builtin.DEPARTMENT.value, Builtin.SELF_REVIEW.value}
GIVE_OUT_LIMIT = 200
TIER_RANK = {rules.Tier.RUSH: 0, rules.Tier.PRIORITY: 1, rules.Tier.STANDARD: 2}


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
    ordered = sorted(stages, key=lambda s: rules.STAGE_ORDER.index(s.stage))
    return Facts(
        client_id=order.client_id,
        product_id=order.product_id,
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


def carry(row: OrderStage, world: World, loads: Loads) -> bool:
    who, was = row.assignee_id, row.planned_on
    if who is None or was is None or was >= world.plan_day:
        return False
    bump(loads, who, was, -1)
    bump(loads, who, world.plan_day)
    row.planned_on = world.plan_day
    return True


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


async def holders_moved(ctx: RequestContext, orders: Iterable[UUID]) -> None:
    for order in sorted(set(orders), key=str):
        key = f"{THREAD_JOB}:{ctx.tenant_id}:{order}"
        await defer(ctx, THREAD_JOB, order_id=order, queueing_lock=key)


async def auto_place(ctx: RequestContext, order: Order, world: World | None = None) -> None:
    held = await stages_of(ctx, order.id)
    facts = facts_of(order, held.values())
    if order.give_out_pending or all(s.finished or s.assignee is not None for s in facts.stages):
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
    if placed:
        await holders_moved(ctx, [order.id])


CARRIED = "carried"
REPLACED = "replaced"
CLEARED = "cleared"
KEPT = "kept"
PLACED = "placed"


@dataclass(frozen=True, slots=True)
class Step:
    order_id: UUID
    stage: str
    kind: str
    before: UUID | None
    pick: Pick | Placed | None
    day: date | None
    codes: tuple[str, ...] = ()


@dataclass(frozen=True, slots=True)
class OpenWork:
    orders: dict[UUID, Order]
    rows: dict[UUID, dict[rules.Stage, OrderStage]]
    visits: list[tuple[UUID, str]]

    @property
    def days(self) -> set[date]:
        return {
            day
            for order_id, stage in self.visits
            if (day := self.rows[order_id][rules.Stage(stage)].planned_on) is not None
        }

    def facts(self) -> dict[UUID, Facts]:
        return {i: facts_of(order, self.rows[i].values()) for i, order in self.orders.items()}


async def open_work(
    ctx: RequestContext,
    account: UUID | None,
    span: tuple[date | None, date | None],
    *,
    lock: bool,
) -> OpenWork:
    first, last = span
    placed = (
        select(OrderStage.order_id, OrderStage.stage)
        .join(Order, Order.id == OrderStage.order_id)
        .where(
            OrderStage.assignee_id.is_not(None),
            OrderStage.status != rules.StageStatus.FINISHED,
            Order.status_code.not_in(CLOSED),
        )
    )
    if account is not None:
        placed = placed.where(OrderStage.assignee_id == account)
    if first is not None:
        placed = placed.where(OrderStage.planned_on >= first)
    if last is not None:
        placed = placed.where(OrderStage.planned_on <= last)
    chosen = set((await ctx.db.execute(placed)).tuples().all())
    waiting = select(OrderStage.order_id).where(
        OrderStage.assignee_id.is_(None), OrderStage.status != rules.StageStatus.FINISHED
    )
    orders = list(
        await ctx.db.scalars(
            select(Order)
            .where(
                Order.status_code.not_in(CLOSED),
                or_(Order.id.in_({i for i, _ in chosen}), Order.id.in_(waiting)),
            )
            .order_by(Order.received_at, Order.id)
        )
    )
    query = select(OrderStage).where(OrderStage.order_id.in_([o.id for o in orders]))
    rows: dict[UUID, dict[rules.Stage, OrderStage]] = defaultdict(dict)
    for row in await ctx.db.scalars(query.with_for_update() if lock else query):
        rows[row.order_id][row.stage] = row
    visits = [
        (order.id, stage.value)
        for order in orders
        for stage in rules.STAGE_ORDER
        if (order.id, stage) in chosen
    ]
    return OpenWork({o.id: o for o in orders}, dict(rows), visits)


def _put(facts: Facts, new: StageFact) -> Facts:
    return replace(facts, stages=tuple(new if s.stage == new.stage else s for s in facts.stages))


def plan_replace(world: World, work: OpenWork, loads: Loads, *, strict: bool) -> list[Step]:
    day = world.plan_day
    facts = work.facts()
    steps: list[Step] = []
    for order_id, stage in work.visits:
        known = facts[order_id]
        held = known.of(stage)
        old, was = held.assignee, held.planned_on
        if old is None or was is None:
            continue
        stale = find_stale(world, known, stage, loads, strict=strict)
        if not stale:
            if was < day:
                bump(loads, old, was, -1)
                bump(loads, old, day)
                facts[order_id] = _put(known, replace(held, planned_on=day))
                steps.append(Step(order_id, stage, CARRIED, old, None, day))
            continue
        bump(loads, old, was, -1)
        found = diagnose(world, without(known, {stage}), stage, loads, day)
        codes = tuple(v.code for v in stale)
        if isinstance(found, Pick):
            bump(loads, found.person.account_id, day)
            facts[order_id] = _put(
                known,
                replace(held, assignee=found.person.account_id, planned_on=day, overridden=()),
            )
            steps.append(Step(order_id, stage, REPLACED, old, found, day, codes))
        elif any(code in URGENT for code in codes):
            facts[order_id] = _put(
                known, replace(held, assignee=None, planned_on=None, overridden=())
            )
            steps.append(Step(order_id, stage, CLEARED, old, None, None, codes))
        else:
            bump(loads, old, was)
            steps.append(Step(order_id, stage, KEPT, old, None, was, codes))
    for order_id, known in facts.items():
        if work.orders[order_id].give_out_pending:
            continue
        placed, _ = place_order(world, known, loads, day)
        steps.extend(Step(order_id, one.stage, PLACED, None, one, one.day) for one in placed)
    return steps


async def replace_stale(
    ctx: RequestContext,
    *,
    member: UUID | None = None,
    first: date | None = None,
    last: date | None = None,
    rules_changed: bool = False,
) -> Replaced:
    await ensure_settings(ctx)
    account = await account_of_member(ctx, member) if member is not None else None
    if member is not None and account is None:
        return Replaced()
    work = await open_work(ctx, account, (first, last), lock=True)
    world = await load_world(ctx, work.days)
    loads = await load_counts(ctx, {world.plan_day, *work.days})
    steps = plan_replace(world, work, loads, strict=rules_changed and world.rerun)
    tally: defaultdict[str, int] = defaultdict(int)
    for step in steps:
        tally[step.kind] += 1
        row = work.rows[step.order_id][rules.Stage(step.stage)]
        order = work.orders[step.order_id]
        if step.kind == CARRIED:
            row.planned_on = step.day
        elif step.pick is not None and step.day is not None:
            who = step.pick.person
            source = "replaced" if step.kind == REPLACED else "auto"
            if row.assignee_id != who.account_id:
                await stop_marks(ctx, [row], rules.StopReason.REASSIGNED)
            write(
                ctx,
                row,
                Placement(
                    who.account_id, step.day, source, trace_json(step.pick.trace), step.pick.reason
                ),
            )
        elif step.kind == CLEARED:
            await stop_marks(ctx, [row], rules.StopReason.UNASSIGNED)
            clear(row)
        if step.kind in (REPLACED, CLEARED) and step.before is not None:
            after = step.pick.person.account_id if step.pick is not None else None
            await _announce(ctx, order, step.stage, (step.before, after), list(step.codes))
    await ctx.db.flush()
    await holders_moved(ctx, [s.order_id for s in steps if s.kind in (REPLACED, CLEARED, PLACED)])
    return Replaced(tally[PLACED], tally[REPLACED], tally[CLEARED], tally[KEPT], tally[CARRIED])


async def _announce(
    ctx: RequestContext, order: Order, stage: str, moved: tuple[UUID, UUID | None], codes: list[str]
) -> None:
    old, new = moved
    await record_event(
        ctx,
        order.id,
        rules.Logged.PLACED,
        data={
            "stage": stage,
            "from": str(old),
            "to": str(new) if new else None,
            "source": "replaced",
            "because": codes,
        },
    )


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


@dataclass(frozen=True, slots=True)
class RestPick:
    placed: Placed
    load: int
    over: bool


@dataclass(frozen=True, slots=True)
class Rest:
    day: date
    picks: list[RestPick]
    left: list[Unplaced]


def plan_rest(world: World, facts: Facts, loads: Loads, day: date) -> Rest:
    start = dict(loads)
    placed, left = place_order(by_hand(world), facts, loads, day)
    extra: defaultdict[UUID, int] = defaultdict(int)
    picks: list[RestPick] = []
    for one in placed:
        who = one.person
        load = start.get((who.account_id, day), 0) + extra[who.account_id]
        extra[who.account_id] += 1
        picks.append(RestPick(one, load, world.enforce.target and load >= who.target))
    return Rest(day, picks, left)


async def rest_of(ctx: RequestContext, order: Order, stages: Iterable[OrderStage]) -> Rest:
    world = await load_world(ctx)
    loads = await load_counts(ctx, {world.plan_day})
    return plan_rest(world, facts_of(order, stages), loads, world.plan_day)


async def is_waiting(ctx: RequestContext) -> ColumnElement[bool]:
    waits = [s.code for s in await load_statuses(ctx) if s.kind == rules.EXCEPTION]
    return and_(Order.give_out_pending, Order.status_code.not_in([*CLOSED, *waits]))


async def waiting_orders(
    ctx: RequestContext, ids: Sequence[UUID] | None, *, lock: bool
) -> list[Order]:
    query = (
        select(Order)
        .where(await is_waiting(ctx))
        .order_by(case(TIER_RANK, value=Order.tier), Order.due_at, Order.received_at, Order.id)
        .limit(GIVE_OUT_LIMIT)
    )
    if ids is not None:
        query = query.where(Order.id.in_(ids))
    return list(await ctx.db.scalars(query.with_for_update() if lock else query))
