from datetime import date

from sqlalchemy import exists, func, or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.clients.models import Client, RateCard
from titlecrm.modules.company.models import Calendar, CompanySettings, Holiday
from titlecrm.modules.permissions.models import Role, RoleMember
from titlecrm.modules.reports.schemas import SetupStepOut
from titlecrm.modules.sla.models import PromiseRule
from titlecrm.modules.staff.models import Department, StaffDepartment, StaffMember
from titlecrm.modules.tenants.models import Tenant

WORKING = ("active", "on_notice")


def step(key: str, count: int, missing: list[str]) -> SetupStepOut:
    return SetupStepOut(key=key, done=not missing, count=count, missing=missing)


async def setup_steps(ctx: RequestContext) -> list[SetupStepOut]:
    ctx.require("company.manage")
    return [
        await _profile(ctx),
        await _departments(ctx),
        await _clients(ctx),
        await _staff(ctx),
        await _roles(ctx),
        await _sla(ctx),
        await _holidays(ctx),
    ]


async def _profile(ctx: RequestContext) -> SetupStepOut:
    name = await ctx.db.scalar(select(Tenant.name).where(Tenant.id == ctx.tenant_id))
    state = await ctx.db.scalar(select(CompanySettings.home_state))
    missing = [
        label
        for label, value in (("company name", name), ("home state", state))
        if not (value or "").strip()
    ]
    return step("profile", 2 - len(missing), missing)


async def _departments(ctx: RequestContext) -> SetupStepOut:
    staffed = (
        select(StaffDepartment.id)
        .join(StaffMember, StaffMember.id == StaffDepartment.staff_member_id)
        .where(
            StaffDepartment.department_id == Department.id,
            StaffMember.employment_status.in_(WORKING),
        )
    )
    rows = (
        await ctx.db.execute(
            select(Department.name, exists(staffed))
            .where(Department.retired_at.is_(None), Department.pipeline_position.is_not(None))
            .order_by(Department.pipeline_position)
        )
    ).all()
    return step("depts", len(rows), [name for name, has in rows if not has])


async def _clients(ctx: RequestContext) -> SetupStepOut:
    fallback = await ctx.db.scalar(select(exists().where(RateCard.client_id.is_(None))))
    own = select(RateCard.id).where(RateCard.client_id == Client.id)
    rows = (
        await ctx.db.execute(
            select(Client.name, exists(own)).where(Client.active).order_by(Client.name)
        )
    ).all()
    missing = [] if fallback else [name for name, priced in rows if not priced]
    return step("clients", len(rows), missing)


async def _staff(ctx: RequestContext) -> SetupStepOut:
    rows = (
        await ctx.db.execute(
            select(StaffMember.full_name, StaffMember.account_id)
            .where(StaffMember.employment_status.in_(WORKING), StaffMember.work_email.is_not(None))
            .order_by(StaffMember.full_name)
        )
    ).all()
    invited = [name for name, account in rows if account is not None]
    return step("staff", len(invited), [name for name, account in rows if account is None])


async def _roles(ctx: RequestContext) -> SetupStepOut:
    held = (
        select(RoleMember.id)
        .join(Account, Account.id == RoleMember.account_id)
        .where(
            RoleMember.role_id == Role.id,
            Account.status != AccountStatus.DISABLED,
            or_(RoleMember.ends_at.is_(None), RoleMember.ends_at > func.now()),
        )
    )
    rows = (await ctx.db.execute(select(Role.name, exists(held)).order_by(Role.name))).all()
    return step("roles", len(rows), [name for name, has in rows if not has])


async def _sla(ctx: RequestContext) -> SetupStepOut:
    rules = list(
        await ctx.db.scalars(select(PromiseRule.id).where(PromiseRule.removed_at.is_(None)))
    )
    return step("sla", len(rules), [] if rules else ["client promise rules"])


async def _holidays(ctx: RequestContext) -> SetupStepOut:
    zones = (
        await ctx.db.execute(select(CompanySettings.staff_tz, CompanySettings.client_tz))
    ).first()
    staff_tz, client_tz = zones if zones is not None else (None, None)
    years = {
        Calendar.STAFF: local_date(ctx.now, zone(staff_tz or "Asia/Kolkata")).year,
        Calendar.CLIENT: local_date(ctx.now, zone(client_tz or "America/New_York")).year,
    }
    rows = [
        calendar
        for calendar, day in await ctx.db.execute(
            select(Holiday.calendar, Holiday.day).where(
                Holiday.removed_at.is_(None),
                Holiday.day >= date(min(years.values()), 1, 1),
                Holiday.day <= date(max(years.values()), 12, 31),
            )
        )
        if day.year == years[calendar]
    ]
    missing = [f"{calendar.value} holidays" for calendar in Calendar if calendar not in rows]
    return step("holidays", len(rows), missing)
