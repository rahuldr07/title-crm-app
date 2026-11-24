import base64
import hashlib
import json
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any, Literal
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    CompoundSelect,
    Numeric,
    Select,
    SQLColumnExpression,
    String,
    and_,
    case,
    cast,
    exists,
    false,
    func,
    intersect,
    literal,
    literal_column,
    null,
    or_,
    select,
    true,
    union,
)
from sqlalchemy.orm import aliased, join

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, start_of_day, zone
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.core.orm import close_to, constant, contains, holds_bare, word_start
from titlecrm.core.words import bare, digits, search_words, starts_word
from titlecrm.modules.clients import (
    ProductLabel,
    active_products,
    client_labels,
    clients_starting,
)
from titlecrm.modules.company import staff_zone
from titlecrm.modules.counties import counties_starting
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import (
    load_statuses,
    present_many,
    reads_beside_leads,
    sees_every_order,
    visible_orders,
)
from titlecrm.modules.orders.models import Order, OrderCost, OrderNote, OrderParty, OrderStage
from titlecrm.modules.orders.rules import CANCELED, SENT, SOON_HOURS
from titlecrm.modules.orders.schemas import (
    DueWindow,
    OrderCounts,
    OrderList,
    OrderListQuery,
    OrderNeighbours,
    OrderQuery,
    OrderRef,
    OrderSignal,
    OrderSort,
    OrderView,
    SortDir,
)
from titlecrm.modules.staff import names_of_accounts

Kind = Literal["int", "num", "text", "time", "uuid"]
NO_RANK = 1_000_000
MAX_KEY_TEXT = 500
LEAD_VIEWS = (
    OrderView.ALL,
    OrderView.OPEN,
    OrderView.LATE,
    OrderView.DUE_SOON,
    OrderView.WAITING,
    OrderView.NOBODY,
    OrderView.DELIVERED,
)
STAFF_VIEWS = (
    OrderView.ALL,
    OrderView.MINE_NOW,
    OrderView.TO_CHECK,
    OrderView.WAITING,
    OrderView.COMING,
    OrderView.FINISHED,
)
READ_ALL_VIEWS = (
    *LEAD_VIEWS,
    OrderView.MINE_NOW,
    OrderView.TO_CHECK,
    OrderView.COMING,
    OrderView.FINISHED,
)
QUALITY_STAGES = (rules.Stage.SEARCH_QC.value, rules.Stage.TYPING_QC.value)
FEWEST_DIGITS = 4


def search_clause(q: str, client_ids: Sequence[UUID] = ()) -> ColumnElement[bool]:
    pattern = contains(q)
    found = [
        Order.number.ilike(pattern, escape="\\"),
        Order.client_file_number.ilike(pattern, escape="\\"),
        Order.property_street.ilike(pattern, escape="\\"),
        Order.property_city.ilike(pattern, escape="\\"),
        cast(Order.property_zip, String).ilike(pattern, escape="\\"),
    ]
    if client_ids:
        found.append(Order.client_id.in_(client_ids))
    return or_(*found)


@dataclass(frozen=True, slots=True)
class Named:
    clients: Mapping[UUID, str]
    counties: Mapping[UUID, str]
    lenders: Mapping[UUID, str]


NAMED_NONE = Named({}, {}, {})


def same_number(text: str) -> ColumnElement[bool] | None:
    plain = digits(text).lstrip("0")
    if len(digits(text)) < FEWEST_DIGITS or not plain:
        return None
    number = func.regexp_replace(Order.number, constant("[^0-9]+"), constant(""), constant("g"))
    return and_(holds_bare(Order.number, plain), func.ltrim(number, constant("0")) == plain)


def identifier(text: str) -> CompoundSelect[tuple[UUID]] | None:
    if len(digits(text)) < FEWEST_DIGITS:
        return None
    found = bare(text)
    number = same_number(text)
    return union(
        select(Order.id).where(holds_bare(Order.number, found)),
        select(Order.id).where(holds_bare(Order.parcel_number, found)),
        select(Order.id).where(holds_bare(Order.client_file_number, found)),
        *([] if number is None else [select(Order.id).where(number)]),
    )


def _holds(
    word: str, named: Named, products: Sequence[ProductLabel], fuzzy: bool
) -> CompoundSelect[tuple[UUID]]:
    near = close_to if fuzzy else word_start
    found: list[Select[tuple[UUID]]] = [
        select(Order.id).where(near(Order.property_street, word)),
        select(Order.id).where(near(Order.property_city, word)),
        select(Order.id).where(word_start(Order.property_zip, word)),
        select(Order.id).where(word_start(Order.instructions, word)),
        select(OrderParty.order_id).where(near(OrderParty.full_name, word)),
    ]
    picked = [p.id for p in products if starts_word(p.name, word) or starts_word(p.code, word)]
    if picked:
        found.append(select(Order.id).where(Order.product_id.in_(picked)))
    if digits(word) == word and len(word) >= FEWEST_DIGITS:
        found.append(select(Order.id).where(holds_bare(Order.number, word)))
    if named.clients:
        found.append(select(Order.id).where(Order.client_id.in_(list(named.clients))))
    if named.counties:
        found.append(select(Order.id).where(Order.county_id.in_(list(named.counties))))
    if named.lenders:
        found.append(select(Order.id).where(Order.id.in_(list(named.lenders))))
    return union(*found)


def matching(
    text: str,
    said: Sequence[str],
    named: Mapping[str, Named],
    products: Sequence[ProductLabel],
    fuzzy: bool = False,
) -> ColumnElement[bool]:
    if not said:
        return false()
    each = [_holds(w, named.get(w, NAMED_NONE), products, fuzzy) for w in said]
    every = intersect(*each) if len(each) > 1 else each[0]
    found = identifier(text)
    return Order.id.in_(every if found is None else union(found, every))


@dataclass(frozen=True, slots=True)
class Key:
    expr: SQLColumnExpression[Any]
    descending: bool
    kind: Kind


@dataclass(frozen=True, slots=True)
class Sieve:
    open: ColumnElement[bool]
    held: ColumnElement[bool]
    stage_of: SQLColumnExpression[Any]
    holder: SQLColumnExpression[Any]
    source: Any
    at: SQLColumnExpression[Any]
    me: UUID | None
    lead: bool
    now: datetime
    today_end: datetime
    waits: tuple[str, ...]

    def mine(self) -> ColumnElement[bool]:
        return self.holder == self.me if self.me is not None else false()

    def late(self) -> ColumnElement[bool]:
        return and_(self.open, Order.paused_at.is_(None), Order.due_at < self.now)

    def soon(self) -> ColumnElement[bool]:
        return and_(
            self.open,
            Order.paused_at.is_(None),
            Order.due_at >= self.now,
            Order.due_at < self.now + timedelta(hours=SOON_HOURS),
        )

    def nobody(self) -> ColumnElement[bool]:
        return and_(self.open, ~self.held, self.stage_of.is_not(None), self.holder.is_(None))

    def my_stages(self, *where: ColumnElement[bool]) -> ColumnElement[bool]:
        if self.me is None:
            return false()
        return exists(
            select(1).where(
                OrderStage.order_id == Order.id, OrderStage.assignee_id == self.me, *where
            )
        )

    def views(self) -> dict[OrderView, ColumnElement[bool]]:
        mine_now = and_(self.open, ~self.held, self.mine())
        return {
            OrderView.ALL: true(),
            OrderView.OPEN: self.open,
            OrderView.LATE: self.late(),
            OrderView.DUE_SOON: self.soon(),
            OrderView.DELIVERED: Order.status_code == SENT,
            OrderView.NOBODY: self.nobody(),
            OrderView.WAITING: and_(self.held, true() if self.lead else self.mine()),
            OrderView.MINE_NOW: mine_now,
            OrderView.TO_CHECK: and_(mine_now, self.stage_of.in_(QUALITY_STAGES)),
            OrderView.COMING: and_(
                self.open,
                ~self.held,
                self.holder.is_distinct_from(self.me),
                self.my_stages(stage_index() > self.at),
            ),
            OrderView.FINISHED: and_(
                Order.status_code != CANCELED,
                self.my_stages(),
                ~self.my_stages(stage_index() >= self.at),
            ),
        }

    def view(self, view: OrderView) -> ColumnElement[bool]:
        return self.views()[view]

    def due(self, window: DueWindow) -> ColumnElement[bool]:
        running = and_(self.open, Order.paused_at.is_(None))
        match window:
            case DueWindow.LATE:
                return self.late()
            case DueWindow.PAUSED:
                return and_(self.open, Order.paused_at.is_not(None))
            case DueWindow.TODAY:
                return and_(running, Order.due_at >= self.now, Order.due_at < self.today_end)
            case DueWindow.LATER:
                return and_(running, Order.due_at >= self.today_end)

    def due_label(self) -> ColumnElement[str]:
        return case(
            (self.late(), DueWindow.LATE.value),
            (and_(self.open, Order.paused_at.is_not(None)), DueWindow.PAUSED.value),
            (self.due(DueWindow.TODAY), DueWindow.TODAY.value),
            (self.due(DueWindow.LATER), DueWindow.LATER.value),
            else_=null(),
        )

    def holders(self, values: Sequence[str]) -> ColumnElement[bool]:
        found: list[ColumnElement[bool]] = []
        for value in values:
            if value == "nobody":
                found.append(self.nobody())
            elif value == "me":
                found.append(and_(self.open, self.mine()))
            else:
                found.append(and_(self.open, self.holder == UUID(value)))
        return or_(*found)

    def signals(self, values: Sequence[OrderSignal]) -> ColumnElement[bool]:
        return or_(*[_signal(value) for value in values])


def stage_index() -> ColumnElement[int]:
    return case(
        *[(OrderStage.stage == stage.value, i) for i, stage in enumerate(rules.STAGE_ORDER)],
        else_=-1,
    )


def _signal(signal: OrderSignal) -> ColumnElement[bool]:
    if signal is OrderSignal.NOTE:
        return exists(
            select(1).where(OrderNote.order_id == Order.id, OrderNote.removed_at.is_(None))
        )
    return exists(select(1).where(OrderCost.order_id == Order.id, OrderCost.removed_at.is_(None)))


async def sieve_of(ctx: RequestContext) -> Sieve:
    statuses = await load_statuses(ctx)
    current = func.coalesce(Order.resume_status_code, Order.status_code)
    owners = {s.code: rules.stage_owning(statuses, s.code) for s in rules.main_chain(statuses)}
    placed = [(code, stage) for code, stage in owners.items() if stage is not None]
    stage_of = (
        case(*[(current == code, literal(stage.value)) for code, stage in placed], else_=null())
        if placed
        else null()
    )
    at = case(
        (Order.status_code == SENT, len(rules.STAGE_ORDER)),
        *[(current == code, rules.STAGE_ORDER.index(stage)) for code, stage in placed],
        else_=-1,
    )
    current_stage = aliased(OrderStage)
    source = join(
        Order,
        current_stage,
        and_(
            current_stage.tenant_id == Order.tenant_id,
            current_stage.order_id == Order.id,
            current_stage.stage == stage_of,
        ),
        isouter=True,
    )
    waits = tuple(s.code for s in statuses if s.kind == rules.EXCEPTION)
    tz = zone(await staff_zone(ctx))
    tomorrow = local_date(ctx.now, tz) + timedelta(days=1)
    return Sieve(
        open=Order.status_code.not_in([SENT, CANCELED]),
        held=Order.status_code.in_(waits) if waits else false(),
        stage_of=stage_of,
        holder=current_stage.assignee_id,
        source=source,
        at=at,
        me=ctx.user_id,
        lead=sees_every_order(ctx),
        now=ctx.now,
        today_end=start_of_day(tomorrow, tz),
        waits=waits,
    )


async def _named(ctx: RequestContext, said: Sequence[str]) -> dict[str, Named]:
    return {
        w: Named(
            {i: c.name for i, c in (await clients_starting(ctx, w)).items()},
            {i: c.name for i, c in (await counties_starting(ctx, w)).items()},
            {},
        )
        for w in dict.fromkeys(said)
    }


async def _filters(
    ctx: RequestContext, sieve: Sieve, wanted: OrderQuery
) -> dict[str, ColumnElement[bool]]:
    found: dict[str, ColumnElement[bool]] = {}
    if wanted.q is not None:
        said = search_words(wanted.q)
        found["q"] = matching(wanted.q, said, await _named(ctx, said), await active_products(ctx))
    if wanted.stage:
        found["stage"] = Order.status_code.in_(wanted.stage)
    if wanted.due:
        found["due"] = or_(*[sieve.due(window) for window in wanted.due])
    if wanted.with_:
        found["with"] = sieve.holders(wanted.with_)
    if wanted.client:
        found["client"] = Order.client_id.in_(wanted.client)
    if wanted.product:
        found["product"] = Order.product_id.in_(wanted.product)
    if wanted.tier:
        found["tier"] = Order.tier.in_(wanted.tier)
    if wanted.county:
        found["county"] = Order.county_id.in_(wanted.county)
    if wanted.state:
        found["state"] = Order.property_state.in_(wanted.state)
    if wanted.signal:
        found["signal"] = sieve.signals(wanted.signal)
    return found


def _seen(query: Select[Any], seen: ColumnElement[bool] | None) -> Select[Any]:
    return query if seen is None else query.where(seen)


async def _visible_clause(ctx: RequestContext) -> ColumnElement[bool] | None:
    return (await visible_orders(ctx)).whereclause


async def _rank(
    ctx: RequestContext,
    ids_from: SQLColumnExpression[Any],
    subject: SQLColumnExpression[Any],
    named: Callable[[RequestContext, list[UUID]], Awaitable[dict[UUID, str]]],
) -> ColumnElement[int]:
    ids = list(await ctx.db.scalars(select(ids_from).where(ids_from.is_not(None)).distinct()))
    if not ids:
        return literal(NO_RANK)
    names = await named(ctx, ids)
    order = sorted(ids, key=lambda i: (names.get(i, "").lower(), str(i)))
    return case(*[(subject == i, n) for n, i in enumerate(order)], else_=NO_RANK)


async def _client_names(ctx: RequestContext, ids: list[UUID]) -> dict[UUID, str]:
    return {i: label.name for i, label in (await client_labels(ctx, ids)).items()}


async def _keys(ctx: RequestContext, wanted: OrderQuery, sieve: Sieve) -> list[Key]:
    down = wanted.dir is SortDir.DESC
    ident = Key(Order.id, down, "uuid")
    due = Key(Order.due_at, False, "time")
    keys: list[Key]
    if wanted.sort is OrderSort.DUE and wanted.view is OrderView.ALL:
        epoch = cast(func.extract("epoch", Order.due_at), Numeric(20, 6))
        flagged = case((Order.status_code == SENT, 1), else_=0)
        signed = case((Order.status_code == SENT, -epoch), else_=epoch)
        keys = [Key(flagged, down, "int"), Key(signed, down, "num")]
    elif wanted.sort is OrderSort.DUE:
        keys = [Key(Order.due_at, down, "time")]
    elif wanted.sort is OrderSort.RECEIVED:
        keys = [Key(Order.received_at, down, "time")]
    elif wanted.sort is OrderSort.PROPERTY:
        keys = [
            Key(func.lower(Order.property_street), down, "text"),
            Key(func.lower(Order.property_city), down, "text"),
        ]
    elif wanted.sort is OrderSort.CLIENT:
        rank = await _rank(ctx, Order.client_id, Order.client_id, _client_names)
        keys = [Key(rank, down, "int"), due]
    elif wanted.sort is OrderSort.STAGE:
        keys = [Key(sieve.at, down, "int"), due]
    elif wanted.sort is OrderSort.HOLDER:
        rank = await _rank(ctx, OrderStage.assignee_id, sieve.holder, names_of_accounts)
        keys = [Key(rank, down, "int"), due]
    else:
        moment = func.coalesce(Order.delivered_at, Order.received_at)
        keys = [Key(moment, down, "time")]
    return [*keys, ident]


def _ordering(keys: Sequence[Key]) -> list[ColumnElement[Any]]:
    return [k.expr.desc() if k.descending else k.expr.asc() for k in keys]


def _fingerprint(wanted: OrderQuery) -> str:
    plain = wanted.model_dump(
        mode="json",
        by_alias=True,
        include=set(OrderQuery.model_fields),
    )
    return hashlib.sha256(json.dumps(plain, sort_keys=True).encode()).hexdigest()[:12]


def _encode(wanted: OrderQuery, values: Sequence[Any]) -> str:
    plain = [v.isoformat() if isinstance(v, datetime) else str(v) for v in values]
    body = json.dumps({"f": _fingerprint(wanted), "v": plain}).encode()
    return base64.urlsafe_b64encode(body).decode().rstrip("=")


def _decode(cursor: str, wanted: OrderQuery, keys: Sequence[Key]) -> list[Any]:
    refusal = Invalid("orders.bad_cursor", "That cursor does not belong to this list.")
    try:
        raw = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
        if not isinstance(raw, dict) or raw.get("f") != _fingerprint(wanted):
            raise refusal
        values = raw.get("v")
        if not isinstance(values, list) or len(values) != len(keys):
            raise refusal
        return [_value(v, k.kind) for v, k in zip(values, keys, strict=True)]
    except ValueError, TypeError, AttributeError, ArithmeticError:
        raise refusal from None


def _value(raw: object, kind: Kind) -> Any:
    if not isinstance(raw, str) or len(raw) > MAX_KEY_TEXT:
        raise ValueError
    match kind:
        case "int":
            found = int(raw)
            if not -(2**31) <= found < 2**31:
                raise ValueError
            return found
        case "num":
            number = Decimal(raw)
            if not number.is_finite() or abs(number) >= Decimal(10) ** 13:
                raise ValueError
            return number
        case "time":
            moment = datetime.fromisoformat(raw)
            if moment.tzinfo is None:
                raise ValueError
            return moment
        case "text":
            return raw
        case "uuid":
            return UUID(raw)


def _after(keys: Sequence[Key], values: Sequence[Any]) -> ColumnElement[bool]:
    clauses: list[ColumnElement[bool]] = []
    for i, key in enumerate(keys):
        tied = [k.expr == v for k, v in zip(keys[:i], values[:i], strict=True)]
        beyond = key.expr < values[i] if key.descending else key.expr > values[i]
        clauses.append(and_(*tied, beyond))
    return or_(*clauses)


async def list_orders(ctx: RequestContext, wanted: OrderListQuery) -> OrderList:
    ctx.require("orders.view")
    sieve = await sieve_of(ctx)
    filters = await _filters(ctx, sieve, wanted)
    seen = await _visible_clause(ctx)
    everything = [*filters.values()]
    keys = await _keys(ctx, wanted, sieve)
    where = _seen(
        select(Order, *[k.expr for k in keys])
        .select_from(sieve.source)
        .where(sieve.view(wanted.view), *everything),
        seen,
    )
    if wanted.after is not None:
        where = where.where(_after(keys, _decode(wanted.after, wanted, keys)))
    ordered = where.order_by(*_ordering(keys))
    if wanted.offset:
        ordered = ordered.offset(wanted.offset)
    found = (await ctx.db.execute(ordered.limit(wanted.limit + 1))).all()
    page = found[: wanted.limit]
    more = len(found) > wanted.limit
    total = await _count(ctx, sieve, seen, sieve.view(wanted.view), *everything)
    return OrderList(
        rows=await present_many(ctx, [row[0] for row in page]) if page else [],
        total=total,
        counts=await _counts(ctx, sieve, wanted, filters, seen) if wanted.counts else None,
        next=_encode(wanted, [*page[-1][1:]]) if more and page else None,
    )


async def _count(
    ctx: RequestContext, sieve: Sieve, seen: ColumnElement[bool] | None, *where: ColumnElement[bool]
) -> int:
    query = _seen(select(func.count()).select_from(sieve.source).where(*where), seen)
    return await ctx.db.scalar(query) or 0


def _skipping(filters: dict[str, ColumnElement[bool]], facet: str) -> list[ColumnElement[bool]]:
    return [clause for name, clause in filters.items() if name != facet]


async def _tally(
    ctx: RequestContext,
    sieve: Sieve,
    label: SQLColumnExpression[Any],
    seen: ColumnElement[bool] | None,
    where: Sequence[ColumnElement[bool]],
) -> dict[str, int]:
    query = _seen(
        select(label, func.count()).select_from(sieve.source).where(label.is_not(None), *where),
        seen,
    ).group_by(literal_column("1"))
    return {str(key): n for key, n in (await ctx.db.execute(query)).tuples()}


async def _counts(
    ctx: RequestContext,
    sieve: Sieve,
    wanted: OrderQuery,
    filters: dict[str, ColumnElement[bool]],
    seen: ColumnElement[bool] | None,
) -> OrderCounts:
    inside = sieve.view(wanted.view)

    async def facet(name: str, label: SQLColumnExpression[Any]) -> dict[str, int]:
        return await _tally(ctx, sieve, label, seen, [inside, *_skipping(filters, name)])

    shown = (
        (READ_ALL_VIEWS if reads_beside_leads(ctx) else LEAD_VIEWS) if sieve.lead else STAFF_VIEWS
    )
    views = {view: clause for view, clause in sieve.views().items() if view in shown}
    row = (
        await ctx.db.execute(
            _seen(
                select(*[func.count().filter(clause) for clause in views.values()])
                .select_from(sieve.source)
                .where(*filters.values()),
                seen,
            )
        )
    ).one()
    around = [inside, *_skipping(filters, "with")]
    people = await _tally(ctx, sieve, sieve.holder, seen, [sieve.open, *around])
    people["nobody"] = await _count(ctx, sieve, seen, sieve.nobody(), *around)
    people["me"] = await _count(ctx, sieve, seen, sieve.open, sieve.mine(), *around)
    around = [inside, *_skipping(filters, "signal")]
    signals = {
        signal.value: await _count(ctx, sieve, seen, _signal(signal), *around)
        for signal in OrderSignal
    }
    return OrderCounts(
        view={view.value: n for view, n in zip(views, row, strict=True)},
        stage=await facet("stage", Order.status_code),
        due=await facet("due", sieve.due_label()),
        with_={k: v for k, v in people.items() if v},
        client=await facet("client", Order.client_id),
        product=await facet("product", Order.product_id),
        tier=await facet("tier", Order.tier),
        county=await facet("county", Order.county_id),
        state=await facet("state", Order.property_state),
        signal={k: v for k, v in signals.items() if v},
    )


async def neighbours(ctx: RequestContext, order_id: UUID, wanted: OrderQuery) -> OrderNeighbours:
    ctx.require("orders.view")
    sieve = await sieve_of(ctx)
    seen = await _visible_clause(ctx)
    if await ctx.db.scalar(_seen(select(Order.id).where(Order.id == order_id), seen)) is None:
        raise NotFound("orders.not_found", "There is no such order.")
    filters = await _filters(ctx, sieve, wanted)
    keys = await _keys(ctx, wanted, sieve)
    ordering = _ordering(keys)
    inner = _seen(
        select(
            Order.id.label("id"),
            Order.number.label("number"),
            func.lag(Order.id).over(order_by=ordering).label("prev_id"),
            func.lag(Order.number).over(order_by=ordering).label("prev_number"),
            func.lead(Order.id).over(order_by=ordering).label("next_id"),
            func.lead(Order.number).over(order_by=ordering).label("next_number"),
            func.row_number().over(order_by=ordering).label("position"),
            func.count().over().label("total"),
        )
        .select_from(sieve.source)
        .where(sieve.view(wanted.view), *filters.values()),
        seen,
    ).subquery()
    row = (await ctx.db.execute(select(inner).where(inner.c.id == order_id))).first()
    if row is None:
        return OrderNeighbours(
            prev=None,
            next=None,
            position=None,
            total=await _count(ctx, sieve, seen, sieve.view(wanted.view), *filters.values()),
        )
    return OrderNeighbours(
        prev=OrderRef(id=row.prev_id, number=row.prev_number) if row.prev_id else None,
        next=OrderRef(id=row.next_id, number=row.next_number) if row.next_id else None,
        position=row.position,
        total=row.total,
    )
