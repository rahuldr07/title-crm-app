from datetime import date
from uuid import UUID

from sqlalchemy import Select, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
from titlecrm.modules.auth import (
    account_statuses,
)
from titlecrm.modules.permissions import (
    roles_of,
)
from titlecrm.modules.staff.models import (
    Department,
    StaffCtcHistory,
    StaffDepartment,
    StaffEvent,
    StaffMember,
    StaffPay,
)
from titlecrm.modules.staff.rules import EmploymentStatus, PayField
from titlecrm.modules.staff.schemas import CtcEntryOut, DepartmentOut, EventOut, PayOut, StaffOut

COLUMN = {
    PayField.PAN: "pan",
    PayField.AADHAAR: "aadhaar",
    PayField.UAN: "uan",
    PayField.ESIC_NUMBER: "esic_number",
    PayField.BANK_ACCOUNT: "bank_account",
}
MISSING = "There is no such person here."


async def lock_member(ctx: RequestContext, member: UUID) -> StaffMember:
    found = await ctx.db.scalar(
        select(StaffMember)
        .where(StaffMember.id == member)
        .with_for_update(key_share=True, of=StaffMember)
    )
    if found is None:
        raise NotFound("staff.not_found", MISSING)
    return found


async def get_member(ctx: RequestContext, member: UUID) -> StaffMember:
    found = await ctx.db.get(StaffMember, member)
    if found is None:
        raise NotFound("staff.not_found", MISSING)
    return found


async def shape(ctx: RequestContext, members: list[StaffMember]) -> list[StaffOut]:
    ids = [member.id for member in members]
    links = (
        await ctx.db.execute(
            select(StaffDepartment.staff_member_id, StaffDepartment.department_id)
            .join(
                Department,
                (Department.id == StaffDepartment.department_id) & Department.retired_at.is_(None),
            )
            .where(StaffDepartment.staff_member_id.in_(ids))
            .order_by(Department.pipeline_position.nulls_last(), Department.name, Department.id)
        )
    ).all()
    departments: dict[UUID, list[UUID]] = {}
    for member, department in links:
        departments.setdefault(member, []).append(department)
    accounts = [member.account_id for member in members if member.account_id is not None]
    statuses = await account_statuses(ctx, accounts) if accounts else {}
    roles = await roles_of(ctx, accounts) if accounts else {}
    manager = "people.manage" in ctx.capabilities

    def personal[T](member: StaffMember, value: T) -> T | None:
        return (
            value if manager or (member.account_id and member.account_id == ctx.user_id) else None
        )

    return [
        StaffOut(
            id=member.id,
            full_name=member.full_name,
            work_email=member.work_email,
            employee_code=member.employee_code,
            employment_status=member.employment_status,
            origin=member.origin,
            account_id=member.account_id,
            account_status=statuses.get(member.account_id) if member.account_id else None,
            role_id=roles.get(member.account_id) if member.account_id else None,
            department_ids=departments.get(member.id, []),
            phone_e164=personal(member, member.phone_e164),
            personal_email=personal(member, member.personal_email),
            address_note=personal(member, member.address_note),
            emergency_contact_name=personal(member, member.emergency_contact_name),
            emergency_contact_relation=personal(member, member.emergency_contact_relation),
            emergency_contact_phone_e164=personal(member, member.emergency_contact_phone_e164),
            born_on=personal(member, member.born_on),
            joined_on=member.joined_on,
            left_on=member.left_on,
            leaving_reason_note=member.leaving_reason_note,
            daily_target_count=member.daily_target_count,
            cleanup_requested_at=member.cleanup_requested_at,
            cleanup_done_at=member.cleanup_done_at,
        )
        for member in members
    ]


async def one(ctx: RequestContext, member: StaffMember) -> StaffOut:
    return (await shape(ctx, [member]))[0]


def listing() -> Select[tuple[StaffMember]]:
    return select(StaffMember).order_by(StaffMember.created_at, StaffMember.id)


async def department_rows(ctx: RequestContext, only: UUID | None = None) -> list[DepartmentOut]:
    query = (
        select(Department)
        .where(Department.retired_at.is_(None))
        .order_by(Department.pipeline_position.nulls_last(), Department.name, Department.id)
    )
    if only is not None:
        query = query.where(Department.id == only)
    found = list(await ctx.db.scalars(query))
    counts = dict(
        (
            await ctx.db.execute(
                select(StaffDepartment.department_id, func.count())
                .join(StaffMember, StaffMember.id == StaffDepartment.staff_member_id)
                .where(StaffMember.employment_status != EmploymentStatus.LEFT)
                .group_by(StaffDepartment.department_id)
            )
        )
        .tuples()
        .all()
    )
    return [
        DepartmentOut(
            id=row.id,
            code=row.code,
            name=row.name,
            short_code=row.short_code,
            pipeline_position=row.pipeline_position,
            qc_of_department_id=row.qc_of_department_id,
            is_auto_assigned=row.is_auto_assigned,
            is_builtin=row.is_builtin,
            description=row.description,
            people=counts.get(row.id, 0),
        )
        for row in found
    ]


async def events_of(ctx: RequestContext, member: UUID) -> list[EventOut]:
    rows = await ctx.db.scalars(
        select(StaffEvent)
        .where(StaffEvent.staff_member_id == member)
        .order_by(StaffEvent.occurred_at.desc(), StaffEvent.id.desc())
    )
    return [EventOut.model_validate(row) for row in rows]


async def ctc_entries(ctx: RequestContext, member: UUID) -> list[CtcEntryOut]:
    rows = await ctx.db.scalars(
        select(StaffCtcHistory)
        .where(StaffCtcHistory.staff_member_id == member)
        .order_by(StaffCtcHistory.set_at.desc(), StaffCtcHistory.id.desc())
    )
    return [CtcEntryOut.model_validate(row) for row in rows]


def today_in(ctx: RequestContext) -> date:
    return local_date(ctx.now, zone("Asia/Kolkata"))


def pay_out(member: UUID, row: StaffPay | None) -> PayOut:
    has = {
        field: row is not None and getattr(row, f"{COLUMN[field]}_encrypted") is not None
        for field in PayField
    }
    return PayOut(
        staff_member_id=member,
        has=has,
        bank_ifsc=row.bank_ifsc if row else None,
        bank_account_name=row.bank_account_name if row else None,
        tax_regime=row.tax_regime if row else "new",
        annual_ctc=row.annual_ctc if row else 0,
        ctc_effective_on=row.ctc_effective_on if row else None,
    )
