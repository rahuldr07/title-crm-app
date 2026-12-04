from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.crypto import unseal
from titlecrm.core.errors import NotFound
from titlecrm.core.orm import close_to, contains, paged, word_start
from titlecrm.core.schemas import Page
from titlecrm.core.words import MOST_FOUND
from titlecrm.modules.auth import account_names, account_statuses
from titlecrm.modules.staff import rules
from titlecrm.modules.staff.loading import (
    ctc_entries,
    department_rows,
    get_member,
    on_file,
    one,
    pay_out,
    shape,
    today_in,
)
from titlecrm.modules.staff.models import (
    Department,
    StaffDepartment,
    StaffEvent,
    StaffMember,
    StaffPay,
)
from titlecrm.modules.staff.rules import EmploymentStatus, PayField
from titlecrm.modules.staff.schemas import (
    ChecklistOut,
    CtcEntryOut,
    DepartmentOut,
    EventOut,
    PayOut,
    StaffFilter,
    StaffOut,
    StepOut,
)


async def staff(ctx: RequestContext, wanted: StaffFilter) -> list[StaffOut]:
    ctx.require("people.view")
    query = select(StaffMember)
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
        pattern = contains(wanted.q)
        query = query.where(
            or_(
                StaffMember.full_name.ilike(pattern, escape="\\"),
                StaffMember.work_email.ilike(pattern, escape="\\"),
                StaffMember.employee_code.ilike(pattern, escape="\\"),
            )
        )
    found = paged(query, StaffMember.created_at, StaffMember.id, wanted.cursor, wanted.limit)
    return await shape(ctx, list(await ctx.db.scalars(found)))


async def person(ctx: RequestContext, member: UUID) -> StaffOut:
    ctx.require("people.view")
    return await one(ctx, await get_member(ctx, member))


async def history(ctx: RequestContext, member: UUID, wanted: Page) -> list[EventOut]:
    ctx.require("people.view")
    await get_member(ctx, member)
    query = select(StaffEvent).where(StaffEvent.staff_member_id == member)
    found = paged(query, StaffEvent.occurred_at, StaffEvent.id, wanted.cursor, wanted.limit)
    return [EventOut.model_validate(row) for row in await ctx.db.scalars(found)]


async def pay(ctx: RequestContext, member: UUID) -> PayOut:
    ctx.require("people.pay.view")
    await get_member(ctx, member)
    row = await ctx.db.scalar(select(StaffPay).where(StaffPay.staff_member_id == member))
    return pay_out(member, row)


async def checklist(ctx: RequestContext, member: UUID) -> ChecklistOut:
    ctx.require("people.manage")
    found = await get_member(ctx, member)
    held = await ctx.db.scalars(
        select(StaffDepartment.department_id).where(StaffDepartment.staff_member_id == member)
    )
    pay: rules.PayFacts | None = None
    if "people.pay.view" in ctx.capabilities:
        row = await ctx.db.scalar(select(StaffPay).where(StaffPay.staff_member_id == member))
        has = on_file(row)
        pay = rules.PayFacts(
            annual_ctc=row.annual_ctc if row else Decimal(0),
            bank=has[PayField.BANK_ACCOUNT] and row is not None and row.bank_ifsc is not None,
            pan=has[PayField.PAN],
            uan=has[PayField.UAN],
            aadhaar=has[PayField.AADHAAR],
        )
    steps = rules.joining_steps(
        rules.JoinerFacts(
            status=found.employment_status,
            joined_on=found.joined_on,
            work_email=found.work_email,
            departments=len(list(held)),
            emergency_name=found.emergency_contact_name,
            emergency_phone=found.emergency_contact_phone_e164,
            pay=pay,
        ),
        today_in(ctx),
    )
    listed = steps or []
    return ChecklistOut(
        staff_member_id=member,
        applies=steps is not None,
        done=sum(1 for s in listed if s.done),
        total=len(listed),
        steps=[StepOut(key=s.key, label=s.label, why=s.why, done=s.done) for s in listed],
    )


async def pay_history(ctx: RequestContext, member: UUID) -> list[CtcEntryOut]:
    ctx.require("people.pay.view")
    await get_member(ctx, member)
    return await ctc_entries(ctx, member)


async def departments(ctx: RequestContext) -> list[DepartmentOut]:
    ctx.require("departments.view")
    return await department_rows(ctx)


async def department(ctx: RequestContext, department_id: UUID) -> DepartmentOut:
    ctx.require("departments.view")
    found = await department_rows(ctx, department_id)
    if not found:
        raise NotFound("staff.department_not_found", "There is no such department.")
    return found[0]


@dataclass(frozen=True, slots=True)
class Colleague:
    id: UUID
    full_name: str
    account_id: UUID | None
    status: str
    department_ids: frozenset[UUID]
    joined_on: date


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
            m.joined_on,
        )
        for m in members
    ]


@dataclass(frozen=True, slots=True)
class PersonName:
    full_name: str
    account_id: UUID | None
    department_ids: frozenset[UUID]


async def people_starting(
    ctx: RequestContext, word: str, fuzzy: bool = False
) -> dict[UUID, PersonName]:
    match = close_to if fuzzy else word_start
    members = (
        await ctx.db.execute(
            select(StaffMember.id, StaffMember.full_name, StaffMember.account_id)
            .where(
                StaffMember.employment_status != EmploymentStatus.LEFT,
                match(StaffMember.full_name, word),
            )
            .order_by(StaffMember.full_name, StaffMember.id)
            .limit(MOST_FOUND)
        )
    ).all()
    links: dict[UUID, set[UUID]] = defaultdict(set)
    rows = await ctx.db.execute(
        select(StaffDepartment.staff_member_id, StaffDepartment.department_id).where(
            StaffDepartment.staff_member_id.in_([m.id for m in members])
        )
    )
    for member, department in rows:
        links[member].add(department)
    return {m.id: PersonName(m.full_name, m.account_id, frozenset(links[m.id])) for m in members}


@dataclass(frozen=True, slots=True)
class DepartmentFacts:
    id: UUID
    name: str
    qc_of: UUID | None


async def department_facts(ctx: RequestContext) -> list[DepartmentFacts]:
    rows = await ctx.db.scalars(
        select(Department).where(Department.retired_at.is_(None)).order_by(Department.name)
    )
    return [DepartmentFacts(d.id, d.name, d.qc_of_department_id) for d in rows]


async def names_of_accounts(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(
        select(StaffMember.account_id, StaffMember.full_name).where(StaffMember.account_id.in_(ids))
    )
    staff = {account: name for account, name in rows if account is not None}
    return {**await account_names(ctx, ids), **staff}


async def member_of_account(ctx: RequestContext, account: UUID) -> UUID | None:
    return await ctx.db.scalar(select(StaffMember.id).where(StaffMember.account_id == account))


async def members_of_accounts(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, UUID]:
    rows = await ctx.db.execute(
        select(StaffMember.account_id, StaffMember.id).where(StaffMember.account_id.in_(ids))
    )
    return {account: member for account, member in rows if account is not None}


async def departments_of_account(ctx: RequestContext, account: UUID) -> frozenset[UUID]:
    rows = await ctx.db.scalars(
        select(StaffDepartment.department_id)
        .join(StaffMember, StaffMember.id == StaffDepartment.staff_member_id)
        .join(Department, Department.id == StaffDepartment.department_id)
        .where(StaffMember.account_id == account, Department.retired_at.is_(None))
    )
    return frozenset(rows)


async def members_in_departments(ctx: RequestContext, departments: Collection[UUID]) -> list[UUID]:
    rows = await ctx.db.scalars(
        select(StaffDepartment.staff_member_id)
        .join(Department, Department.id == StaffDepartment.department_id)
        .where(StaffDepartment.department_id.in_(departments), Department.retired_at.is_(None))
        .distinct()
    )
    return list(rows)


async def department_names(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(
        select(Department.id, Department.name).where(Department.id.in_(ids))
    )
    return {row.id: row.name for row in rows}


async def lock_departments(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(
        select(Department.id, Department.name)
        .where(Department.id.in_(ids))
        .order_by(Department.id)
        .with_for_update(of=Department, key_share=True)
    )
    return {row.id: row.name for row in rows}


@dataclass(frozen=True, slots=True)
class PlacementPerson:
    member_id: UUID
    account_id: UUID
    name: str
    departments: frozenset[str]
    department_ids: frozenset[UUID]
    target: int


@dataclass(frozen=True, slots=True)
class RosterDepartment:
    id: UUID
    code: str
    name: str
    auto: bool
    position: int | None


@dataclass(frozen=True, slots=True)
class PlacementRoster:
    people: tuple[PlacementPerson, ...]
    departments: tuple[RosterDepartment, ...]


async def placement_roster(ctx: RequestContext) -> PlacementRoster:
    members = list(
        await ctx.db.scalars(
            select(StaffMember)
            .where(
                StaffMember.account_id.is_not(None),
                StaffMember.employment_status != EmploymentStatus.LEFT,
            )
            .order_by(StaffMember.created_at, StaffMember.id)
        )
    )
    live = {
        account
        for account, status in (
            await account_statuses(ctx, [m.account_id for m in members if m.account_id])
        ).items()
        if status == "active"
    }
    departments = list(
        await ctx.db.scalars(
            select(Department).where(Department.retired_at.is_(None)).order_by(Department.code)
        )
    )
    codes = {d.id: d.code for d in departments}
    held: dict[UUID, set[UUID]] = {}
    links = await ctx.db.execute(
        select(StaffDepartment.staff_member_id, StaffDepartment.department_id)
    )
    for member, department in links:
        if department in codes:
            held.setdefault(member, set()).add(department)
    return PlacementRoster(
        people=tuple(
            PlacementPerson(
                m.id,
                m.account_id,
                m.full_name,
                frozenset(codes[d] for d in held.get(m.id, ())),
                frozenset(held.get(m.id, ())),
                m.daily_target_count,
            )
            for m in members
            if m.account_id in live
        ),
        departments=tuple(
            RosterDepartment(d.id, d.code, d.name, d.is_auto_assigned, d.pipeline_position)
            for d in departments
        ),
    )


async def account_of_member(ctx: RequestContext, member: UUID) -> UUID | None:
    return await ctx.db.scalar(select(StaffMember.account_id).where(StaffMember.id == member))


async def existing_members(ctx: RequestContext, ids: Collection[UUID]) -> set[UUID]:
    rows = await ctx.db.scalars(select(StaffMember.id).where(StaffMember.id.in_(list(ids))))
    return set(rows)


@dataclass(frozen=True, slots=True)
class Payee:
    id: UUID
    full_name: str
    employee_code: str | None
    status: str
    joined_on: date
    left_on: date | None
    account_id: UUID | None
    annual_ctc: Decimal
    regime: str
    department_names: tuple[str, ...]
    bank_ifsc: str | None
    bank_account_name: str | None
    has_bank_account: bool
    has_uan: bool
    has_esic_number: bool
    has_pan: bool


async def payees(ctx: RequestContext, ids: Collection[UUID] | None = None) -> list[Payee]:
    query = select(StaffMember, StaffPay).outerjoin(
        StaffPay, StaffPay.staff_member_id == StaffMember.id
    )
    if ids is not None:
        query = query.where(StaffMember.id.in_(ids))
    found = (await ctx.db.execute(query.order_by(StaffMember.full_name, StaffMember.id))).all()
    names: dict[UUID, list[str]] = {}
    if found:
        rows = await ctx.db.execute(
            select(StaffDepartment.staff_member_id, Department.name)
            .join(Department, Department.id == StaffDepartment.department_id)
            .where(StaffDepartment.staff_member_id.in_([m.id for m, _ in found]))
            .order_by(Department.name)
        )
        for member, name in rows:
            names.setdefault(member, []).append(name)
    held = {m.id: on_file(p) for m, p in found}
    return [
        Payee(
            id=m.id,
            full_name=m.full_name,
            employee_code=m.employee_code,
            status=m.employment_status.value,
            joined_on=m.joined_on,
            left_on=m.left_on,
            account_id=m.account_id,
            annual_ctc=p.annual_ctc if p else Decimal(0),
            regime=p.tax_regime.value if p else "new",
            department_names=tuple(names.get(m.id, ())),
            bank_ifsc=p.bank_ifsc if p else None,
            bank_account_name=p.bank_account_name if p else None,
            has_bank_account=held[m.id][PayField.BANK_ACCOUNT],
            has_uan=held[m.id][PayField.UAN],
            has_esic_number=held[m.id][PayField.ESIC_NUMBER],
            has_pan=held[m.id][PayField.PAN],
        )
        for m, p in found
    ]


async def pay_identifiers(
    ctx: RequestContext, ids: Collection[UUID], fields: Collection[str]
) -> dict[UUID, dict[str, str]]:
    wanted = [f for f in fields if f in {"pan", "uan", "esic_number", "bank_account"}]
    found: dict[UUID, dict[str, str]] = {}
    if not ids or not wanted:
        return found
    rows = await ctx.db.scalars(select(StaffPay).where(StaffPay.staff_member_id.in_(ids)))
    for row in rows:
        shown: dict[str, str] = {}
        for name in wanted:
            sealed = getattr(row, f"{name}_encrypted")
            if sealed is not None:
                shown[name] = await unseal(
                    ctx, sealed, "staff_pay_details", f"{name}_encrypted", row.id
                )
        found[row.staff_member_id] = shown
    return found
