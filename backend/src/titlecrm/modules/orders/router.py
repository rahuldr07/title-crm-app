from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.orders import queries, service
from titlecrm.modules.orders.schemas import (
    OrderCancel,
    OrderCreate,
    OrderDetail,
    OrderFilter,
    OrderMove,
    OrderOut,
    OrderReopen,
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
