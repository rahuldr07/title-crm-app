from collections import defaultdict
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.modules.attendance import rules
from titlecrm.modules.attendance.models import (
    AttendanceSettings,
    Correction,
    LateReview,
    OvertimeClaim,
    Punch,
    RosterDay,
    RosterEntry,
    Shift,
    ShiftSwap,
    Site,
    WorkPlace,
)
from titlecrm.modules.attendance.schemas import (
    CorrectionOut,
    DayOut,
    OvertimeOut,
    PunchOut,
    ShiftOut,
    SiteOut,
    SwapOut,
)
from titlecrm.modules.company import staff_holidays, staff_zone
from titlecrm.modules.permissions import departments_of
from titlecrm.modules.staff import Colleague, colleagues, member_of_account

NO_RECORD = "Your account has no staff record, so there is no time clock for it."
LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")


@dataclass(frozen=True, slots=True)
class Config:
    late_grace_minutes: int = 10
    overtime_min_minutes: int = 15
    overtime_monthly_cap_minutes: int = 1200
    overtime_needs_approval: bool = True
    overtime_rate_bps: int = 20000


@dataclass(frozen=True, slots=True)
class Slot:
    shift_id: UUID
    name: str
    spec: rules.ShiftSpec


@dataclass(frozen=True, slots=True)
class Computed:
    staff_member_id: UUID
    record: rules.DayRecord
    slot: Slot | None
    flagged: bool
    holiday: bool
    location: rules.WorkLocation | None = None


async def config(ctx: RequestContext) -> Config:
    row = await ctx.db.scalar(select(AttendanceSettings))
    if row is None:
        return Config()
    return Config(
        row.late_grace_minutes,
        row.overtime_min_minutes,
        row.overtime_monthly_cap_minutes,
        row.overtime_needs_approval,
        row.overtime_rate_bps,
    )


async def zone_and_today(ctx: RequestContext) -> tuple[ZoneInfo, date]:
    tz = zone(await staff_zone(ctx))
    return tz, local_date(ctx.now, tz)


async def my_member(ctx: RequestContext) -> UUID:
    found = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    if found is None:
        raise Invalid("attendance.no_staff_record", NO_RECORD)
    return found


async def lock_person(ctx: RequestContext, member: UUID) -> None:
    await ctx.db.execute(LOCK, {"key": f"attendance:{ctx.tenant_id}:{member}"})


def clock(value: time) -> str:
    return value.strftime("%H:%M")


def shift_out(row: Shift) -> ShiftOut:
    end = datetime.combine(date(2000, 1, 1), row.starts_time) + timedelta(
        minutes=row.duration_minutes
    )
    return ShiftOut(
        id=row.id,
        code=row.code,
        name=row.name,
        starts_at=clock(row.starts_time),
        duration_minutes=row.duration_minutes,
        ends_at=clock(end.time()),
        crosses_midnight=end.date() > date(2000, 1, 1),
        colour=row.colour,
    )


def site_out(row: Site) -> SiteOut:
    return SiteOut(
        id=row.id,
        name=row.name,
        latitude=float(row.latitude),
        longitude=float(row.longitude),
        radius_metres=row.radius_metres,
    )


async def live_sites(ctx: RequestContext) -> list[Site]:
    return list(
        await ctx.db.scalars(
            select(Site).where(Site.removed_at.is_(None)).order_by(Site.name, Site.id)
        )
    )


type Pattern = dict[tuple[UUID, int], UUID | None]
type Entries = dict[tuple[UUID, date], RosterEntry]


async def roster_of(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> tuple[Pattern, Entries]:
    pattern = {
        (row.staff_member_id, row.weekday): row.shift_id
        for row in await ctx.db.scalars(
            select(RosterDay).where(RosterDay.staff_member_id.in_(members))
        )
    }
    entries = {
        (row.staff_member_id, row.work_on): row
        for row in await ctx.db.scalars(
            select(RosterEntry).where(
                RosterEntry.staff_member_id.in_(members),
                RosterEntry.work_on >= first,
                RosterEntry.work_on <= last,
            )
        )
    }
    return pattern, entries


def rostered(pattern: Pattern, entries: Entries, member: UUID, day: date) -> UUID | None:
    entry = entries.get((member, day))
    return entry.shift_id if entry else pattern.get((member, day.isoweekday()))


async def slots_for(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> dict[tuple[UUID, date], Slot | None]:
    found: dict[tuple[UUID, date], Slot | None] = {}
    if not members:
        return found
    shifts = {
        row.id: Slot(
            row.id, row.name, rules.ShiftSpec(row.code, row.starts_time, row.duration_minutes)
        )
        for row in await ctx.db.scalars(select(Shift))
    }
    pattern, entries = await roster_of(ctx, members, first, last)
    day = first
    while day <= last:
        for member in members:
            chosen = rostered(pattern, entries, member, day)
            found[(member, day)] = shifts.get(chosen) if chosen else None
        day += timedelta(days=1)
    return found


async def work_day_for(ctx: RequestContext, member: UUID, at: datetime) -> date:
    tz, _ = await zone_and_today(ctx)
    local = at.astimezone(tz).date()
    slots = await slots_for(ctx, [member], local - timedelta(days=1), local + timedelta(days=1))
    by_day = {day: slot.spec for (_, day), slot in slots.items() if slot is not None}
    return rules.assign_day(at, by_day, tz)


async def compute_days(
    ctx: RequestContext, members: Sequence[UUID], first: date, last: date
) -> list[Computed]:
    if not members:
        return []
    tz, _ = await zone_and_today(ctx)
    settings = await config(ctx)
    slots = await slots_for(ctx, members, first, last)
    holidays = await staff_holidays(ctx, first, last)
    marks: dict[tuple[UUID, date], list[rules.Mark]] = defaultdict(list)
    flagged: set[tuple[UUID, date]] = set()
    rows = await ctx.db.scalars(
        select(Punch).where(
            Punch.staff_member_id.in_(members), Punch.work_on >= first, Punch.work_on <= last
        )
    )
    for punch in rows:
        key = (punch.staff_member_id, punch.work_on)
        marks[key].append(rules.Mark(punch.direction, punch.punched_at))
        if punch.flag_reason is not None:
            flagged.add(key)
    places = {
        (row.staff_member_id, row.work_on): row.location
        for row in await ctx.db.scalars(
            select(WorkPlace).where(
                WorkPlace.staff_member_id.in_(members),
                WorkPlace.work_on >= first,
                WorkPlace.work_on <= last,
            )
        )
    }
    out: list[Computed] = []
    for member in members:
        day = first
        while day <= last:
            slot = slots.get((member, day))
            record = rules.day_record(
                day,
                slot.spec if slot else None,
                marks.get((member, day), []),
                rules.Clock(settings.late_grace_minutes, ctx.now, tz),
            )
            place = (
                places.get((member, day), rules.WorkLocation.OFFICE)
                if marks.get((member, day))
                else None
            )
            out.append(
                Computed(member, record, slot, (member, day) in flagged, day in holidays, place)
            )
            day += timedelta(days=1)
    return out


def day_out(item: Computed) -> DayOut:
    record = item.record
    return DayOut(
        staff_member_id=item.staff_member_id,
        work_on=record.work_on,
        status=record.status,
        shift_id=item.slot.shift_id if item.slot else None,
        shift_name=item.slot.name if item.slot else None,
        first_in=record.first_in,
        last_out=record.last_out,
        worked_minutes=record.worked_minutes,
        late_minutes=record.late_minutes,
        overtime_minutes=record.overtime_minutes,
        missing=record.missing,
        flagged=item.flagged,
        holiday=item.holiday,
        location=item.location,
    )


COMPANY = PermissionScope.COMPANY


async def decider_of(ctx: RequestContext) -> rules.Decider:
    account = ctx.user_id
    if account is None:
        raise Invalid("attendance.no_actor", "Only a signed-in person can decide this.")
    return rules.Decider(
        account_id=account,
        member_id=await member_of_account(ctx, account),
        is_admin=COMPANY in (ctx.scope_of("attendance.approve"), ctx.scope_of("attendance.roster")),
        departments=await departments_of(ctx, account),
    )


async def people_by_id(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, Colleague]:
    return {person.id: person for person in await colleagues(ctx, set(ids))}


async def visible_people(ctx: RequestContext) -> list[Colleague]:
    everyone = [p for p in await colleagues(ctx) if p.status != "left"]
    if COMPANY in (
        ctx.scope_of("attendance.view"),
        ctx.scope_of("attendance.approve"),
        ctx.scope_of("attendance.roster"),
    ):
        return everyone
    decider = await decider_of(ctx)
    return [
        p for p in everyone if p.id == decider.member_id or p.department_ids & decider.departments
    ]


async def person(ctx: RequestContext, member: UUID) -> Colleague:
    found = (await people_by_id(ctx, [member])).get(member)
    if found is None:
        raise NotFound("attendance.person_not_found", "There is no such person here.")
    return found


async def late_reviews(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> dict[tuple[UUID, date], LateReview]:
    rows = await ctx.db.scalars(
        select(LateReview).where(
            LateReview.staff_member_id.in_(members),
            LateReview.work_on >= first,
            LateReview.work_on <= last,
        )
    )
    return {(row.staff_member_id, row.work_on): row for row in rows}


def punch_out(row: Punch) -> PunchOut:
    return PunchOut(
        id=row.id,
        staff_member_id=row.staff_member_id,
        direction=row.direction,
        punched_at=row.punched_at,
        work_on=row.work_on,
        source=row.source.value,
        site_id=row.site_id,
        flag_reason=row.flag_reason,
        located=row.latitude is not None,
    )


def parties(*people: Colleague) -> list[UUID]:
    return [p.id for p in people] + [p.account_id for p in people if p.account_id]


def _allowed(decider: rules.Decider | None, subject: Colleague, *others: Colleague) -> bool:
    return (
        decider is not None
        and rules.check_decider(decider, parties(subject, *others), subject.department_ids) is None
    )


def correction_out(row: Correction, who: Colleague, decider: rules.Decider | None) -> CorrectionOut:
    return CorrectionOut(
        id=row.id,
        staff_member_id=row.staff_member_id,
        full_name=who.full_name,
        work_on=row.work_on,
        kind=row.kind,
        claimed_in_at=row.claimed_in_at,
        claimed_out_at=row.claimed_out_at,
        location=row.location,
        reason=row.reason,
        decision=row.decision,
        decided_at=row.decided_at,
        decided_by_id=row.decided_by_id,
        decision_note=row.decision_note,
        created_at=row.created_at,
        can_decide=row.decision is None and _allowed(decider, who),
    )


def overtime_out(row: OvertimeClaim, who: Colleague, decider: rules.Decider | None) -> OvertimeOut:
    return OvertimeOut(
        id=row.id,
        staff_member_id=row.staff_member_id,
        full_name=who.full_name,
        work_on=row.work_on,
        minutes=row.minutes,
        computed_minutes=row.computed_minutes,
        reason=row.reason,
        decision=row.decision,
        decided_at=row.decided_at,
        decided_by_id=row.decided_by_id,
        decision_note=row.decision_note,
        created_at=row.created_at,
        can_decide=row.decision is None and _allowed(decider, who),
    )


def swap_out(
    row: ShiftSwap, who: Colleague, cover: Colleague, decider: rules.Decider | None
) -> SwapOut:
    agreed = row.cover_response is not None and row.cover_response.value == "agreed"
    return SwapOut(
        id=row.id,
        requester_staff_member_id=who.id,
        requester_name=who.full_name,
        cover_staff_member_id=cover.id,
        cover_name=cover.full_name,
        work_on=row.work_on,
        reason=row.reason,
        cover_response=row.cover_response.value if row.cover_response else None,
        cover_responded_at=row.cover_responded_at,
        decision=row.decision,
        decided_at=row.decided_at,
        decided_by_id=row.decided_by_id,
        decision_note=row.decision_note,
        created_at=row.created_at,
        can_decide=row.decision is None and agreed and _allowed(decider, who, cover),
    )


async def set_place(
    ctx: RequestContext,
    member: UUID,
    on: date,
    location: rules.WorkLocation,
    keep: bool = False,
) -> None:
    made = insert(WorkPlace).values(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        staff_member_id=member,
        work_on=on,
        location=location,
    )
    keys = ["tenant_id", "staff_member_id", "work_on"]
    await ctx.db.execute(
        made.on_conflict_do_nothing(index_elements=keys)
        if keep
        else made.on_conflict_do_update(index_elements=keys, set_={"location": location})
    )


async def last_place(ctx: RequestContext, member: UUID) -> rules.WorkLocation | None:
    return await ctx.db.scalar(
        select(WorkPlace.location)
        .where(WorkPlace.staff_member_id == member)
        .order_by(WorkPlace.work_on.desc())
        .limit(1)
    )
