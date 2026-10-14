from dataclasses import dataclass, replace
from datetime import UTC, date, datetime
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

from sqlalchemy.ext.asyncio import AsyncEngine

from tests.permissions.conftest import company, held, join_department, join_role, person
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.modules.attendance import service
from titlecrm.modules.attendance.schemas import PatternSet, ShiftCreate
from titlecrm.modules.company.models import Calendar, Holiday
from titlecrm.modules.permissions.models import BuiltinRole
from titlecrm.modules.staff.models import Department, StaffDepartment, StaffMember
from titlecrm.modules.staff.rules import Origin

IST = ZoneInfo("Asia/Kolkata")
MONDAY = date(2026, 10, 5)


def moment(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=IST).astimezone(UTC)


@dataclass(frozen=True)
class Someone:
    account: UUID
    member: UUID
    capabilities: frozenset[str]


async def department(engine: AsyncEngine, tenant: UUID) -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Department(id=made, tenant_id=tenant, code=f"d_{made.hex[:12]}", name=made.hex))
    return made


async def hire(
    engine: AsyncEngine,
    tenant: UUID,
    role: BuiltinRole = BuiltinRole.STAFF,
    departments: tuple[UUID, ...] = (),
) -> Someone:
    account = await person(engine, tenant)
    await join_role(engine, tenant, account, role)
    member = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(
            StaffMember(
                id=member,
                tenant_id=tenant,
                account_id=account,
                full_name=f"Person {member.hex[:6]}",
                origin=Origin.ADDED,
                joined_on=date(2024, 1, 1),
            )
        )
        await ctx.db.flush()
        for dep in departments:
            ctx.db.add(StaffDepartment(tenant_id=tenant, staff_member_id=member, department_id=dep))
    for dep in departments:
        await join_department(engine, tenant, account, dep)
    return Someone(account, member, await held(engine, tenant, account))


def acting(
    tenant: UUID, who: Someone, now: datetime, extra: frozenset[str] = frozenset()
) -> RequestContext:
    return replace(
        company(tenant, who.account),
        capabilities=who.capabilities | extra,
        now=now,
    )


async def shift(
    engine: AsyncEngine,
    tenant: UUID,
    admin: Someone,
    spec: tuple[str, str, int] = ("us", "15:30", 540),
) -> UUID:
    code, starts, minutes = spec
    async with transaction(engine, acting(tenant, admin, moment(MONDAY, 1))) as ctx:
        made = await service.create_shift(
            ctx,
            ShiftCreate(code=code, name=code.title(), starts_at=starts, duration_minutes=minutes),
        )
    return made.id


async def roster(
    engine: AsyncEngine, tenant: UUID, admin: Someone, who: Someone, shift_id: UUID
) -> None:
    async with transaction(engine, acting(tenant, admin, moment(MONDAY, 1))) as ctx:
        await service.set_pattern(
            ctx, PatternSet(staff_member_id=who.member, days=dict.fromkeys(range(1, 6), shift_id))
        )


async def holiday(engine: AsyncEngine, tenant: UUID, day: date) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Holiday(tenant_id=tenant, day=day, name="Holi", calendar=Calendar.STAFF))
