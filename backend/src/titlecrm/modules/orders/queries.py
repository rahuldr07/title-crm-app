from collections import defaultdict
from uuid import UUID

from sqlalchemy import String, cast, literal, or_, select, tuple_

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.orders.loading import present_detail, shape, visible_orders
from titlecrm.modules.orders.models import Order, OrderStage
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
