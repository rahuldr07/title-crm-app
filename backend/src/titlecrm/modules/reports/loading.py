from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import Select, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import add_days, local_date, start_of_day, zone
from titlecrm.modules.clients.models import Client
from titlecrm.modules.company import staff_zone
from titlecrm.modules.orders import CANCELED, SENT, Stage, visible_order_ids
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.reports import rules
from titlecrm.modules.reports.schemas import ClientVolume
from titlecrm.modules.staff.models import (
    Department,
    EmploymentStatus,
    StaffDepartment,
    StaffMember,
)

STAGE_ORDER = list(Stage)


@dataclass(frozen=True, slots=True)
class Windows:
    today_start: datetime
    tomorrow_start: datetime
    week_start: datetime
    thirty_days_ago: datetime


@dataclass(frozen=True, slots=True)
class PipelineDepartment:
    id: UUID
    code: str
    name: str
    people: int


@dataclass(frozen=True, slots=True)
class OpenOrder:
    id: UUID
    status: str
    received_at: datetime
    due_at: datetime
    paused_at: datetime | None
    paused_working_seconds: int
    deadline_zone: str
    fee: Decimal
    current_stage: Stage | None


async def windows(ctx: RequestContext) -> Windows:
    tz = zone(await staff_zone(ctx))
    today = local_date(ctx.now, tz)
    return Windows(
        start_of_day(today, tz),
        start_of_day(today + timedelta(days=1), tz),
        start_of_day(rules.week_start(today), tz),
        add_days(ctx.now, -rules.WINDOW_DAYS, tz),
    )


async def visible(ctx: RequestContext) -> Select[tuple[Order]]:
    return select(Order).where(Order.id.in_(await visible_order_ids(ctx)))


def live(query: Select[tuple[Order]]) -> Select[tuple[Order]]:
    return query.where(Order.status_code.not_in([SENT, CANCELED]))


async def open_orders(ctx: RequestContext) -> list[OpenOrder]:
    rows = list(await ctx.db.scalars(live(await visible(ctx)).order_by(Order.due_at, Order.id)))
    stages: dict[UUID, dict[Stage, bool]] = {}
    found = await ctx.db.execute(
        select(OrderStage.order_id, OrderStage.stage, OrderStage.status).where(
            OrderStage.order_id.in_([row.id for row in rows])
        )
    )
    for order_id, stage, status in found.tuples():
        stages.setdefault(order_id, {})[stage] = status.value == "finished"
    return [
        OpenOrder(
            row.id,
            row.status_code,
            row.received_at,
            row.due_at,
            row.paused_at,
            row.paused_working_seconds,
            row.deadline_zone,
            row.fee,
            next(
                (s for s in STAGE_ORDER if not stages.get(row.id, {}).get(s, True)),
                None,
            ),
        )
        for row in rows
    ]


async def pipeline_departments(ctx: RequestContext) -> list[PipelineDepartment]:
    people = (
        select(StaffDepartment.department_id, func.count().label("people"))
        .join(
            StaffMember,
            (StaffMember.tenant_id == StaffDepartment.tenant_id)
            & (StaffMember.id == StaffDepartment.staff_member_id),
        )
        .where(StaffMember.employment_status != EmploymentStatus.LEFT)
        .group_by(StaffDepartment.department_id)
        .subquery()
    )
    rows = await ctx.db.execute(
        select(Department.id, Department.code, Department.name, people.c.people)
        .outerjoin(people, people.c.department_id == Department.id)
        .where(Department.retired_at.is_(None), Department.pipeline_position.is_not(None))
        .order_by(Department.pipeline_position)
    )
    return [PipelineDepartment(i, code, name, held or 0) for i, code, name, held in rows.tuples()]


async def top_clients(
    ctx: RequestContext, since: datetime, priced: bool, limit: int = 5
) -> list[ClientVolume]:
    orders = func.count().label("orders")
    revenue = func.coalesce(func.sum(Order.fee), 0).label("revenue")
    rows = await ctx.db.execute(
        select(Client.id, Client.code, Client.name, orders, revenue)
        .join(Order, (Order.tenant_id == Client.tenant_id) & (Order.client_id == Client.id))
        .where(
            Order.id.in_(await visible_order_ids(ctx)),
            Order.received_at >= since,
            Order.status_code != CANCELED,
        )
        .group_by(Client.id, Client.code, Client.name)
        .order_by(*([orders.desc(), revenue.desc()] if priced else [orders.desc()]), Client.code)
        .limit(limit)
    )
    return [
        ClientVolume(
            client_id=i, code=code, name=name, orders=n, revenue=Decimal(total) if priced else None
        )
        for i, code, name, n, total in rows.tuples()
    ]
