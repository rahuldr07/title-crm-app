from uuid import UUID

from sqlalchemy import update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound
from titlecrm.modules.company.models import CompanySettings, Holiday, OrderStatus, StatusKind
from titlecrm.modules.company.queries import _profile
from titlecrm.modules.company.schemas import (
    CompanyOut,
    CompanyUpdate,
    HolidayCreate,
    HolidayOut,
    StatusOut,
    StatusUpdate,
)


async def change_company(ctx: RequestContext, body: CompanyUpdate) -> CompanyOut:
    ctx.require("company.manage")
    await ctx.set_command("company.change")
    changes = body.model_dump(exclude_none=True, mode="json")
    if changes:
        await ctx.db.execute(update(CompanySettings).values(**changes))
    return await _profile(ctx)


async def add_holiday(ctx: RequestContext, body: HolidayCreate) -> HolidayOut:
    ctx.require("company.manage")
    await ctx.set_command("company.add_holiday")
    made = await ctx.db.scalar(
        insert(Holiday)
        .values(tenant_id=ctx.tenant_id, day=body.day, name=body.name, calendar=body.calendar)
        .on_conflict_do_nothing(
            index_elements=["tenant_id", "calendar", "day"],
            index_where=Holiday.removed_at.is_(None),
        )
        .returning(Holiday)
    )
    if made is None:
        raise Conflict("company.holiday_exists", "That day is already a holiday in this calendar.")
    return HolidayOut.model_validate(made)


async def remove_holiday(ctx: RequestContext, holiday: UUID) -> None:
    ctx.require("company.manage")
    await ctx.set_command("company.remove_holiday")
    gone = await ctx.db.scalar(
        update(Holiday)
        .where(Holiday.id == holiday, Holiday.removed_at.is_(None))
        .values(removed_at=ctx.now)
        .returning(Holiday.id)
    )
    if gone is None:
        raise NotFound("company.holiday_not_found", "There is no such holiday.")


def _check_flags(found: OrderStatus, changes: dict[str, object]) -> None:
    flips = {
        name
        for name in ("pauses_clock", "needs_reason")
        if name in changes and changes[name] != getattr(found, name)
    }
    if flips and (found.is_locked or found.kind is StatusKind.TERMINAL):
        raise Invalid(
            "company.status_locked",
            f"{found.name} is a closing status; its pause and reason flags cannot change.",
        )
    if changes.get("pauses_clock") and found.kind is StatusKind.MAIN:
        raise Invalid(
            "company.main_status_cannot_pause",
            f"{found.name} is a main status; only an exception status can pause the clock.",
        )


async def change_status(ctx: RequestContext, status_id: UUID, body: StatusUpdate) -> StatusOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("company.change_status")
    found = await ctx.db.get(OrderStatus, status_id)
    if found is None:
        raise NotFound("company.status_not_found", "There is no such status.")
    changes = body.model_dump(exclude_none=True)
    _check_flags(found, changes)
    for name, value in changes.items():
        setattr(found, name, value)
    await ctx.db.flush()
    return StatusOut.model_validate(found)
