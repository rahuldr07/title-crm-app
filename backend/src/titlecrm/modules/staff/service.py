from collections.abc import Awaitable, Callable, Iterable
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import Row, delete, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.crypto import fingerprint, seal, unseal
from titlecrm.core.errors import Conflict, Invalid, NotFound, refused
from titlecrm.core.jobs import defer
from titlecrm.core.security import record
from titlecrm.modules.auth import (
    create_invited_account,
    disable_account,
    enable_account,
)
from titlecrm.modules.permissions import (
    check_restored,
    clear_department,
    default_role,
    describe_role,
    grant_carrying,
    is_privileged,
    log_department_move,
    roles_of,
    run_guarded,
    set_departments,
    set_role,
)
from titlecrm.modules.staff import rules
from titlecrm.modules.staff.loading import (
    COLUMN,
    department_rows,
    get_member,
    lock_member,
    one,
    pay_out,
    today_in,
)
from titlecrm.modules.staff.models import (
    Department,
    EventKind,
    StaffCtcHistory,
    StaffDepartment,
    StaffEvent,
    StaffMember,
    StaffPay,
)
from titlecrm.modules.staff.rules import EmploymentStatus, Origin, PayField
from titlecrm.modules.staff.schemas import (
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    ImportCreate,
    ImportReportOut,
    ImportRowOut,
    InviteStaffCreate,
    LeaveCreate,
    NoticeCreate,
    PayOut,
    PayUpdate,
    RevealCreate,
    RevealOut,
    RoleAssign,
    StaffCreate,
    StaffInvitedOut,
    StaffOut,
    StaffUpdate,
)

REPLACE_JOB = "orders.replace_unavailable_staff"
CANCEL_LEAVE_JOB = "leave.cancel_after_leaving"
ROOMS_JOB = "chat.sync_rooms"
LEAVE_CHAT_JOB = "chat.leave_company"
TAKEN = {
    "uq_staff_members_tenant_id_work_email": (
        "staff.email_taken",
        "Someone here already has that work email.",
    ),
    "uq_departments_tenant_id_lower_name": (
        "staff.department_name_taken",
        "There is already a department with that name.",
    ),
    "uq_staff_members_tenant_id_employee_code": (
        "staff.code_taken",
        "Someone here already has that employee code.",
    ),
    "uq_staff_members_tenant_id_candidate_id": (
        "staff.candidate_joined",
        "This candidate has already joined.",
    ),
    **dict.fromkeys(
        (
            "uq_staff_pay_details_pan_lookup",
            "uq_staff_pay_details_aadhaar_lookup",
            "uq_staff_pay_details_uan_lookup",
            "uq_staff_pay_details_esic_number_lookup",
        ),
        ("staff.pay_number_taken", "Another person already has that number on file."),
    ),
}


async def _unique[T](ctx: RequestContext, work: Callable[[], Awaitable[T]]) -> T:
    nested = await ctx.db.begin_nested()
    try:
        found = await work()
    except IntegrityError as error:
        await nested.rollback()
        name = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        if name in TAKEN:
            raise Conflict(*TAKEN[name]) from error
        raise
    await nested.commit()
    return found


async def _store(ctx: RequestContext, row: StaffMember | StaffPay | Department) -> None:
    ctx.db.add(row)
    await ctx.db.flush()


async def _event(
    ctx: RequestContext, member: UUID, kind: EventKind, data: dict[str, Any] | None = None
) -> None:
    await ctx.db.execute(
        insert(StaffEvent).values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=member,
            kind=kind,
            actor_id=ctx.user_id,
            data=data or {},
            occurred_at=ctx.now,
        )
    )


async def _live_departments(ctx: RequestContext, wanted: list[UUID]) -> list[UUID]:
    unique = list(dict.fromkeys(wanted))
    if len(unique) > 1:
        raise Invalid(
            "staff.one_department",
            rules.ONE_DEPARTMENT,
            fields={"department_ids": "Choose one department."},
        )
    found = set(
        await ctx.db.scalars(
            select(Department.id).where(Department.id.in_(unique), Department.retired_at.is_(None))
        )
    )
    if found != set(unique):
        raise NotFound("staff.department_not_found", "A department in this change does not exist.")
    return unique


async def _defer_once(ctx: RequestContext, job: str, staff: UUID) -> None:
    await defer(ctx, job, staff_id=staff, queueing_lock=f"{job}:{ctx.tenant_id}:{staff}")


async def _sync_rooms(ctx: RequestContext, department: UUID | None) -> None:
    facts = {} if department is None else {"department_id": department}
    key = f"{ROOMS_JOB}:{ctx.tenant_id}:{department or 'all'}"
    await defer(ctx, ROOMS_JOB, queueing_lock=key, **facts)


def _views(rows: Iterable[Row[Any]]) -> list[rules.DepartmentView]:
    return [
        rules.DepartmentView(
            str(row.id), str(row.qc_of_department_id) if row.qc_of_department_id else None
        )
        for row in rows
    ]


async def _write_departments(ctx: RequestContext, member: StaffMember, wanted: list[UUID]) -> None:
    before = set(
        await ctx.db.scalars(
            select(StaffDepartment.department_id).where(
                StaffDepartment.staff_member_id == member.id
            )
        )
    )
    added, removed = set(wanted) - before, before - set(wanted)
    linked = member.account_id is not None and member.employment_status is not EmploymentStatus.LEFT
    logged = linked and await grant_carrying(ctx, added | removed)
    if logged:
        ctx.require("permissions.manage")
        ctx.require_step_up()
    await ctx.db.execute(
        delete(StaffDepartment).where(
            StaffDepartment.staff_member_id == member.id,
            StaffDepartment.department_id.not_in(wanted),
        )
    )
    if wanted:
        await ctx.db.execute(
            pg_insert(StaffDepartment)
            .values(
                [
                    {
                        "id": uuid7(),
                        "tenant_id": ctx.tenant_id,
                        "staff_member_id": member.id,
                        "department_id": department,
                    }
                    for department in wanted
                ]
            )
            .on_conflict_do_nothing()
        )
    if member.account_id is not None and linked:
        await set_departments(ctx, member.account_id, wanted)
        if logged:
            await log_department_move(
                ctx, member.account_id, added, removed, f"staff.{member.id}.departments"
            )
    if member.account_id is not None and removed:
        await _defer_once(ctx, REPLACE_JOB, member.id)
    if linked:
        for department in added | removed:
            await _sync_rooms(ctx, department)


def _fields(body: StaffCreate | StaffUpdate, *, only_set: bool) -> dict[str, Any]:
    values = body.model_dump(exclude_unset=only_set, exclude={"department_ids"})
    if values.get("work_email") is not None:
        values["work_email"] = rules.normal_email(values["work_email"])
    if values.get("personal_email") is not None:
        values["personal_email"] = rules.normal_email(values["personal_email"])
    if "full_name" in values and values["full_name"] is not None:
        values["full_name"] = rules.squash(values["full_name"])
    return values


def _check_dates(joined: date | None, born: date | None, today: date) -> None:
    if joined is not None and joined > today:
        raise Invalid(
            "staff.joined_in_future",
            "The joining date cannot be in the future.",
            fields={"joined_on": "Choose today or an earlier day."},
        )
    if born is not None and born >= today:
        raise Invalid(
            "staff.born_in_future",
            "The date of birth must be in the past.",
            fields={"born_on": "Choose a past day."},
        )


async def create_staff(
    ctx: RequestContext, body: StaffCreate, candidate: UUID | None = None
) -> StaffOut:
    ctx.require("people.manage")
    await ctx.set_command("staff.create")
    return await hire_staff(ctx, body, candidate)


async def hire_staff(
    ctx: RequestContext, body: StaffCreate, candidate: UUID | None = None
) -> StaffOut:
    _check_dates(body.joined_on, body.born_on, today_in(ctx))
    wanted = await _live_departments(ctx, body.department_ids)
    origin = Origin.ADDED if candidate is None else Origin.HIRED
    made = StaffMember(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        origin=origin,
        candidate_id=candidate,
        **_fields(body, only_set=False),
    )
    await _unique(ctx, lambda: _store(ctx, made))
    await _write_departments(ctx, made, wanted)
    await _event(ctx, made.id, EventKind.CREATED, {"origin": origin.value})
    return await one(ctx, made)


async def change_staff(ctx: RequestContext, member: UUID, body: StaffUpdate) -> StaffOut:
    ctx.require("people.manage")
    await ctx.set_command("staff.change")
    found = await lock_member(ctx, member)
    changes = _fields(body, only_set=True)
    _check_dates(changes.get("joined_on"), changes.get("born_on"), today_in(ctx))
    if "joined_on" in changes:
        refusal = rules.rejoined_after_leaving(changes["joined_on"], found.left_on)
        if refusal is not None:
            raise refused(refusal)
    for name, value in changes.items():
        setattr(found, name, value)
    await _unique(ctx, ctx.db.flush)
    if body.department_ids is not None:
        await _write_departments(ctx, found, await _live_departments(ctx, body.department_ids))
    await _event(
        ctx,
        member,
        EventKind.CHANGED,
        {
            "fields": sorted(
                [*changes, *(["department_ids"] if body.department_ids is not None else [])]
            )
        },
    )
    return await one(ctx, found)


async def _gate_role(ctx: RequestContext, role: UUID) -> None:
    described = await describe_role(ctx, role)
    if not described.is_default:
        ctx.require("permissions.manage")
        ctx.require_step_up()


async def invite_staff(
    ctx: RequestContext, member: UUID, body: InviteStaffCreate
) -> StaffInvitedOut:
    ctx.require("people.manage")
    ctx.require("auth.accounts.invite")
    await ctx.set_command("staff.invite")
    found = await lock_member(ctx, member)
    if found.account_id is not None:
        raise Conflict("staff.already_invited", "This person already has an account.")
    if found.employment_status is EmploymentStatus.LEFT:
        raise Conflict("staff.has_left", "A person who has left cannot be invited.")
    if found.work_email is None:
        raise Invalid(
            "staff.no_email",
            "Add a work email before inviting this person.",
            fields={"work_email": "A work email is required to invite."},
        )
    role = body.role_id or await default_role(ctx)
    await _gate_role(ctx, role)
    account, expires = await create_invited_account(ctx, found.work_email, found.full_name)
    found.account_id = account
    await ctx.db.flush()
    await set_role(ctx, account, role)
    departments = await _member_departments(ctx, member)
    if departments:
        if await grant_carrying(ctx, departments):
            ctx.require("permissions.manage")
            ctx.require_step_up()
        await set_departments(ctx, account, departments)
        await log_department_move(ctx, account, departments, [], f"staff.{member}.invited")
    await _event(ctx, member, EventKind.INVITED, {"role_id": str(role)})
    return StaffInvitedOut(staff=await one(ctx, found), expires_at=expires)


async def assign_role(ctx: RequestContext, member: UUID, body: RoleAssign) -> StaffOut:
    ctx.require("people.manage")
    await ctx.set_command("staff.assign_role")
    found = await lock_member(ctx, member)
    if found.account_id is None:
        raise Conflict("staff.no_account", "Invite this person before giving them a role.")
    if found.employment_status is EmploymentStatus.LEFT:
        raise Conflict("staff.has_left", "A person who has left cannot be given a role.")
    current = (await roles_of(ctx, [found.account_id])).get(found.account_id)
    if current != body.role_id:
        await _gate_role(ctx, body.role_id)
        if current is not None:
            await _gate_role(ctx, current)
        if found.account_id == ctx.user_id:
            raise Conflict("staff.own_role", "Ask another admin to change your own role.")
        await set_role(ctx, found.account_id, body.role_id)
        await _event(
            ctx,
            member,
            EventKind.ROLE_CHANGED,
            {"from": str(current) if current else None, "to": str(body.role_id)},
        )
    return await one(ctx, found)


async def _clean_up(ctx: RequestContext, found: StaffMember, why: str) -> None:
    found.cleanup_requested_at = ctx.now
    found.cleanup_done_at = None
    await ctx.db.flush()
    await _defer_once(ctx, REPLACE_JOB, found.id)
    if found.left_on is not None:
        await _defer_once(ctx, CANCEL_LEAVE_JOB, found.id)
    await _event(
        ctx,
        found.id,
        EventKind.CLEANUP_MARKED,
        {"reason": why, "covers": ["open_stages", "future_leave", "open_loans", "levels"]},
    )


async def _member_departments(ctx: RequestContext, member: UUID) -> list[UUID]:
    return list(
        await ctx.db.scalars(
            select(StaffDepartment.department_id).where(StaffDepartment.staff_member_id == member)
        )
    )


async def _gate_account(ctx: RequestContext, found: StaffMember) -> None:
    if found.account_id is None:
        return
    held = await _member_departments(ctx, found.id)
    if await is_privileged(ctx, found.account_id, held):
        ctx.require("permissions.manage")
        ctx.require_step_up()


async def put_on_notice(ctx: RequestContext, member: UUID, body: NoticeCreate) -> StaffOut:
    ctx.require("people.manage")
    ctx.forbid_impersonation()
    await ctx.set_command("staff.put_on_notice", body.reason)
    found = await lock_member(ctx, member)
    refusal = rules.notice_refusal(found.employment_status)
    if refusal is not None:
        raise refused(refusal)
    found.employment_status = EmploymentStatus.ON_NOTICE
    await ctx.db.flush()
    await _event(ctx, member, EventKind.ON_NOTICE, {"reason": body.reason})
    return await one(ctx, found)


async def record_leaving(ctx: RequestContext, member: UUID, body: LeaveCreate) -> StaffOut:
    ctx.require("people.manage")
    ctx.forbid_impersonation()
    await ctx.set_command("staff.leave", body.reason)
    found = await lock_member(ctx, member)
    refusal = rules.leaving_refusal(
        found.employment_status, body.left_on, found.joined_on, today_in(ctx)
    )
    if refusal is not None:
        raise refused(refusal)
    if found.account_id is not None:
        account = found.account_id
        if account == ctx.user_id:
            raise Conflict("staff.own_leave", "Ask another admin to record your own leaving.")
        await _gate_account(ctx, found)

        async def disable() -> None:
            await disable_account(ctx, account)

        await run_guarded(ctx, disable)
        await set_departments(ctx, account, [])
        await defer(
            ctx,
            LEAVE_CHAT_JOB,
            account_id=account,
            queueing_lock=f"{LEAVE_CHAT_JOB}:{ctx.tenant_id}:{account}",
        )
    found.employment_status = EmploymentStatus.LEFT
    found.left_on = body.left_on
    found.leaving_reason_note = body.reason
    await ctx.db.flush()
    await _event(
        ctx, member, EventKind.LEFT, {"left_on": body.left_on.isoformat(), "reason": body.reason}
    )
    await _clean_up(ctx, found, "left")
    await record(ctx, "staff.left", found.account_id, {"staff": str(member)})
    return await one(ctx, found)


async def reactivate(ctx: RequestContext, member: UUID) -> StaffOut:
    ctx.require("people.manage")
    ctx.forbid_impersonation()
    await ctx.set_command("staff.reactivate")
    found = await lock_member(ctx, member)
    refusal = rules.reactivation_refusal(found.employment_status)
    if refusal is not None:
        raise refused(refusal)
    was_left = found.employment_status is EmploymentStatus.LEFT
    found.employment_status = EmploymentStatus.ACTIVE
    found.left_on = None
    found.leaving_reason_note = None
    found.cleanup_requested_at = None
    found.cleanup_done_at = None
    await ctx.db.flush()
    if was_left and found.account_id is not None:
        await _gate_account(ctx, found)
        await check_restored(ctx, found.account_id)
        await enable_account(ctx, found.account_id)
        wanted = await _member_departments(ctx, member)
        await set_departments(ctx, found.account_id, wanted)
        if await grant_carrying(ctx, wanted):
            await log_department_move(
                ctx, found.account_id, wanted, [], f"staff.{member}.reactivated"
            )
    await _event(ctx, member, EventKind.REACTIVATED, {})
    return await one(ctx, found)


async def _pay_row(ctx: RequestContext, member: UUID) -> StaffPay | None:
    return await ctx.db.scalar(
        select(StaffPay).where(StaffPay.staff_member_id == member).with_for_update()
    )


async def _seal_fields(
    ctx: RequestContext, body: PayUpdate, row_id: UUID, problems: dict[str, str]
) -> dict[str, bytes | None]:
    sealed: dict[str, bytes | None] = {}
    for field in PayField:
        name = COLUMN[field]
        if name not in body.model_fields_set:
            continue
        raw = getattr(body, name)
        if raw is None or not raw.strip():
            sealed[f"{name}_encrypted"] = None
            sealed[f"{name}_lookup"] = None
            continue
        clean = rules.normal_pay(field, raw)
        if clean is None:
            problems[name] = rules.PAY_MESSAGES[field]
            continue
        sealed[f"{name}_encrypted"] = await seal(
            ctx, clean, "staff_pay_details", f"{name}_encrypted", row_id
        )
        sealed[f"{name}_lookup"] = await fingerprint(ctx, clean, f"staff.{name}")
    return sealed


def _plain_fields(body: PayUpdate, problems: dict[str, str]) -> dict[str, Any]:
    sent = body.model_fields_set
    plain: dict[str, Any] = {}
    if "bank_ifsc" in sent:
        code = (
            rules.normal_ifsc(body.bank_ifsc) if body.bank_ifsc and body.bank_ifsc.strip() else None
        )
        if body.bank_ifsc and body.bank_ifsc.strip() and code is None:
            problems["bank_ifsc"] = rules.IFSC_MESSAGE
        plain["bank_ifsc"] = code
    if "bank_account_name" in sent:
        plain["bank_account_name"] = (
            rules.squash(body.bank_account_name) if body.bank_account_name else None
        )
    for name in ("tax_regime", "annual_ctc", "ctc_effective_on"):
        if name in sent and getattr(body, name) is not None:
            plain[name] = getattr(body, name)
    return plain


SEALED_OR_BANK = frozenset(
    {*(COLUMN[field] for field in PayField), "bank_ifsc", "bank_account_name"}
)


async def _note_ctc(
    ctx: RequestContext, member: UUID, row: StaffPay, before: tuple[Decimal | None, date | None]
) -> None:
    if (row.annual_ctc, row.ctc_effective_on) == before:
        return
    await ctx.db.execute(
        insert(StaffCtcHistory).values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=member,
            annual_ctc=row.annual_ctc,
            effective_on=row.ctc_effective_on,
            set_by_id=ctx.user_id,
            set_at=ctx.now,
        )
    )


async def set_pay(ctx: RequestContext, member: UUID, body: PayUpdate) -> PayOut | None:
    ctx.require("people.pay.manage")
    if SEALED_OR_BANK & body.model_fields_set:
        ctx.require_step_up()
    await ctx.set_command("staff.set_pay")
    await lock_member(ctx, member)
    row = await _pay_row(ctx, member)
    row_id = row.id if row else uuid7()
    problems: dict[str, str] = {}
    sealed = await _seal_fields(ctx, body, row_id, problems)
    plain = _plain_fields(body, problems)
    if problems:
        raise Invalid("staff.pay_invalid", "Some pay details are not valid.", fields=problems)
    before = (row.annual_ctc, row.ctc_effective_on) if row else (None, None)
    ctc_sent = bool({"annual_ctc", "ctc_effective_on"} & plain.keys())
    if row is None:
        row = StaffPay(
            id=row_id,
            tenant_id=ctx.tenant_id,
            staff_member_id=member,
            ctc_effective_on=plain.pop("ctc_effective_on", today_in(ctx)),
            **{**sealed, **plain},
        )
        await _unique(ctx, lambda row=row: _store(ctx, row))
    else:
        for name, value in {**sealed, **plain}.items():
            setattr(row, name, value)
        await _unique(ctx, ctx.db.flush)
    if ctc_sent:
        await _note_ctc(ctx, member, row, before)
    await _event(ctx, member, EventKind.PAY_CHANGED, {"fields": sorted(body.model_fields_set)})
    return pay_out(member, row) if "people.pay.view" in ctx.capabilities else None


async def reveal_pay(ctx: RequestContext, member: UUID, body: RevealCreate) -> RevealOut:
    ctx.require("people.pay.view")
    ctx.require_step_up()
    await ctx.set_command("staff.reveal_pay")
    await get_member(ctx, member)
    row = await ctx.db.scalar(select(StaffPay).where(StaffPay.staff_member_id == member))
    name = COLUMN[body.field]
    sealed = getattr(row, f"{name}_encrypted", None) if row else None
    if row is None or sealed is None:
        raise NotFound("staff.pay_not_on_file", "That number is not on file for this person.")
    value = await unseal(ctx, sealed, "staff_pay_details", f"{name}_encrypted", row.id)
    await _event(ctx, member, EventKind.PAY_REVEALED, {"field": body.field.value})
    await record(
        ctx, "staff.pay_revealed", ctx.user_id, {"staff": str(member), "field": body.field.value}
    )
    return RevealOut(field=body.field, value=value)


async def import_staff(ctx: RequestContext, body: ImportCreate) -> ImportReportOut:
    ctx.require("people.manage")
    await ctx.set_command("staff.import")
    names = {
        row.name.casefold(): row.id
        for row in await ctx.db.execute(
            select(Department.id, Department.name).where(Department.retired_at.is_(None))
        )
    }
    parsed = rules.parse_import(
        body.csv, {name: str(found) for name, found in names.items()}, today_in(ctx)
    )
    rows = list(parsed.rows)
    taken_email = set(await ctx.db.scalars(select(StaffMember.work_email)))
    taken_code = set(await ctx.db.scalars(select(StaffMember.employee_code)))
    reports: list[ImportRowOut] = []
    good: list[rules.ImportRow] = []
    for report in rows:
        errors = list(report.errors)
        if report.row is not None:
            if report.row.email in taken_email:
                errors.append(f"email: {report.row.email} already belongs to someone here.")
            if report.row.employee_code in taken_code and report.row.employee_code:
                errors.append(f"employee_code: {report.row.employee_code} is already used.")
        reports.append(ImportRowOut(line=report.line, ok=not errors, errors=errors))
        if not errors and report.row is not None:
            good.append(report.row)
    failed = sum(1 for item in reports if not item.ok) + len(parsed.header_errors)
    ids: list[UUID] = []
    if failed == 0 and not body.dry_run:
        for item in good:
            made = StaffMember(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                origin=Origin.IMPORTED,
                full_name=item.name,
                work_email=item.email,
                phone_e164=item.phone,
                joined_on=item.joined_on,
                born_on=item.born_on,
                employee_code=item.employee_code,
            )
            await _unique(ctx, lambda made=made: _store(ctx, made))
            await _write_departments(
                ctx, made, [names[name.casefold()] for name in item.departments]
            )
            await _event(ctx, made.id, EventKind.CREATED, {"origin": Origin.IMPORTED.value})
            ids.append(made.id)
    return ImportReportOut(
        dry_run=body.dry_run,
        created=len(ids),
        errors=failed,
        header_errors=list(parsed.header_errors),
        rows=reports,
        staff_ids=ids,
    )


async def create_department(ctx: RequestContext, body: DepartmentCreate) -> DepartmentOut:
    ctx.require("departments.manage")
    await ctx.set_command("departments.create")
    existing = (
        await ctx.db.execute(
            select(
                Department.id,
                Department.code,
                Department.qc_of_department_id,
                Department.retired_at,
            )
        )
    ).all()
    views = _views(row for row in existing if row.retired_at is None)
    new_id = uuid7()
    refusal = rules.qc_refusal(
        str(new_id),
        str(body.qc_of_department_id) if body.qc_of_department_id else None,
        views,
    )
    if refusal is not None:
        raise refused(refusal)
    made = Department(
        id=new_id,
        tenant_id=ctx.tenant_id,
        code=rules.department_code(body.name, {row.code for row in existing}),
        name=rules.squash(body.name),
        description=body.description,
        is_auto_assigned=body.is_auto_assigned,
        qc_of_department_id=body.qc_of_department_id,
    )
    await _unique(ctx, lambda: _store(ctx, made))
    await _sync_rooms(ctx, made.id)
    return (await department_rows(ctx, made.id))[0]


async def change_department(
    ctx: RequestContext, department: UUID, body: DepartmentUpdate
) -> DepartmentOut:
    ctx.require("departments.manage")
    await ctx.set_command("departments.change")
    found = await ctx.db.scalar(
        select(Department)
        .where(Department.id == department, Department.retired_at.is_(None))
        .with_for_update()
    )
    if found is None:
        raise NotFound("staff.department_not_found", "There is no such department.")
    changes = body.model_dump(exclude_unset=True)
    if "qc_of_department_id" in changes:
        others = (
            await ctx.db.execute(
                select(Department.id, Department.qc_of_department_id).where(
                    Department.retired_at.is_(None)
                )
            )
        ).all()
        views = _views(others)
        target = changes["qc_of_department_id"]
        refusal = rules.qc_refusal(str(department), str(target) if target else None, views)
        if refusal is not None:
            raise refused(refusal)
    if found.is_builtin and (
        changes.get("is_auto_assigned") is False or "qc_of_department_id" in changes
    ):
        raise Conflict(
            "staff.department_built_in",
            f"{found.name} is part of the pipeline; its place and pairing cannot change.",
        )
    if changes.get("name") is not None:
        changes["name"] = rules.squash(changes["name"])
    elif "name" in changes:
        changes.pop("name")
    if changes.get("is_auto_assigned") is None:
        changes.pop("is_auto_assigned", None)
    for name, value in changes.items():
        setattr(found, name, value)
    await _unique(ctx, ctx.db.flush)
    await _sync_rooms(ctx, None if "qc_of_department_id" in changes else department)
    return (await department_rows(ctx, department))[0]


async def remove_department(ctx: RequestContext, department: UUID) -> None:
    ctx.require("departments.manage")
    ctx.require_step_up()
    await ctx.set_command("departments.remove")
    found = await ctx.db.scalar(
        select(Department)
        .where(Department.id == department, Department.retired_at.is_(None))
        .with_for_update()
    )
    if found is None:
        raise NotFound("staff.department_not_found", "There is no such department.")
    if found.is_builtin:
        raise Conflict(
            "staff.department_built_in",
            f"{found.name} is one of the five working stages, so it cannot be removed.",
        )
    await ctx.db.execute(
        update(Department)
        .where(Department.qc_of_department_id == department)
        .values(qc_of_department_id=None)
    )
    await ctx.db.execute(delete(StaffDepartment).where(StaffDepartment.department_id == department))
    await clear_department(ctx, department)
    found.retired_at = ctx.now
    found.pipeline_position = None
    await ctx.db.flush()
    await _sync_rooms(ctx, department)
