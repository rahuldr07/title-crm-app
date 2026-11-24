from collections import defaultdict
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from typing import Literal
from uuid import UUID

from sqlalchemy import ColumnElement, and_, case, func, or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import start_of_day, zone
from titlecrm.core.orm import constant, stripped
from titlecrm.core.words import bare, digits, starts_word
from titlecrm.modules.clients import ProductLabel, active_products, client_labels
from titlecrm.modules.company import staff_zone
from titlecrm.modules.orders.listing import (
    FEWEST_DIGITS,
    NAMED_NONE,
    Named,
    Sieve,
    identifier,
    matching,
    sieve_of,
)
from titlecrm.modules.orders.loading import visible_orders
from titlecrm.modules.orders.models import Order, OrderParty
from titlecrm.modules.orders.rules import Tier
from titlecrm.modules.orders.schemas import DueWindow
from titlecrm.modules.staff import names_of_accounts

EXACT = 5
IDENTIFIER = 4
ELSEWHERE = 1
RECENT_DAYS = 365
MOST_WHYS = 2
LONGEST_WHY = 120


@dataclass(frozen=True, slots=True)
class OrderSearch:
    words: tuple[str, ...]
    text: str
    rush: bool
    due: Literal["late", "today", "tomorrow"] | None
    received: date | None
    with_: Literal["me", "nobody"] | None
    holder: UUID | None
    stages: tuple[str, ...]
    named: Mapping[str, Named]
    limit: int
    fuzzy: bool


@dataclass(frozen=True, slots=True)
class Why:
    field: str
    value: str


@dataclass(frozen=True, slots=True)
class OrderHit:
    id: UUID
    number: str
    street: str
    city: str
    state: str
    client_name: str
    status_code: str
    holder_name: str | None
    due_at: datetime
    delivered_at: datetime | None
    tier: str
    standing: str | None
    county_id: UUID | None
    strength: int
    why: tuple[Why, ...]


@dataclass(frozen=True, slots=True)
class OrderHits:
    total: int
    hits: tuple[OrderHit, ...]


async def _filters(
    ctx: RequestContext, sieve: Sieve, wanted: OrderSearch
) -> list[ColumnElement[bool]]:
    found: list[ColumnElement[bool]] = []
    if wanted.rush:
        found.append(Order.tier == Tier.RUSH)
    if wanted.due == "late":
        found.append(sieve.late())
    elif wanted.due == "today":
        found.append(sieve.due(DueWindow.TODAY))
    elif wanted.due == "tomorrow":
        found.append(
            and_(
                sieve.open,
                Order.paused_at.is_(None),
                Order.due_at >= sieve.today_end,
                Order.due_at < sieve.today_end + timedelta(days=1),
            )
        )
    if wanted.received is not None:
        tz = zone(await staff_zone(ctx))
        found.append(Order.received_at >= start_of_day(wanted.received, tz))
        found.append(Order.received_at < start_of_day(wanted.received + timedelta(days=1), tz))
    if wanted.with_ is not None:
        found.append(sieve.holders([wanted.with_]))
    if wanted.holder is not None:
        found.append(and_(sieve.open, sieve.holder == wanted.holder))
    if wanted.stages:
        found.append(Order.status_code.in_(wanted.stages))
    return found


def _exact(text: str) -> ColumnElement[bool]:
    plain = digits(text).lstrip("0")
    if len(digits(text)) < FEWEST_DIGITS or not plain:
        return stripped(Order.number) == bare(text)
    number = func.regexp_replace(Order.number, constant("[^0-9]+"), constant(""), constant("g"))
    return or_(stripped(Order.number) == bare(text), func.ltrim(number, constant("0")) == plain)


def _first(clause: ColumnElement[bool]) -> ColumnElement[int]:
    return case((clause, 1), else_=0)


def _why(
    order: Order,
    strength: int,
    wanted: OrderSearch,
    parties: Sequence[tuple[str, str]],
    products: Mapping[UUID, ProductLabel],
) -> tuple[Why, ...]:
    found: dict[str, str] = {}
    if strength == IDENTIFIER:
        typed = bare(wanted.text)
        for field, value in (
            ("number", order.number),
            ("parcel", order.parcel_number),
            ("client_file_number", order.client_file_number),
        ):
            if value is not None and typed in bare(value):
                found[field] = value
                break
    product = products.get(order.product_id)
    for word in wanted.words:
        if len(found) >= MOST_WHYS:
            break
        named = wanted.named.get(word, NAMED_NONE)
        fields = (
            ("client_file_number", [order.client_file_number]),
            ("buyer", [name for role, name in parties if role == "buyer"]),
            ("seller", [name for role, name in parties if role == "seller"]),
            ("parcel", [order.parcel_number]),
            ("lender", [named.lenders.get(order.id)]),
            ("county", [named.counties.get(order.county_id) if order.county_id else None]),
            ("product", [product.name if product else None]),
            ("instructions", [order.instructions]),
        )
        for field, texts in fields:
            hits = [t for t in texts if t is not None and starts_word(t, word)]
            if hits:
                if field not in found:
                    found[field] = ", ".join(hits)[:LONGEST_WHY]
                break
    return tuple(Why(field, value) for field, value in found.items())[:MOST_WHYS]


async def search_orders(ctx: RequestContext, wanted: OrderSearch) -> OrderHits:
    sieve = await sieve_of(ctx)
    where = await _filters(ctx, sieve, wanted)
    if not wanted.words and not where:
        return OrderHits(0, ())
    products = await active_products(ctx)
    if wanted.words:
        where.append(matching(wanted.text, wanted.words, wanted.named, products, wanted.fuzzy))
    held = identifier(wanted.text)
    strength = case(
        (_exact(wanted.text), EXACT),
        *([(held, IDENTIFIER)] if held is not None else []),
        else_=ELSEWHERE,
    )
    seen = (await visible_orders(ctx)).whereclause
    if seen is not None:
        where.append(seen)
    recent = Order.received_at >= ctx.now - timedelta(days=RECENT_DAYS)
    rows = (
        await ctx.db.execute(
            select(Order, strength, sieve.due_label(), sieve.holder)
            .select_from(sieve.source)
            .where(*where)
            .order_by(
                strength.desc(),
                _first(sieve.mine()).desc(),
                _first(sieve.open).desc(),
                _first(recent).desc(),
                Order.due_at,
                Order.id,
            )
            .limit(wanted.limit + 1)
        )
    ).all()
    total = len(rows)
    if total > wanted.limit:
        total = (
            await ctx.db.scalar(select(func.count()).select_from(sieve.source).where(*where)) or 0
        )
    rows = rows[: wanted.limit]
    ids = [row[0].id for row in rows]
    parties: dict[UUID, list[tuple[str, str]]] = defaultdict(list)
    for order_id, role, name in await ctx.db.execute(
        select(OrderParty.order_id, OrderParty.role, OrderParty.full_name)
        .where(OrderParty.order_id.in_(ids))
        .order_by(OrderParty.order_id, OrderParty.position)
    ):
        parties[order_id].append((role, name))
    clients = await client_labels(ctx, {row[0].client_id for row in rows})
    holders = await names_of_accounts(ctx, {row[3] for row in rows if row[3] is not None})
    labels = {p.id: p for p in products}
    return OrderHits(
        total,
        tuple(
            OrderHit(
                id=order.id,
                number=order.number,
                street=order.property_street,
                city=order.property_city,
                state=order.property_state,
                client_name=clients[order.client_id].name if order.client_id in clients else "",
                status_code=order.status_code,
                holder_name=holders.get(holder) if holder is not None else None,
                due_at=order.due_at,
                delivered_at=order.delivered_at,
                tier=order.tier.value,
                standing=standing,
                county_id=order.county_id,
                strength=level,
                why=_why(order, level, wanted, parties[order.id], labels),
            )
            for order, level, standing, holder in rows
        ),
    )
