from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.clients import queries, service
from titlecrm.modules.clients.schemas import (
    ClientCreate,
    ClientFilter,
    ClientOut,
    ClientUpdate,
    ProductCreate,
    ProductFilter,
    ProductOut,
    ProductUpdate,
    RateCardCreate,
    RateCardFilter,
    RateCardOut,
    RateCardUpdate,
    RateLookup,
    RateOut,
)

clients_router = APIRouter(prefix="/api/clients", tags=["clients"])
products_router = APIRouter(prefix="/api/products", tags=["clients"])
rates_router = APIRouter(prefix="/api/rate-cards", tags=["clients"])


@clients_router.get("")
async def list_clients(
    wanted: Annotated[ClientFilter, fastapi.Query()], ctx: Query
) -> list[ClientOut]:
    return await queries.clients(ctx, wanted)


@clients_router.post("/add", status_code=201)
async def create_client(body: ClientCreate, ctx: Command) -> ClientOut:
    return await service.create_client(ctx, body)


@clients_router.get("/{client_id:uuid}")
async def get_client(client_id: UUID, ctx: Query) -> ClientOut:
    return await queries.client(ctx, client_id)


@clients_router.post("/{client_id:uuid}/change")
async def change_client(client_id: UUID, body: ClientUpdate, ctx: Command) -> ClientOut:
    return await service.change_client(ctx, client_id, body)


@clients_router.post("/{client_id:uuid}/deactivate")
async def deactivate_client(client_id: UUID, ctx: Command) -> ClientOut:
    return await service.set_client_active(ctx, client_id, False)


@clients_router.post("/{client_id:uuid}/activate")
async def activate_client(client_id: UUID, ctx: Command) -> ClientOut:
    return await service.set_client_active(ctx, client_id, True)


@clients_router.post("/{client_id:uuid}/remove", status_code=204)
async def remove_client(client_id: UUID, ctx: Command) -> None:
    await service.remove_client(ctx, client_id)


@products_router.get("")
async def list_products(
    wanted: Annotated[ProductFilter, fastapi.Query()], ctx: Query
) -> list[ProductOut]:
    return await queries.products(ctx, wanted)


@products_router.post("/add", status_code=201)
async def create_product(body: ProductCreate, ctx: Command) -> ProductOut:
    return await service.create_product(ctx, body)


@products_router.get("/{product_id:uuid}")
async def get_product(product_id: UUID, ctx: Query) -> ProductOut:
    return await queries.product(ctx, product_id)


@products_router.post("/{product_id:uuid}/change")
async def change_product(product_id: UUID, body: ProductUpdate, ctx: Command) -> ProductOut:
    return await service.change_product(ctx, product_id, body)


@products_router.post("/{product_id:uuid}/deactivate")
async def deactivate_product(product_id: UUID, ctx: Command) -> ProductOut:
    return await service.set_product_active(ctx, product_id, False)


@products_router.post("/{product_id:uuid}/activate")
async def activate_product(product_id: UUID, ctx: Command) -> ProductOut:
    return await service.set_product_active(ctx, product_id, True)


@rates_router.get("")
async def list_rate_cards(
    wanted: Annotated[RateCardFilter, fastapi.Query()], ctx: Query
) -> list[RateCardOut]:
    return await queries.rate_cards(ctx, wanted)


@rates_router.post("/add", status_code=201)
async def create_rate_card(body: RateCardCreate, ctx: Command) -> RateCardOut:
    return await service.create_rate_card(ctx, body)


@rates_router.get("/lookup")
async def rate_for(wanted: Annotated[RateLookup, fastapi.Query()], ctx: Query) -> RateOut:
    return await queries.rate_for(ctx, wanted)


@rates_router.post("/{card_id:uuid}/change")
async def change_rate_card(card_id: UUID, body: RateCardUpdate, ctx: Command) -> RateCardOut:
    return await service.change_rate_card(ctx, card_id, body)


@rates_router.post("/{card_id:uuid}/remove", status_code=204)
async def remove_rate_card(card_id: UUID, ctx: Command) -> None:
    await service.remove_rate_card(ctx, card_id)
