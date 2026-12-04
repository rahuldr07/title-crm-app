from collections import Counter, defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    Select,
    and_,
    exists,
    false,
    func,
    literal,
    literal_column,
    or_,
    select,
    tuple_,
)
from sqlalchemy.dialects.postgresql import aggregate_order_by

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
from titlecrm.core.orm import paged
from titlecrm.modules.assignment import (
    ADVICE,
    Cause,
    Pick,
    RuleDraft,
    away_on,
    diagnose,
    draft_world,
    level_names,
    load_world,
    trace_json,
)
from titlecrm.modules.clients import client_labels, product_labels
from titlecrm.modules.company import staff_zone
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.listing import search_clause
from titlecrm.modules.orders.loading import (
    _holders,
    _worked,
    followed_orders,
    load_statuses,
    person_scope,
    present_detail,
    present_many,
    visible_orders,
)
from titlecrm.modules.orders.models import (
    Order,
    OrderCost,
    OrderEvent,
    OrderParty,
    OrderRating,
    OrderStage,
    OrderWait,
)
from titlecrm.modules.orders.placement import (
    CARRIED,
    CLEARED,
    CLOSED,
    KEPT,
    PLACED,
    TIER_RANK,
    facts_of,
    load_counts,
    open_work,
    plan_replace,
    waiting_orders,
)
from titlecrm.modules.orders.ratings import (
    FIGURES,
    figures_of,
    present_ratings,
    quality_row,
    ranged,
    scores_of,
    settings_out,
    window,
)
from titlecrm.modules.orders.rules import CANCELED, SENT
from titlecrm.modules.orders.schemas import (
    CapacityOut,
    CapacityRow,
    ClientQuality,
    DayFilter,
    DepartmentQuality,
    EntryPage,
    ExceptionGroup,
    ExceptionsOut,
    ExceptionStage,
    GivenFilter,
    GivenOut,
    GivenPerson,
    GivenRow,
    MyWorkOut,
    OrderDetail,
    OrderFilter,
    OrderOut,
    PersonQuality,
    PersonRange,
    QualityRange,
    QualitySettingsOut,
    RatingEntry,
    RatingOut,
    RuleEffect,
    RulePreview,
    WaitingOrder,
    WaitingOut,
    WorkFilter,
    WorkItem,
)
from titlecrm.modules.orders.viewer import viewer_of
from titlecrm.modules.permissions import covers
from titlecrm.modules.staff import (
    account_of_member,
    member_of_account,
    names_of_accounts,
    placement_roster,
)


async def orders(ctx: RequestContext, wanted: OrderFilter) -> list[OrderOut]:
    ctx.require("orders.view")
    query = await visible_orders(ctx)
    if wanted.status is not None:
        query = query.where(Order.status_code == wanted.status)
    if wanted.client_id is not None:
        query = query.where(Order.client_id == wanted.client_id)
    if wanted.waiting is not None or wanted.mine is not None:
        query = query.where(*_narrowed(ctx, wanted, await load_statuses(ctx)))
    if wanted.q is not None:
        query = query.where(search_clause(wanted.q))
    if wanted.before_received_at is not None and wanted.before_id is not None:
        query = query.where(
            tuple_(Order.received_at, Order.id)
            < tuple_(literal(wanted.before_received_at), literal(wanted.before_id))
        )
    rows = list(
        await ctx.db.scalars(
            query.order_by(Order.received_at.desc(), Order.id.desc()).limit(wanted.limit)
        )
    )
    return await present_many(ctx, rows)


def _narrowed(
    ctx: RequestContext, wanted: OrderFilter, statuses: tuple[rules.Status, ...]
) -> list[ColumnElement[bool]]:
    found: list[ColumnElement[bool]] = []
    waits = [s.code for s in statuses if s.kind == rules.EXCEPTION]
    if wanted.waiting is not None:
        on_wait = Order.status_code.in_(waits)
        found.append(on_wait if wanted.waiting else ~on_wait)
    if wanted.mine is not None and ctx.user_id is None:
        found.append(false())
    elif wanted.mine == "finished":
        found.append(
            Order.id.in_(
                select(OrderStage.order_id).where(OrderStage.finished_by_id == ctx.user_id)
            )
        )
    elif wanted.mine is not None:
        current = func.coalesce(Order.resume_status_code, Order.status_code)
        mine = select(OrderStage.order_id).where(
            OrderStage.order_id == Order.id,
            OrderStage.assignee_id == ctx.user_id,
            OrderStage.status != rules.StageStatus.FINISHED,
        )
        held: list[ColumnElement[bool]] = []
        for status in rules.main_chain(statuses):
            stage = rules.stage_owning(statuses, status.code)
            if stage is None:
                continue
            at = rules.STAGE_ORDER.index(stage)
            now = wanted.mine == "now"
            stages = rules.STAGE_ORDER[at : at + 1] if now else rules.STAGE_ORDER[at + 1 :]
            held.append(
                and_(current == status.code, exists(mine.where(OrderStage.stage.in_(stages))))
            )
        found.extend((Order.status_code.not_in([SENT, CANCELED]), or_(false(), *held)))
    return found


async def order(ctx: RequestContext, order_id: UUID) -> OrderDetail:
    ctx.require("orders.view")
    found = await ctx.db.scalar((await visible_orders(ctx)).where(Order.id == order_id))
    if found is None:
        raise NotFound("orders.not_found", "There is no such order.")
    return await present_detail(ctx, found, viewer=await viewer_of(ctx, found))


@dataclass(frozen=True, slots=True)
class DeliveredOrder:
    id: UUID
    number: str
    client_id: UUID
    product_id: UUID
    client_file_number: str | None
    property_street: str
    property_city: str
    property_state: str
    delivered_at: datetime
    fee: Decimal
    charges: Decimal = Decimal(0)


def _delivered(
    client_id: UUID | None,
    order_ids: Collection[UUID] | None,
    excluding: Select[tuple[UUID | None]] | None,
) -> Select[tuple[Order]]:
    query = select(Order).where(Order.status_code == SENT, Order.delivered_at.is_not(None))
    if client_id is not None:
        query = query.where(Order.client_id == client_id)
    if order_ids is not None:
        query = query.where(Order.id.in_(order_ids))
    if excluding is not None:
        query = query.where(~exists(excluding.where(excluding.selected_columns[0] == Order.id)))
    return query


async def delivered_orders(
    ctx: RequestContext,
    *,
    client_id: UUID | None = None,
    excluding: Select[tuple[UUID | None]] | None = None,
    after: tuple[datetime, UUID] | None = None,
    limit: int | None = None,
) -> list[DeliveredOrder]:
    query = _delivered(client_id, None, excluding)
    if after is not None:
        query = query.where(tuple_(Order.delivered_at, Order.id) > tuple_(*map(literal, after)))
    rows = list(await ctx.db.scalars(query.order_by(Order.delivered_at, Order.id).limit(limit)))
    charged = await _charged(ctx, [row.id for row in rows])
    return [
        DeliveredOrder(
            row.id,
            row.number,
            row.client_id,
            row.product_id,
            row.client_file_number,
            row.property_street,
            row.property_city,
            row.property_state,
            row.delivered_at,
            row.fee,
            charged.get(row.id, Decimal(0)),
        )
        for row in rows
        if row.delivered_at is not None
    ]


async def _charged(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, Decimal]:
    rows = await ctx.db.execute(
        select(OrderCost.order_id, func.sum(OrderCost.amount))
        .where(OrderCost.order_id.in_(ids), OrderCost.billable, OrderCost.removed_at.is_(None))
        .group_by(OrderCost.order_id)
    )
    return dict(rows.tuples().all())


async def hold_delivered(ctx: RequestContext, order_ids: Collection[UUID]) -> set[UUID]:
    query = _delivered(None, order_ids, None).with_for_update(read=True, of=Order)
    return set(await ctx.db.scalars(query.with_only_columns(Order.id)))


async def delivered_order_count(
    ctx: RequestContext, *, excluding: Select[tuple[UUID | None]] | None = None
) -> int:
    query = _delivered(None, None, excluding)
    return await ctx.db.scalar(select(func.count()).select_from(query.subquery())) or 0


async def order_count(ctx: RequestContext, *, client_id: UUID | None = None) -> int:
    query = select(func.count()).select_from(Order).where(Order.status_code != CANCELED)
    if client_id is not None:
        query = query.where(Order.client_id == client_id)
    return await ctx.db.scalar(query) or 0


@dataclass(frozen=True, slots=True)
class OrderRef:
    id: UUID
    number: str


@dataclass(frozen=True, slots=True)
class OrderLikeness:
    client_id: UUID
    file_number: str | None
    street: str | None
    city: str | None
    state: str | None


async def open_order_like(ctx: RequestContext, wanted: OrderLikeness) -> OrderRef | None:
    file_number, street, city, state = (
        wanted.file_number,
        wanted.street,
        wanted.city,
        wanted.state,
    )
    same: list[ColumnElement[bool]] = []
    if file_number:
        same.append(func.lower(Order.client_file_number) == file_number.lower())
    if street and city and state:
        same.append(
            (func.lower(Order.property_street) == street.lower())
            & (func.lower(Order.property_city) == city.lower())
            & (Order.property_state == state)
        )
    if not same:
        return None
    row = (
        await ctx.db.execute(
            select(Order.id, Order.number)
            .where(
                Order.client_id == wanted.client_id,
                Order.status_code.not_in([SENT, CANCELED]),
                or_(*same),
            )
            .order_by(Order.received_at.desc(), Order.id.desc())
            .limit(1)
        )
    ).first()
    return None if row is None else OrderRef(row.id, row.number)


async def order_numbers(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(select(Order.id, Order.number).where(Order.id.in_(ids)))
    return {row.id: row.number for row in rows}


@dataclass(frozen=True, slots=True)
class OrderFacts:
    id: UUID
    number: str
    status_code: str
    lock_version: int
    created_at: datetime
    client_file_number: str | None
    product_id: UUID
    tier: rules.Tier
    property_street: str
    property_city: str
    property_state: str
    property_zip: str | None
    county_id: UUID | None
    parcel_number: str | None
    instructions: str | None
    buyers: tuple[str, ...]
    sellers: tuple[str, ...]


def _parties(role: str) -> ColumnElement[list[str] | None]:
    return (
        select(func.array_agg(aggregate_order_by(OrderParty.full_name, OrderParty.position)))
        .where(OrderParty.order_id == Order.id, OrderParty.role == role)
        .scalar_subquery()
    )


async def order_facts(ctx: RequestContext, order_ids: Collection[UUID]) -> dict[UUID, OrderFacts]:
    rows = await ctx.db.execute(
        (await visible_orders(ctx))
        .add_columns(_parties("buyer"), _parties("seller"))
        .where(Order.id.in_(order_ids))
    )
    return {
        order.id: OrderFacts(
            id=order.id,
            number=order.number,
            status_code=order.status_code,
            lock_version=order.lock_version,
            created_at=order.created_at,
            client_file_number=order.client_file_number,
            product_id=order.product_id,
            tier=order.tier,
            property_street=order.property_street,
            property_city=order.property_city,
            property_state=order.property_state,
            property_zip=order.property_zip,
            county_id=order.county_id,
            parcel_number=order.parcel_number,
            instructions=order.instructions,
            buyers=tuple(buyers or ()),
            sellers=tuple(sellers or ()),
        )
        for order, buyers, sellers in rows.tuples()
    }


async def visible_order_ids(ctx: RequestContext) -> Select[tuple[UUID]]:
    return (await visible_orders(ctx)).with_only_columns(Order.id)


@dataclass(frozen=True, slots=True)
class OrderCard:
    id: UUID
    number: str
    client: str
    address: str
    status: str
    holder: str | None
    due_at: datetime
    delivered_at: datetime | None
    works: bool


async def order_cards(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, OrderCard]:
    if not ids:
        return {}
    found = list(await ctx.db.scalars((await visible_orders(ctx)).where(Order.id.in_(list(ids)))))
    stages = await ctx.db.scalars(
        select(OrderStage).where(OrderStage.order_id.in_([o.id for o in found]))
    )
    holders = _holders(found, list(stages), await load_statuses(ctx))
    clients = await client_labels(ctx, {o.client_id for o in found})
    names = await names_of_accounts(ctx, set(holders.values()))
    mine = _worked(ctx).where(OrderStage.order_id.in_([o.id for o in found]))
    worked = set(await ctx.db.scalars(mine))
    viewer = "orders.view" in ctx.capabilities
    return {
        o.id: OrderCard(
            o.id,
            o.number,
            clients[o.client_id].name,
            f"{o.property_street}, {o.property_city}",
            o.status_code,
            names.get(holders[o.id]) if o.id in holders else None,
            o.due_at,
            o.delivered_at,
            viewer and covers(ctx, "orders.work", own=o.id in worked),
        )
        for o in found
    }


async def numbered_orders(ctx: RequestContext, numbers: Collection[str]) -> dict[UUID, bool]:
    if not numbers:
        return {}
    seen = await visible_order_ids(ctx)
    rows = await ctx.db.execute(
        select(Order.id, Order.id.in_(seen)).where(Order.number.in_(list(numbers)))
    )
    return dict(rows.tuples().all())


async def stage_holders(ctx: RequestContext, order_id: UUID) -> list[UUID]:
    rows = await ctx.db.scalars(
        select(OrderStage.assignee_id)
        .where(OrderStage.order_id == order_id, OrderStage.assignee_id.is_not(None))
        .distinct()
    )
    return [who for who in rows if who is not None]


@dataclass(frozen=True, slots=True)
class OrdersWaiting:
    count: int
    oldest_started_at: datetime | None


async def orders_waiting(ctx: RequestContext) -> OrdersWaiting:
    seen = (await visible_orders(ctx)).with_only_columns(Order.id)
    row = (
        await ctx.db.execute(
            select(func.count(), func.min(OrderWait.started_at)).where(
                OrderWait.ended_at.is_(None), OrderWait.order_id.in_(seen)
            )
        )
    ).one()
    return OrdersWaiting(row[0], row[1])


async def past_due_count(ctx: RequestContext) -> int:
    late = (await followed_orders(ctx)).where(
        Order.status_code.not_in([literal_column(f"'{SENT}'"), literal_column(f"'{CANCELED}'")]),
        Order.paused_at.is_(None),
        Order.due_at < ctx.now,
    )
    return await ctx.db.scalar(select(func.count()).select_from(late.subquery())) or 0


def _scope(ctx: RequestContext, wanted: PersonRange | None = None) -> UUID | None:
    return person_scope(ctx, wanted.person_id if wanted is not None else None)


async def order_ratings(ctx: RequestContext, order_id: UUID) -> list[RatingOut]:
    ctx.require("orders.view")
    if await ctx.db.scalar((await visible_orders(ctx)).where(Order.id == order_id)) is None:
        raise NotFound("orders.not_found", "There is no such order.")
    query = select(OrderRating).where(OrderRating.order_id == order_id)
    if "quality.view" not in ctx.capabilities:
        query = query.where(
            or_(OrderRating.rated_id == ctx.user_id, OrderRating.rater_id == ctx.user_id)
        )
    return await present_ratings(ctx, list(await ctx.db.scalars(query.order_by(OrderRating.stage))))


async def quality_settings(ctx: RequestContext) -> QualitySettingsOut:
    ctx.require("settings.workflow.view")
    return settings_out(await quality_row(ctx))


async def quality_by_person(ctx: RequestContext, wanted: PersonRange) -> list[PersonQuality]:
    ctx.require("quality.own")
    only = _scope(ctx, wanted)
    bounds = window(wanted, await staff_zone(ctx))
    query = ranged(select(OrderRating.rated_id, *FIGURES), wanted, bounds)
    if only is not None:
        query = query.where(OrderRating.rated_id == only)
    rows = await ctx.db.execute(query.group_by(OrderRating.rated_id).order_by(OrderRating.rated_id))
    return [PersonQuality(person_id=row[0], **figures_of(row, 1).model_dump()) for row in rows]


async def quality_by_department(
    ctx: RequestContext, wanted: QualityRange
) -> list[DepartmentQuality]:
    ctx.require("quality.view")
    bounds = window(wanted, await staff_zone(ctx))
    query = ranged(select(OrderRating.stage, *FIGURES), wanted, bounds)
    rows = await ctx.db.execute(query.group_by(OrderRating.stage).order_by(OrderRating.stage))
    return [
        DepartmentQuality(department=row[0].value, **figures_of(row, 1).model_dump())
        for row in rows
    ]


async def quality_by_client(ctx: RequestContext, wanted: QualityRange) -> list[ClientQuality]:
    ctx.require("quality.view")
    bounds = window(wanted, await staff_zone(ctx))
    query = ranged(
        select(Order.client_id, *FIGURES).join(Order, Order.id == OrderRating.order_id),
        wanted,
        bounds,
    )
    rows = await ctx.db.execute(query.group_by(Order.client_id).order_by(Order.client_id))
    return [ClientQuality(client_id=row[0], **figures_of(row, 1).model_dump()) for row in rows]


async def quality_entries(ctx: RequestContext, wanted: EntryPage) -> list[RatingEntry]:
    ctx.require("quality.own")
    only = _scope(ctx, wanted)
    bounds = window(wanted, await staff_zone(ctx))
    query = ranged(
        select(OrderRating, Order.number, Order.client_id).join(
            Order, Order.id == OrderRating.order_id
        ),
        wanted,
        bounds,
    )
    if only is not None:
        query = query.where(OrderRating.rated_id == only)
    rows = await ctx.db.execute(
        paged(query, OrderRating.rated_at, OrderRating.id, wanted.cursor, wanted.limit)
    )
    return [
        RatingEntry(
            id=row.id,
            order_id=row.order_id,
            order_number=number,
            client_id=client_id,
            stage=row.stage.value,
            rated_id=row.rated_id,
            rater_id=row.rater_id,
            accuracy=row.accuracy,
            completeness=row.completeness,
            format=row.format,
            score=row.score,
            overall=row.overall,
            defect=row.defect,
            lowest_criterion=rules.lowest(scores_of(row)),
            note=row.note,
            rated_at=row.rated_at,
        )
        for row, number, client_id in rows.tuples()
    ]


@dataclass(frozen=True, slots=True)
class AlertFacts:
    number: str
    left: str
    entered: str
    reason: str | None
    actor_id: UUID | None


async def alert_facts(ctx: RequestContext, order_id: UUID, at: datetime) -> AlertFacts | None:
    found = (
        await ctx.db.execute(
            select(Order.number, OrderEvent)
            .join(Order, Order.id == OrderEvent.order_id)
            .where(
                OrderEvent.order_id == order_id,
                OrderEvent.kind == rules.Logged.MOVED,
                OrderEvent.occurred_at == at,
            )
            .limit(1)
        )
    ).first()
    if found is None:
        return None
    number, event = found
    labels = {s.code: s.label for s in await load_statuses(ctx)}
    left, entered = event.from_status_code or "", event.to_status_code or ""
    return AlertFacts(
        number,
        labels.get(left, left),
        labels.get(entered, entered),
        event.reason,
        event.actor_id,
    )


@dataclass(frozen=True, slots=True)
class LateOrder:
    id: UUID
    number: str
    due_at: datetime
    people: frozenset[UUID]


async def late_orders(ctx: RequestContext, since: datetime) -> list[LateOrder]:
    rows = await ctx.db.scalars(
        select(Order)
        .where(
            Order.due_at < ctx.now,
            Order.due_at >= since,
            Order.paused_at.is_(None),
            Order.status_code.not_in([SENT, rules.CANCELED]),
        )
        .order_by(Order.due_at, Order.id)
    )
    found = list(rows)
    people: dict[UUID, set[UUID]] = {row.id: set() for row in found}
    if found:
        stages = await ctx.db.execute(
            select(OrderStage.order_id, OrderStage.assignee_id, OrderStage.finished_by_id).where(
                OrderStage.order_id.in_(list(people))
            )
        )
        for order_id, assignee, finisher in stages.tuples():
            people[order_id].update(p for p in (assignee, finisher) if p is not None)
    return [LateOrder(row.id, row.number, row.due_at, frozenset(people[row.id])) for row in found]


def _waiting() -> Select[tuple[UUID]]:
    return (
        select(OrderStage.order_id)
        .join(Order, Order.id == OrderStage.order_id)
        .where(
            OrderStage.assignee_id.is_(None),
            OrderStage.status != literal_column("'finished'"),
            Order.status_code.not_in([literal_column(f"'{code}'") for code in CLOSED]),
            ~Order.give_out_pending,
        )
    )


async def waiting_count(ctx: RequestContext) -> int:
    return await ctx.db.scalar(select(func.count()).select_from(_waiting().subquery())) or 0


async def rush_waiting(ctx: RequestContext, order_id: UUID) -> tuple[str, str, UUID | None] | None:
    order = await ctx.db.get(Order, order_id)
    if order is None or not order.give_out_pending or order.status_code in CLOSED:
        return None
    client = (await client_labels(ctx, {order.client_id}))[order.client_id].name
    product = (await product_labels(ctx, {order.product_id}))[order.product_id].name
    due = order.due_at.astimezone(zone(order.deadline_zone))
    clock = f"{due:%I:%M %p}".lstrip("0")
    return (
        order.number,
        f"{client} · {product} · due {due:%b} {due.day}, {clock} {due:%Z}",
        order.created_by_id,
    )


async def give_out_count(ctx: RequestContext) -> int:
    waits = [s.code for s in await load_statuses(ctx) if s.kind == rules.EXCEPTION]
    found = select(func.count()).where(
        Order.give_out_pending, Order.status_code.not_in([*CLOSED, *waits])
    )
    return await ctx.db.scalar(found) or 0


async def waiting(ctx: RequestContext) -> WaitingOut:
    ctx.require("assign.manage")
    orders = await waiting_orders(ctx, None, lock=False)
    clients = await client_labels(ctx, {o.client_id for o in orders})
    products = await product_labels(ctx, {o.product_id for o in orders})
    return WaitingOut(
        orders=[
            WaitingOrder(
                order_id=o.id,
                number=o.number,
                client_name=clients[o.client_id].name,
                product_name=products[o.product_id].name,
                tier=o.tier,
                received_at=o.received_at,
                due_at=o.due_at,
                address=", ".join(
                    [
                        o.property_street,
                        o.property_city,
                        f"{o.property_state} {o.property_zip or ''}".strip(),
                    ]
                ),
            )
            for o in orders
        ],
        total=await give_out_count(ctx),
    )


def _first(stages: list[ExceptionStage]) -> tuple[datetime, datetime]:
    return min((s.due_at, s.checkpoint_at or s.due_at) for s in stages)


async def exceptions(ctx: RequestContext) -> ExceptionsOut:
    ctx.require("assign.view")
    world = await load_world(ctx)
    day = world.plan_day
    loads = await load_counts(ctx, {day})
    open_orders = list(
        await ctx.db.scalars(
            select(Order).where(Order.id.in_(_waiting())).order_by(Order.due_at, Order.id)
        )
    )
    stages: dict[UUID, dict[str, OrderStage]] = defaultdict(dict)
    for row in await ctx.db.scalars(
        select(OrderStage).where(OrderStage.order_id.in_([o.id for o in open_orders]))
    ):
        stages[row.order_id][row.stage.value] = row
    grouped: dict[Cause, list[ExceptionStage]] = defaultdict(list)
    for order in open_orders:
        facts = facts_of(order, stages[order.id].values())
        for held in facts.stages:
            if held.finished or held.assignee is not None:
                continue
            found = diagnose(world, facts, held.stage, loads, day)
            row = stages[order.id][held.stage]
            cause, rule, detail = (
                (
                    Cause.UNPLACED,
                    Cause.UNPLACED.value,
                    f"Nobody has it yet; the rules would give it to {found.person.name}",
                )
                if isinstance(found, Pick)
                else (found.cause, found.rule, found.detail)
            )
            grouped[cause].append(
                ExceptionStage(
                    order_id=order.id,
                    number=order.number,
                    client_id=order.client_id,
                    stage=row.stage,
                    detail=detail,
                    rule=rule,
                    received_at=order.received_at,
                    due_at=order.due_at,
                    checkpoint_at=row.checkpoint_at,
                    trace=trace_json(found.trace),
                )
            )
    groups = sorted(
        (
            ExceptionGroup(
                cause=cause.value,
                title=ADVICE[cause][0],
                advice=ADVICE[cause][1],
                count=len(found),
                stages=sorted(found, key=lambda s: (s.due_at, s.checkpoint_at or s.due_at)),
            )
            for cause, found in grouped.items()
        ),
        key=lambda g: (_first(g.stages), g.cause),
    )
    return ExceptionsOut(
        day=day,
        total=sum(g.count for g in groups),
        ready=len(grouped[Cause.UNPLACED]),
        groups=groups,
    )


async def capacity(ctx: RequestContext, wanted: DayFilter) -> CapacityOut:
    ctx.require("assign.view")
    first = wanted.day
    world = await load_world(ctx, {first} if first else ())
    day = first or world.plan_day
    loads = await load_counts(ctx, {day})
    gone = await away_on(ctx, world, day)
    held = {p.member_id: p.departments for p in (await placement_roster(ctx)).people}
    return CapacityOut(
        day=day,
        people=[
            CapacityRow(
                staff_member_id=p.member_id,
                account_id=p.account_id,
                name=p.name,
                departments=sorted(held.get(p.member_id, ())),
                target=p.target,
                load=loads.get((p.account_id, day), 0),
                room=max(0, p.target - loads.get((p.account_id, day), 0)),
                available=world.availability.free(p.member_id, day),
                away=gone.get(p.member_id),
            )
            for p in world.people
        ],
    )


async def given(ctx: RequestContext, wanted: GivenFilter) -> GivenOut:
    ctx.require("assign.view")
    day = wanted.day or local_date(ctx.now, zone(await staff_zone(ctx)))
    found = select(OrderStage, Order).join(Order, Order.id == OrderStage.order_id)
    if wanted.person is not None:
        found = found.where(OrderStage.assignee_id == wanted.person)
    rows = (
        (
            await ctx.db.execute(
                found.where(
                    OrderStage.assignee_id.is_not(None),
                    OrderStage.planned_on == day,
                    OrderStage.status != rules.StageStatus.FINISHED,
                    Order.status_code.not_in(CLOSED),
                )
            )
        )
        .tuples()
        .all()
    )
    roster = await placement_roster(ctx)
    departments = {d.code: d for d in roster.departments}
    targets = {p.account_id: p.target for p in roster.people}
    levels = await level_names(ctx)
    loads = await load_counts(ctx, {day})
    clients = await client_labels(ctx, {o.client_id for _, o in rows})
    products = await product_labels(ctx, {o.product_id for _, o in rows})
    names = await names_of_accounts(
        ctx, {p for s, _ in rows for p in (s.assignee_id, s.placed_by_id) if p is not None}
    )
    given = sorted(
        (
            GivenRow(
                order_id=order.id,
                number=order.number,
                client_name=clients[order.client_id].name,
                product_name=products[order.product_id].name,
                tier=order.tier,
                due_at=order.due_at,
                stage=stage.stage,
                department_id=departments[stage.stage.value].id,
                department_name=departments[stage.stage.value].name,
                department_order=departments[stage.stage.value].position or 0,
                person_id=person,
                person_name=names.get(person, ""),
                level_name=levels.get(person),
                source=stage.placement_source or "",
                placed_by_name=names.get(stage.placed_by_id) if stage.placed_by_id else None,
                placed_at=stage.placed_at or ctx.now,
                reason=stage.placement_reason,
            )
            for stage, order in rows
            if (person := stage.assignee_id) is not None
        ),
        key=lambda r: (r.department_order, r.person_name, TIER_RANK[r.tier], r.due_at, r.number),
    )
    counts = Counter(r.person_id for r in given)
    return GivenOut(
        day=day,
        rows=given,
        people=sorted(
            (
                GivenPerson(
                    person_id=person,
                    person_name=names.get(person, ""),
                    level_name=levels.get(person),
                    count=count,
                    load=loads.get((person, day), 0),
                    target=targets.get(person, 0),
                )
                for person, count in counts.items()
            ),
            key=lambda p: p.person_name,
        ),
    )


async def my_work(ctx: RequestContext, wanted: WorkFilter) -> MyWorkOut:
    ctx.require("assign.own")
    mine = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    member = wanted.staff_member_id or mine
    if wanted.staff_member_id not in (None, mine):
        ctx.require("assign.view")
    zone_name = await staff_zone(ctx)
    day = wanted.day or local_date(ctx.now, zone(zone_name))
    account = None
    if member is not None:
        account = await account_of_member(ctx, member)
    rows: list[tuple[OrderStage, Order]] = []
    if account is not None:
        found = await ctx.db.execute(
            select(OrderStage, Order)
            .join(Order, Order.id == OrderStage.order_id)
            .where(
                OrderStage.assignee_id == account,
                OrderStage.planned_on == day,
                OrderStage.status != rules.StageStatus.FINISHED,
                Order.status_code.not_in(CLOSED),
            )
            .order_by(OrderStage.checkpoint_at.nulls_last(), Order.due_at, Order.id)
        )
        rows = list(found.tuples().all())
    roster = (await placement_roster(ctx)).people
    person = next((p for p in roster if p.member_id == member), None)
    return MyWorkOut(
        day=day,
        staff_member_id=member,
        target=person.target if person else None,
        load=len(rows),
        items=[
            WorkItem(
                order_id=order.id,
                number=order.number,
                stage=stage.stage,
                status=stage.status,
                planned_on=day,
                checkpoint_at=stage.checkpoint_at,
                due_at=order.due_at,
                order_status=order.status_code,
                placement_source=stage.placement_source,
            )
            for stage, order in rows
        ],
    )


async def preview_rule(ctx: RequestContext, draft: RuleDraft) -> RulePreview:
    ctx.require("assign.rules.manage")
    work = await open_work(ctx, None, (None, None), lock=False)
    world = await draft_world(ctx, draft, work.days)
    loads = await load_counts(ctx, {world.plan_day, *work.days})
    steps = [s for s in plan_replace(world, work, loads, strict=True) if s.kind != CARRIED]
    return RulePreview(
        day=world.plan_day,
        would_place=sum(1 for s in steps if s.kind == PLACED),
        stale=sum(1 for s in steps if s.kind != PLACED),
        would_wait=sum(1 for s in steps if s.kind == CLEARED),
        effects=[
            RuleEffect(
                order_id=s.order_id,
                number=work.orders[s.order_id].number,
                stage=rules.Stage(s.stage),
                outcome=s.kind,
                from_id=s.before,
                to_id=s.pick.person.account_id if s.pick else s.before if s.kind == KEPT else None,
                to_name=s.pick.person.name if s.pick else None,
                because=list(s.codes),
            )
            for s in steps
        ],
    )
