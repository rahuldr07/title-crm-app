from collections.abc import Collection
from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.staff.loading import (
    department_rows,
    events_of,
    get_member,
    listing,
    one,
    pay_out,
    shape,
)
from titlecrm.modules.staff.models import StaffDepartment, StaffMember, StaffPay
from titlecrm.modules.staff.rules import EmploymentStatus
from titlecrm.modules.staff.schemas import DepartmentOut, EventOut, PayOut, StaffFilter, StaffOut


def _like(text: str) -> str:
    escaped = text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return f"%{escaped}%"


async def staff(ctx: RequestContext, wanted: StaffFilter) -> list[StaffOut]:
    ctx.require("people.view")
    query = listing()
    if wanted.status is not None:
        query = query.where(StaffMember.employment_status == wanted.status)
    elif not wanted.include_left:
        query = query.where(StaffMember.employment_status != EmploymentStatus.LEFT)
    if wanted.department_id is not None:
        query = query.where(
            StaffMember.id.in_(
                select(StaffDepartment.staff_member_id).where(
                    StaffDepartment.department_id == wanted.department_id
                )
            )
        )
    if wanted.q is not None:
        pattern = _like(wanted.q)
        query = query.where(
            or_(
                StaffMember.full_name.ilike(pattern, escape="\\"),
                StaffMember.work_email.ilike(pattern, escape="\\"),
                StaffMember.employee_code.ilike(pattern, escape="\\"),
            )
        )
    rows = list(await ctx.db.scalars(query))
    return await shape(ctx, rows)


async def person(ctx: RequestContext, member: UUID) -> StaffOut:
    ctx.require("people.view")
    return await one(ctx, await get_member(ctx, member))


async def history(ctx: RequestContext, member: UUID) -> list[EventOut]:
    ctx.require("people.view")
    await get_member(ctx, member)
    return await events_of(ctx, member)


async def pay(ctx: RequestContext, member: UUID) -> PayOut:
    ctx.require("people.pay.view")
    await get_member(ctx, member)
    row = await ctx.db.scalar(select(StaffPay).where(StaffPay.staff_member_id == member))
    return pay_out(member, row)


async def departments(ctx: RequestContext) -> list[DepartmentOut]:
    ctx.require("departments.view")
    return await department_rows(ctx)


async def department(ctx: RequestContext, department_id: UUID) -> DepartmentOut:
    ctx.require("departments.view")
    found = await department_rows(ctx, department_id)
    if not found:
        raise NotFound("departments.not_found", "There is no such department.")
    return found[0]


@dataclass(frozen=True, slots=True)
class Colleague:
    id: UUID
    full_name: str
    account_id: UUID | None
    status: str
    department_ids: frozenset[UUID]


async def colleagues(ctx: RequestContext, ids: Collection[UUID] | None = None) -> list[Colleague]:
    query = select(StaffMember)
    if ids is not None:
        query = query.where(StaffMember.id.in_(ids))
    members = list(await ctx.db.scalars(query.order_by(StaffMember.full_name, StaffMember.id)))
    links: dict[UUID, set[UUID]] = {}
    if members:
        rows = await ctx.db.execute(
            select(StaffDepartment.staff_member_id, StaffDepartment.department_id).where(
                StaffDepartment.staff_member_id.in_([m.id for m in members])
            )
        )
        for member, department in rows:
            links.setdefault(member, set()).add(department)
    return [
        Colleague(
            m.id,
            m.full_name,
            m.account_id,
            m.employment_status.value,
            frozenset(links.get(m.id, ())),
        )
        for m in members
    ]


async def member_of_account(ctx: RequestContext, account: UUID) -> UUID | None:
    return await ctx.db.scalar(select(StaffMember.id).where(StaffMember.account_id == account))


async def members_in_departments(ctx: RequestContext, departments: Collection[UUID]) -> list[UUID]:
    rows = await ctx.db.scalars(
        select(StaffDepartment.staff_member_id)
        .where(StaffDepartment.department_id.in_(departments))
        .distinct()
    )
    return list(rows)
