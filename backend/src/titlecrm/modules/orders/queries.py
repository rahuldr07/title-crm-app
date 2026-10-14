from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Select, String, cast, literal, or_, select, tuple_

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.orders.loading import present_detail, shape, visible_orders
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.orders.rules import SENT
from titlecrm.modules.orders.schemas import OrderDetail, OrderFilter, OrderOut
from titlecrm.modules.sla import load_calendar


def _like(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


async def orders(ctx: RequestContext, wanted: OrderFilter) -> list[OrderOut]:
    ctx.require("orders.view")
    query = visible_orders(ctx)
    if wanted.status is not None:
        query = query.where(Order.status_code == wanted.status)
    if wanted.client_id is not None:
        query = query.where(Order.client_id == wanted.client_id)
    if wanted.q is not None:
        pattern = _like(wanted.q)
        query = query.where(
            or_(
                Order.number.ilike(pattern, escape="\\"),
                Order.client_file_number.ilike(pattern, escape="\\"),
                Order.property_street.ilike(pattern, escape="\\"),
                Order.property_city.ilike(pattern, escape="\\"),
                cast(Order.property_zip, String).ilike(pattern, escape="\\"),
            )
        )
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
    held: dict[UUID, list[OrderStage]] = defaultdict(list)
    for stage in await ctx.db.scalars(
        select(OrderStage).where(OrderStage.order_id.in_([row.id for row in rows]))
    ):
        held[stage.order_id].append(stage)
    calendar = await load_calendar(ctx)
    return [shape(ctx, row, held[row.id], calendar) for row in rows]


async def order(ctx: RequestContext, order_id: UUID) -> OrderDetail:
    ctx.require("orders.view")
    found = await ctx.db.scalar(visible_orders(ctx).where(Order.id == order_id))
    if found is None:
        raise NotFound("orders.not_found", "There is no such order.")
    return await present_detail(ctx, found)


@dataclass(frozen=True, slots=True)
class DeliveredOrder:
    id: UUID
    number: str
    client_id: UUID
    client_file_number: str | None
    property_street: str
    property_city: str
    property_state: str
    delivered_at: datetime
    fee: Decimal


async def delivered_orders(
    ctx: RequestContext,
    *,
    client_id: UUID | None = None,
    order_ids: Collection[UUID] | None = None,
    delivered_before: datetime | None = None,
    excluding: Select[tuple[UUID | None]] | None = None,
) -> list[DeliveredOrder]:
    query = visible_orders(ctx).where(Order.status_code == SENT, Order.delivered_at.is_not(None))
    if client_id is not None:
        query = query.where(Order.client_id == client_id)
    if order_ids is not None:
        query = query.where(Order.id.in_(order_ids))
    if delivered_before is not None:
        query = query.where(Order.delivered_at < delivered_before)
    if excluding is not None:
        query = query.where(Order.id.not_in(excluding))
    rows = await ctx.db.scalars(query.order_by(Order.delivered_at, Order.id))
    return [
        DeliveredOrder(
            row.id,
            row.number,
            row.client_id,
            row.client_file_number,
            row.property_street,
            row.property_city,
            row.property_state,
            row.delivered_at,
            row.fee,
        )
        for row in rows
        if row.delivered_at is not None
    ]
