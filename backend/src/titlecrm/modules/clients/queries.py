from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.core.orm import paged
from titlecrm.modules.clients import rules
from titlecrm.modules.clients.loading import present
from titlecrm.modules.clients.models import Client, Product, RateCard
from titlecrm.modules.clients.schemas import (
    ClientFilter,
    ClientOut,
    ProductFilter,
    ProductOut,
    RateCardFilter,
    RateCardOut,
    RateLookup,
    RateOut,
)


@dataclass(frozen=True, slots=True)
class BillingClient:
    id: UUID
    code: str
    name: str
    timezone: str
    invoices_every_order: bool
    payment_terms_days: int
    billing_email: str | None


@dataclass(frozen=True, slots=True)
class ProductLabel:
    id: UUID
    code: str
    name: str


async def product_labels(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, ProductLabel]:
    rows = await ctx.db.scalars(select(Product).where(Product.id.in_(ids)))
    return {row.id: ProductLabel(row.id, row.code, row.name) for row in rows}


async def client_labels(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, ProductLabel]:
    rows = await ctx.db.scalars(select(Client).where(Client.id.in_(ids)))
    return {row.id: ProductLabel(row.id, row.code, row.name) for row in rows}


@dataclass(frozen=True, slots=True)
class NamedClient:
    id: UUID
    code: str
    name: str
    active: bool


async def clients_named(ctx: RequestContext, word: str) -> list[NamedClient]:
    escaped = word.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    rows = await ctx.db.scalars(
        select(Client)
        .where(Client.name.ilike(f"%{escaped}%", escape="\\"))
        .order_by(Client.code, Client.id)
    )
    return [NamedClient(row.id, row.code, row.name, row.active) for row in rows]


@dataclass(frozen=True, slots=True)
class ClientContact:
    id: UUID
    code: str
    name: str
    billing_email: str | None


async def client_contacts(ctx: RequestContext) -> list[ClientContact]:
    rows = await ctx.db.scalars(
        select(Client).where(Client.active).order_by(Client.code, Client.id)
    )
    return [ClientContact(row.id, row.code, row.name, row.billing_email) for row in rows]


async def active_products(ctx: RequestContext) -> list[ProductLabel]:
    rows = await ctx.db.scalars(
        select(Product).where(Product.active).order_by(Product.code, Product.id)
    )
    return [ProductLabel(row.id, row.code, row.name) for row in rows]


async def billing_clients(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, BillingClient]:
    rows = await ctx.db.scalars(select(Client).where(Client.id.in_(ids)))
    return {
        row.id: BillingClient(
            row.id,
            row.code,
            row.name,
            row.timezone,
            row.invoices_every_order,
            row.payment_terms_days,
            row.billing_email,
        )
        for row in rows
    }


async def clients(ctx: RequestContext, wanted: ClientFilter) -> list[ClientOut]:
    ctx.require("clients.view")
    query = select(Client)
    if wanted.active is not None:
        query = query.where(Client.active == wanted.active)
    rows = await ctx.db.scalars(query.order_by(Client.code, Client.id))
    return [present(ctx, row) for row in rows]


async def client(ctx: RequestContext, client_id: UUID) -> ClientOut:
    ctx.require("clients.view")
    found = await ctx.db.get(Client, client_id)
    if found is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    return present(ctx, found)


async def products(ctx: RequestContext, wanted: ProductFilter) -> list[ProductOut]:
    ctx.require("clients.view")
    query = select(Product)
    if wanted.active is not None:
        query = query.where(Product.active == wanted.active)
    rows = await ctx.db.scalars(query.order_by(Product.code, Product.id))
    return [ProductOut.model_validate(row) for row in rows]


async def product(ctx: RequestContext, product_id: UUID) -> ProductOut:
    ctx.require("clients.view")
    found = await ctx.db.get(Product, product_id)
    if found is None:
        raise NotFound("clients.product_not_found", "There is no such product.")
    return ProductOut.model_validate(found)


async def rate_cards(ctx: RequestContext, wanted: RateCardFilter) -> list[RateCardOut]:
    ctx.require("rates.view")
    query = select(RateCard)
    if wanted.client_id is not None:
        query = query.where(RateCard.client_id == wanted.client_id)
    if wanted.product_id is not None:
        query = query.where(RateCard.product_id == wanted.product_id)
    rows = await ctx.db.scalars(
        paged(query, RateCard.created_at, RateCard.id, wanted.cursor, wanted.limit)
    )
    return [RateCardOut.model_validate(row) for row in rows]


async def rate_for(ctx: RequestContext, wanted: RateLookup) -> RateOut:
    ctx.require("rates.view")
    rows = await ctx.db.scalars(
        select(RateCard).where(
            RateCard.effective_from <= wanted.on,
            RateCard.client_id.in_([wanted.client_id]) | RateCard.client_id.is_(None),
            RateCard.product_id.in_([wanted.product_id]) | RateCard.product_id.is_(None),
        )
    )
    cards = [
        rules.Card(
            row.id,
            row.client_id,
            row.product_id,
            row.effective_from,
            row.amount,
            row.priority_surcharge,
            row.rush_surcharge,
        )
        for row in rows
    ]
    found = rules.rate_for(cards, wanted.client_id, wanted.product_id, wanted.on)
    if not isinstance(found, rules.Card):
        raise refused(found)
    chosen = await ctx.db.get_one(RateCard, found.id)
    return RateOut(
        card=RateCardOut.model_validate(chosen),
        standard=rules.price_for(found, rules.Tier.STANDARD),
        priority=rules.price_for(found, rules.Tier.PRIORITY),
        rush=rules.price_for(found, rules.Tier.RUSH),
    )


async def require_references(
    ctx: RequestContext, client_id: UUID | None, product_id: UUID | None
) -> None:
    if client_id is not None and await ctx.db.get(Client, client_id) is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    if product_id is not None and await ctx.db.get(Product, product_id) is None:
        raise NotFound("clients.product_not_found", "There is no such product.")


@dataclass(frozen=True, slots=True)
class Quote:
    rate_card_id: UUID
    base_price: Decimal
    price: Decimal
    priority_divisor: int | None
    rush_divisor: int | None
    rush_minimum_hours: int | None
    timezone: str


async def quote(
    ctx: RequestContext, client_id: UUID, product_id: UUID, tier: str, received_at: datetime
) -> Quote:
    held = await ctx.db.get(Client, client_id)
    if held is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    if not held.active:
        raise Conflict("clients.client_inactive", "That client is deactivated.")
    product = await ctx.db.get(Product, product_id)
    if product is None:
        raise NotFound("clients.product_not_found", "There is no such product.")
    if not product.active:
        raise Conflict("clients.product_inactive", "That product is deactivated.")
    day = local_date(received_at, zone(held.timezone))
    rows = await ctx.db.scalars(
        select(RateCard).where(
            RateCard.effective_from <= day,
            RateCard.client_id.in_([client_id]) | RateCard.client_id.is_(None),
            RateCard.product_id.in_([product_id]) | RateCard.product_id.is_(None),
        )
    )
    cards = [
        rules.Card(
            row.id,
            row.client_id,
            row.product_id,
            row.effective_from,
            row.amount,
            row.priority_surcharge,
            row.rush_surcharge,
        )
        for row in rows
    ]
    found = rules.rate_for(cards, client_id, product_id, day)
    if not isinstance(found, rules.Card):
        raise refused(found)
    return Quote(
        rate_card_id=found.id,
        base_price=found.amount,
        price=rules.price_for(found, rules.Tier(tier)),
        priority_divisor=held.priority_divisor,
        rush_divisor=held.rush_divisor,
        rush_minimum_hours=held.rush_minimum_hours,
        timezone=held.timezone,
    )
