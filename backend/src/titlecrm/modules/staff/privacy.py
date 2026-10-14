from datetime import date
from typing import Any
from uuid import UUID

from sqlalchemy import select, update

from titlecrm.core.context import RequestContext
from titlecrm.core.crypto import unseal
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.core.export import plain, plain_all
from titlecrm.core.security import record
from titlecrm.modules.staff import rules
from titlecrm.modules.staff.loading import COLUMN, today_in
from titlecrm.modules.staff.models import (
    StaffDepartment,
    StaffEvent,
    StaffMember,
    StaffPay,
)
from titlecrm.modules.staff.rules import PayField

ERASED_NAME = "Erased person"
PERSONAL = (
    "id",
    "full_name",
    "work_email",
    "employee_code",
    "employment_status",
    "origin",
    "phone_e164",
    "personal_email",
    "address_note",
    "emergency_contact_name",
    "emergency_contact_relation",
    "emergency_contact_phone_e164",
    "born_on",
    "joined_on",
    "left_on",
    "leaving_reason_note",
    "daily_target_count",
)
CORRECTABLE = (
    "full_name",
    "phone_e164",
    "personal_email",
    "address_note",
    "emergency_contact_name",
    "emergency_contact_relation",
    "emergency_contact_phone_e164",
    "born_on",
)
EVENTS_LIMIT = 500


async def member_facts(ctx: RequestContext, member: UUID) -> tuple[str, date | None, bool] | None:
    found = await ctx.db.get(StaffMember, member)
    if found is None:
        return None
    has_pay = (
        await ctx.db.scalar(select(StaffPay.id).where(StaffPay.staff_member_id == member))
        is not None
    )
    return found.employment_status.value, found.left_on, has_pay


async def account_of_member(ctx: RequestContext, member: UUID) -> UUID | None:
    return await ctx.db.scalar(select(StaffMember.account_id).where(StaffMember.id == member))


async def export_person(ctx: RequestContext, member: UUID, reveal: bool) -> dict[str, Any]:
    found = await ctx.db.get(StaffMember, member)
    if found is None:
        raise NotFound("staff.not_found", "There is no such person here.")
    departments = await ctx.db.scalars(
        select(StaffDepartment.department_id).where(StaffDepartment.staff_member_id == member)
    )
    events = await ctx.db.scalars(
        select(StaffEvent)
        .where(StaffEvent.staff_member_id == member)
        .order_by(StaffEvent.occurred_at.desc(), StaffEvent.id.desc())
        .limit(EVENTS_LIMIT)
    )
    pay = await ctx.db.scalar(select(StaffPay).where(StaffPay.staff_member_id == member))
    sealed: dict[str, Any] = {}
    on_file: dict[str, bool] = {}
    if pay is not None:
        for field in PayField:
            name = COLUMN[field]
            value = getattr(pay, f"{name}_encrypted")
            on_file[name] = value is not None
            if reveal and value is not None:
                sealed[name] = await unseal(
                    ctx, value, "staff_pay_details", f"{name}_encrypted", pay.id
                )
        await _note_reveal(ctx, member, reveal)
    return {
        "record": plain(found, PERSONAL),
        "department_ids": sorted(str(d) for d in departments),
        "history": plain_all(events, ("kind", "occurred_at")),
        "pay": None
        if pay is None
        else {
            "on_file": on_file,
            "sealed_values": sealed if reveal else "withheld without a fresh step-up",
            "bank_ifsc": pay.bank_ifsc if reveal else None,
            "bank_account_name": pay.bank_account_name if reveal else None,
            "tax_regime": pay.tax_regime.value,
            "annual_ctc": f"{pay.annual_ctc:.2f}" if reveal else None,
        },
    }


async def _note_reveal(ctx: RequestContext, member: UUID, reveal: bool) -> None:
    if reveal:
        await record(ctx, "staff.pay_exported", ctx.user_id, {"staff": str(member)})


def _clean(changes: dict[str, str | None]) -> dict[str, Any]:
    clean: dict[str, Any] = {}
    problems: dict[str, str] = {}
    for name, raw in changes.items():
        if name not in CORRECTABLE:
            problems[name] = "That detail cannot be corrected here."
            continue
        text = None if raw is None or not raw.strip() else raw
        if text is None:
            clean[name] = None
        elif name == "full_name":
            clean[name] = rules.squash(text)
        elif name == "personal_email":
            normal = rules.normal_email(text)
            if normal is None:
                problems[name] = "Enter a valid email address."
            clean[name] = normal
        elif name in {"phone_e164", "emergency_contact_phone_e164"}:
            number = rules.normal_phone(text)
            if number is None:
                problems[name] = "Enter a phone number like +919876543210."
            clean[name] = number
        elif name == "born_on":
            try:
                clean[name] = date.fromisoformat(text)
            except ValueError:
                problems[name] = "Enter a date like 1994-03-21."
        else:
            clean[name] = rules.squash(text)
    if problems:
        raise Invalid(
            "staff.correction_invalid", "Some corrections are not valid.", fields=problems
        )
    return clean


async def correct_person(
    ctx: RequestContext, member: UUID, changes: dict[str, str | None]
) -> list[str]:
    clean = _clean(changes)
    found = await ctx.db.scalar(
        select(StaffMember).where(StaffMember.id == member).with_for_update()
    )
    if found is None:
        raise NotFound("staff.not_found", "There is no such person here.")
    if "born_on" in clean and clean["born_on"] is not None and clean["born_on"] >= today_in(ctx):
        raise Invalid(
            "staff.born_in_future",
            "The date of birth must be in the past.",
            fields={"born_on": "Choose a past day."},
        )
    for name, value in clean.items():
        setattr(found, name, value)
    await ctx.db.flush()
    return sorted(clean)


async def erase_contact_details(ctx: RequestContext, member: UUID) -> None:
    await ctx.db.execute(
        update(StaffMember)
        .where(StaffMember.id == member)
        .values(
            phone_e164=None,
            personal_email=None,
            address_note=None,
            emergency_contact_name=None,
            emergency_contact_relation=None,
            emergency_contact_phone_e164=None,
            born_on=None,
        )
    )


async def erase_employment_record(ctx: RequestContext, member: UUID, with_pay: bool) -> None:
    await ctx.db.execute(
        update(StaffMember)
        .where(StaffMember.id == member)
        .values(
            full_name=ERASED_NAME,
            work_email=None,
            employee_code=None,
            leaving_reason_note=None,
        )
    )
    if with_pay:
        await ctx.db.execute(
            update(StaffPay)
            .where(StaffPay.staff_member_id == member)
            .values(
                pan_encrypted=None,
                pan_lookup=None,
                aadhaar_encrypted=None,
                aadhaar_lookup=None,
                uan_encrypted=None,
                uan_lookup=None,
                esic_number_encrypted=None,
                esic_number_lookup=None,
                bank_account_encrypted=None,
                bank_account_lookup=None,
                bank_ifsc=None,
                bank_account_name=None,
            )
        )
