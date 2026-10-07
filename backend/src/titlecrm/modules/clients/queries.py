from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound, refused
from titlecrm.modules.clients import rules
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


async def clients(ctx: RequestContext, wanted: ClientFilter) -> list[ClientOut]:
    ctx.require("clients.view")
    query = select(Client)
    if wanted.active is not None:
        query = query.where(Client.active == wanted.active)
    rows = await ctx.db.scalars(query.order_by(Client.code, Client.id))
    return [ClientOut.model_validate(row) for row in rows]


async def client(ctx: RequestContext, client_id: UUID) -> ClientOut:
    ctx.require("clients.view")
    found = await ctx.db.get(Client, client_id)
    if found is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    return ClientOut.model_validate(found)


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
        query.order_by(RateCard.effective_from.desc(), RateCard.created_at, RateCard.id)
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
