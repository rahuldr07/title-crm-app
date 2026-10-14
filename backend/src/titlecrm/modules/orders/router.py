from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.orders import queries, service
from titlecrm.modules.orders.schemas import (
    ClientQuality,
    DepartmentQuality,
    OrderCancel,
    OrderCreate,
    OrderDetail,
    OrderFilter,
    OrderMove,
    OrderOut,
    OrderReopen,
    PersonQuality,
    PersonRange,
    QualityRange,
    QualitySettingsOut,
    QualitySettingsUpdate,
    RatingCreate,
    RatingEntry,
    RatingOut,
)

router = APIRouter(prefix="/api/orders", tags=["orders"])


@router.get("")
async def list_orders(
    wanted: Annotated[OrderFilter, fastapi.Query()], ctx: Query
) -> list[OrderOut]:
    return await queries.orders(ctx, wanted)


@router.post("/add", status_code=201)
async def create_order(body: OrderCreate, ctx: Command) -> OrderDetail:
    return await service.create_order(ctx, body)


@router.get("/{order_id:uuid}")
async def get_order(order_id: UUID, ctx: Query) -> OrderDetail:
    return await queries.order(ctx, order_id)


@router.post("/{order_id:uuid}/move")
async def move_order(order_id: UUID, body: OrderMove, ctx: Command) -> OrderOut:
    return await service.move_order(ctx, order_id, body)


@router.post("/{order_id:uuid}/cancel")
async def cancel_order(order_id: UUID, body: OrderCancel, ctx: Command) -> OrderOut:
    return await service.cancel_order(ctx, order_id, body)


@router.post("/{order_id:uuid}/reopen")
async def reopen_order(order_id: UUID, body: OrderReopen, ctx: Command) -> OrderOut:
    return await service.reopen_order(ctx, order_id, body)


@router.get("/{order_id:uuid}/ratings")
async def order_ratings(order_id: UUID, ctx: Query) -> list[RatingOut]:
    return await queries.order_ratings(ctx, order_id)


@router.post("/{order_id:uuid}/ratings/rate")
async def rate_order(order_id: UUID, body: RatingCreate, ctx: Command) -> RatingOut:
    return await service.rate_order(ctx, order_id, body)


quality_router = APIRouter(prefix="/api/quality", tags=["quality"])


@quality_router.get("/settings")
async def quality_settings(ctx: Query) -> QualitySettingsOut:
    return await queries.quality_settings(ctx)


@quality_router.post("/settings/change")
async def change_quality_settings(body: QualitySettingsUpdate, ctx: Command) -> QualitySettingsOut:
    return await service.change_quality_settings(ctx, body)


@quality_router.get("/people")
async def quality_by_person(
    wanted: Annotated[PersonRange, fastapi.Query()], ctx: Query
) -> list[PersonQuality]:
    return await queries.quality_by_person(ctx, wanted)


@quality_router.get("/departments")
async def quality_by_department(
    wanted: Annotated[QualityRange, fastapi.Query()], ctx: Query
) -> list[DepartmentQuality]:
    return await queries.quality_by_department(ctx, wanted)


@quality_router.get("/clients")
async def quality_by_client(
    wanted: Annotated[QualityRange, fastapi.Query()], ctx: Query
) -> list[ClientQuality]:
    return await queries.quality_by_client(ctx, wanted)


@quality_router.get("/entries")
async def quality_entries(
    wanted: Annotated[PersonRange, fastapi.Query()], ctx: Query
) -> list[RatingEntry]:
    return await queries.quality_entries(ctx, wanted)
