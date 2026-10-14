from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Select, String, cast, func, literal, literal_column, or_, select, tuple_

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden, NotFound
from titlecrm.modules.company import staff_zone
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import present_detail, shape, visible_orders
from titlecrm.modules.orders.models import Order, OrderRating, OrderStage
from titlecrm.modules.orders.ratings import (
    FIGURES,
    figures_of,
    present_rating,
    quality_row,
    ranged,
    scores_of,
    settings_out,
    window,
)
from titlecrm.modules.orders.rules import CANCELED, SENT
from titlecrm.modules.orders.schemas import (
    ClientQuality,
    DepartmentQuality,
    OrderDetail,
    OrderFilter,
    OrderOut,
    PersonQuality,
    PersonRange,
    QualityRange,
    QualitySettingsOut,
    RatingEntry,
    RatingOut,
)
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


def _delivered(
    ctx: RequestContext,
    client_id: UUID | None,
    order_ids: Collection[UUID] | None,
    delivered_before: datetime | None,
    excluding: Select[tuple[UUID | None]] | None,
) -> Select[tuple[Order]]:
    query = visible_orders(ctx).where(Order.status_code == SENT, Order.delivered_at.is_not(None))
    if client_id is not None:
        query = query.where(Order.client_id == client_id)
    if order_ids is not None:
        query = query.where(Order.id.in_(order_ids))
    if delivered_before is not None:
        query = query.where(Order.delivered_at < delivered_before)
    if excluding is not None:
        query = query.where(Order.id.not_in(excluding))
    return query


async def delivered_orders(
    ctx: RequestContext,
    *,
    client_id: UUID | None = None,
    order_ids: Collection[UUID] | None = None,
    delivered_before: datetime | None = None,
    excluding: Select[tuple[UUID | None]] | None = None,
) -> list[DeliveredOrder]:
    query = _delivered(ctx, client_id, order_ids, delivered_before, excluding)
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


async def hold_delivered(ctx: RequestContext, order_ids: Collection[UUID]) -> set[UUID]:
    query = _delivered(ctx, None, order_ids, None, None).with_for_update(read=True, of=Order)
    return set(await ctx.db.scalars(query.with_only_columns(Order.id)))


async def delivered_order_count(
    ctx: RequestContext, *, excluding: Select[tuple[UUID | None]] | None = None
) -> int:
    query = _delivered(ctx, None, None, None, excluding)
    return await ctx.db.scalar(select(func.count()).select_from(query.subquery())) or 0


def visible_order_ids(ctx: RequestContext) -> Select[tuple[UUID]]:
    return visible_orders(ctx).with_only_columns(Order.id)


async def past_due_count(ctx: RequestContext) -> int:
    late = visible_orders(ctx).where(
        Order.status_code.not_in([literal_column(f"'{SENT}'"), literal_column(f"'{CANCELED}'")]),
        Order.paused_at.is_(None),
        Order.due_at < ctx.now,
    )
    return await ctx.db.scalar(select(func.count()).select_from(late.subquery())) or 0


def _scope(ctx: RequestContext, wanted: PersonRange | None = None) -> UUID | None:
    if "quality.view" in ctx.capabilities:
        return wanted.person_id if wanted is not None else None
    if ctx.user_id is None:
        raise Forbidden("permissions.missing", "This needs the quality.view permission.")
    if wanted is not None and wanted.person_id not in (None, ctx.user_id):
        raise Forbidden("permissions.missing", "This needs the quality.view permission.")
    return ctx.user_id


async def order_ratings(ctx: RequestContext, order_id: UUID) -> list[RatingOut]:
    ctx.require("orders.view")
    if await ctx.db.scalar(visible_orders(ctx).where(Order.id == order_id)) is None:
        raise NotFound("orders.not_found", "There is no such order.")
    query = select(OrderRating).where(OrderRating.order_id == order_id)
    if "quality.view" not in ctx.capabilities:
        query = query.where(
            or_(OrderRating.rated_id == ctx.user_id, OrderRating.rater_id == ctx.user_id)
        )
    rows = await ctx.db.scalars(query.order_by(OrderRating.stage))
    return [await present_rating(ctx, row) for row in rows]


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


async def quality_entries(ctx: RequestContext, wanted: PersonRange) -> list[RatingEntry]:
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
        query.order_by(OrderRating.rated_at.desc(), OrderRating.id.desc()).limit(wanted.limit)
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
            overall=row.overall,
            defect=row.defect,
            lowest_criterion=rules.lowest(scores_of(row)),
            note=row.note,
            rated_at=row.rated_at,
        )
        for row, number, client_id in rows.tuples()
    ]


@dataclass(frozen=True, slots=True)
class LateOrder:
    id: UUID
    number: str
    due_at: datetime


async def late_orders(ctx: RequestContext, since: datetime) -> list[LateOrder]:
    rows = await ctx.db.scalars(
        visible_orders(ctx)
        .where(
            Order.due_at < ctx.now,
            Order.due_at >= since,
            Order.paused_at.is_(None),
            Order.status_code.not_in([SENT, rules.CANCELED]),
        )
        .order_by(Order.due_at, Order.id)
    )
    return [LateOrder(row.id, row.number, row.due_at) for row in rows]
