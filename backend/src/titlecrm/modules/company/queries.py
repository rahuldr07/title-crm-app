from dataclasses import dataclass
from datetime import date

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict
from titlecrm.modules.auth import seats_in_use
from titlecrm.modules.company.models import Calendar, CompanySettings, Holiday, OrderStatus
from titlecrm.modules.company.schemas import CompanyOut, HolidayFilter, HolidayOut, StatusOut
from titlecrm.modules.tenants import current_workspace


async def company(ctx: RequestContext) -> CompanyOut:
    ctx.require("company.view")
    return await _profile(ctx)


async def _profile(ctx: RequestContext) -> CompanyOut:
    tenant = await current_workspace(ctx)
    found = await ctx.db.scalar(select(CompanySettings))
    if found is None:
        raise Conflict("company.settings_missing", "This company has no settings row yet.")
    return CompanyOut(
        id=tenant.id,
        name=tenant.name,
        slug=tenant.slug,
        status=tenant.status,
        plan=tenant.plan,
        seats=tenant.seats,
        seats_used=await seats_in_use(ctx),
        home_state=found.home_state,
        staff_tz=found.staff_tz,
        client_tz=found.client_tz,
        date_format=found.date_format,
    )


async def holidays(ctx: RequestContext, wanted: HolidayFilter) -> list[HolidayOut]:
    ctx.require("company.view")
    query = select(Holiday).where(
        Holiday.removed_at.is_(None),
        Holiday.day >= date(wanted.year, 1, 1),
        Holiday.day <= date(wanted.year, 12, 31),
    )
    if wanted.calendar is not None:
        query = query.where(Holiday.calendar == wanted.calendar)
    rows = await ctx.db.scalars(query.order_by(Holiday.day, Holiday.calendar))
    return [HolidayOut.model_validate(row) for row in rows]


async def statuses(ctx: RequestContext) -> list[StatusOut]:
    ctx.require("settings.workflow.view")
    rows = await ctx.db.scalars(select(OrderStatus).order_by(OrderStatus.position, OrderStatus.id))
    return [StatusOut.model_validate(row) for row in rows]


@dataclass(frozen=True, slots=True)
class WorkflowStatus:
    code: str
    kind: str
    position: int
    pauses_clock: bool
    needs_reason: bool
    is_locked: bool
    name: str
    waiting_on: str | None
    retired: bool


async def workflow_statuses(ctx: RequestContext) -> list[WorkflowStatus]:
    rows = await ctx.db.scalars(select(OrderStatus).order_by(OrderStatus.position, OrderStatus.id))
    return [
        WorkflowStatus(
            row.code,
            row.kind.value,
            row.position,
            row.pauses_clock,
            row.needs_reason,
            row.is_locked,
            row.name,
            None if row.waiting_on is None else row.waiting_on.value,
            row.retired_at is not None,
        )
        for row in rows
    ]


DEFAULT_CLIENT_ZONE = "America/New_York"
DEFAULT_STAFF_ZONE = "Asia/Kolkata"


@dataclass(frozen=True, slots=True)
class ClientCalendar:
    zone: str
    holidays: frozenset[date]


async def client_calendar(ctx: RequestContext) -> ClientCalendar:
    found = await ctx.db.scalar(select(CompanySettings))
    days = await ctx.db.scalars(
        select(Holiday.day).where(Holiday.removed_at.is_(None), Holiday.calendar == Calendar.CLIENT)
    )
    return ClientCalendar(
        found.client_tz if found is not None else DEFAULT_CLIENT_ZONE, frozenset(days)
    )


async def intake_paused(ctx: RequestContext) -> bool:
    return bool(await ctx.db.scalar(select(CompanySettings.intake_automatic_paused)))


async def staff_zone(ctx: RequestContext) -> str:
    found = await ctx.db.scalar(select(CompanySettings.staff_tz))
    return found if found is not None else DEFAULT_STAFF_ZONE


async def staff_holidays(ctx: RequestContext, first: date, last: date) -> frozenset[date]:
    days = await ctx.db.scalars(
        select(Holiday.day).where(
            Holiday.removed_at.is_(None),
            Holiday.calendar == Calendar.STAFF,
            Holiday.day >= first,
            Holiday.day <= last,
        )
    )
    return frozenset(days)
