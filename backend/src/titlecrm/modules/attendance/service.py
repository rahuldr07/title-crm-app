from datetime import date, datetime, time, timedelta
from decimal import Decimal
from enum import StrEnum
from uuid import UUID, uuid7

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core import live
from titlecrm.core.context import RequestContext
from titlecrm.core.dates import start_of_day
from titlecrm.core.errors import Conflict, Invalid, NotFound, refused
from titlecrm.core.jobs import defer
from titlecrm.modules.attendance import rules
from titlecrm.modules.attendance.loading import (
    compute_days,
    config,
    correction_out,
    decider_of,
    live_sites,
    lock_person,
    my_member,
    overtime_out,
    parties,
    person,
    punch_out,
    set_place,
    shift_out,
    site_out,
    slots_for,
    swap_out,
    work_day_for,
    zone_and_today,
)
from titlecrm.modules.attendance.models import (
    AttendanceSettings,
    Correction,
    CoverResponse,
    Decision,
    LateReview,
    OvertimeClaim,
    Punch,
    PunchSource,
    RosterDay,
    RosterEntry,
    RosterSource,
    Shift,
    ShiftSwap,
    Site,
)
from titlecrm.modules.attendance.schemas import (
    CorrectionCreate,
    CorrectionOut,
    DecisionCreate,
    EntrySet,
    LateReasonCreate,
    LateWaive,
    LocationSet,
    OvertimeCreate,
    OvertimeOut,
    PatternSet,
    PunchCreate,
    PunchOut,
    SettingsOut,
    SettingsUpdate,
    ShiftCreate,
    ShiftOut,
    ShiftUpdate,
    SiteCreate,
    SiteOut,
    SiteUpdate,
    SwapCreate,
    SwapOut,
    SwapResponse,
)
from titlecrm.modules.staff import Colleague

MOST_BACK_DAYS = 62
CORRECTION_SPAN = timedelta(hours=36)
OPEN = "That request has already been decided."
STOP_WORK = "orders.stop_work"


class WorkStop(StrEnum):
    CHECKED_OUT = "checked_out"
    SHIFT_ENDED = "shift_ended"


def _parse_clock(value: str) -> time:
    return time(int(value[:2]), int(value[3:]))


async def _site(ctx: RequestContext, site_id: UUID) -> Site:
    found = await ctx.db.scalar(select(Site).where(Site.id == site_id, Site.removed_at.is_(None)))
    if found is None:
        raise NotFound("attendance.site_not_found", "There is no such site.")
    return found


async def create_site(ctx: RequestContext, body: SiteCreate) -> SiteOut:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.create_site")
    made = Site(
        tenant_id=ctx.tenant_id,
        name=body.name,
        latitude=Decimal(str(body.latitude)),
        longitude=Decimal(str(body.longitude)),
        radius_metres=body.radius_metres,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return site_out(made)


async def change_site(ctx: RequestContext, site_id: UUID, body: SiteUpdate) -> SiteOut:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.change_site")
    found = await _site(ctx, site_id)
    changes = body.model_dump(exclude_unset=True)
    for key, value in changes.items():
        if value is None:
            raise Invalid("attendance.site_field", f"{key} cannot be cleared.")
        setattr(found, key, Decimal(str(value)) if key in {"latitude", "longitude"} else value)
    await ctx.db.flush()
    return site_out(found)


async def remove_site(ctx: RequestContext, site_id: UUID) -> None:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.remove_site")
    (await _site(ctx, site_id)).removed_at = ctx.now
    await ctx.db.flush()


async def _shift(ctx: RequestContext, shift_id: UUID) -> Shift:
    found = await ctx.db.scalar(
        select(Shift).where(Shift.id == shift_id, Shift.retired_at.is_(None))
    )
    if found is None:
        raise NotFound("attendance.shift_not_found", "There is no such shift.")
    return found


async def create_shift(ctx: RequestContext, body: ShiftCreate) -> ShiftOut:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.create_shift")
    taken = await ctx.db.scalar(select(Shift.id).where(Shift.code == body.code))
    if taken is not None:
        raise Conflict("attendance.shift_code_taken", "A shift already uses that code.")
    made = Shift(
        tenant_id=ctx.tenant_id,
        code=body.code,
        name=body.name,
        starts_time=_parse_clock(body.starts_at),
        duration_minutes=body.duration_minutes,
        colour=body.colour,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return shift_out(made)


async def change_shift(ctx: RequestContext, shift_id: UUID, body: ShiftUpdate) -> ShiftOut:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.change_shift")
    found = await _shift(ctx, shift_id)
    changes = body.model_dump(exclude_unset=True)
    if changes.get("name", "x") is None or changes.get("starts_at", "x") is None:
        raise Invalid("attendance.shift_field", "A shift's name and start cannot be cleared.")
    if changes.get("duration_minutes", 60) is None:
        raise Invalid("attendance.shift_field", "A shift's length cannot be cleared.")
    if "starts_at" in changes:
        changes["starts_time"] = _parse_clock(changes.pop("starts_at"))
    for key, value in changes.items():
        setattr(found, key, value)
    await ctx.db.flush()
    return shift_out(found)


async def retire_shift(ctx: RequestContext, shift_id: UUID) -> None:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.retire_shift")
    found = await _shift(ctx, shift_id)
    used = await ctx.db.scalar(select(RosterDay.id).where(RosterDay.shift_id == shift_id).limit(1))
    if used is not None:
        raise Conflict("attendance.shift_in_use", "Someone's weekly roster still uses this shift.")
    found.retired_at = ctx.now
    await ctx.db.flush()


async def set_pattern(ctx: RequestContext, body: PatternSet) -> None:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.set_pattern")
    await person(ctx, body.staff_member_id)
    for shift_id in {s for s in body.days.values() if s is not None}:
        await _shift(ctx, shift_id)
    for weekday, shift_id in body.days.items():
        await ctx.db.execute(
            insert(RosterDay)
            .values(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                staff_member_id=body.staff_member_id,
                weekday=weekday,
                shift_id=shift_id,
            )
            .on_conflict_do_update(
                index_elements=["tenant_id", "staff_member_id", "weekday"],
                set_={"shift_id": shift_id},
            )
        )


async def _write_entry(
    ctx: RequestContext, member: UUID, on: date, shift_id: UUID | None, source: RosterSource
) -> None:
    await ctx.db.execute(
        insert(RosterEntry)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=member,
            work_on=on,
            shift_id=shift_id,
            source=source,
        )
        .on_conflict_do_update(
            index_elements=["tenant_id", "staff_member_id", "work_on"],
            set_={"shift_id": shift_id, "source": source},
        )
    )


async def set_entry(ctx: RequestContext, body: EntrySet) -> None:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.set_entry")
    await person(ctx, body.staff_member_id)
    if body.shift_id is not None:
        await _shift(ctx, body.shift_id)
    await _write_entry(ctx, body.staff_member_id, body.work_on, body.shift_id, RosterSource.CHANGE)


async def change_settings(ctx: RequestContext, body: SettingsUpdate) -> SettingsOut:
    ctx.require("attendance.manage")
    await ctx.set_command("attendance.change_settings")
    values = body.model_dump()
    await ctx.db.execute(
        insert(AttendanceSettings)
        .values(id=uuid7(), tenant_id=ctx.tenant_id, **values)
        .on_conflict_do_update(index_elements=["tenant_id"], set_=values)
    )
    return SettingsOut(**values)


async def punch(ctx: RequestContext, body: PunchCreate) -> PunchOut:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.punch")
    member = await my_member(ctx)
    await lock_person(ctx, member)
    latest = await ctx.db.scalar(
        select(Punch)
        .where(Punch.staff_member_id == member)
        .order_by(Punch.punched_at.desc())
        .limit(1)
    )
    mark = rules.Mark(latest.direction, latest.punched_at) if latest else None
    open_now = rules.is_open(mark, ctx.now)
    if body.direction is rules.Direction.IN and open_now:
        raise Conflict("attendance.already_in", "You are already checked in.")
    if body.direction is rules.Direction.OUT and not open_now:
        raise Conflict("attendance.not_in", "Check in first.")
    sites = await live_sites(ctx)
    located = body.location_consent and body.latitude is not None
    placement = rules.place(
        body.latitude if located else None,
        body.longitude if located else None,
        [
            rules.SiteSpec(s.id, float(s.latitude), float(s.longitude), s.radius_metres)
            for s in sites
        ],
    )
    work_on = (
        latest.work_on
        if latest and body.direction is rules.Direction.OUT
        else await work_day_for(ctx, member, ctx.now)
    )
    first_of_day = (
        await ctx.db.scalar(
            select(Punch.id)
            .where(Punch.staff_member_id == member, Punch.work_on == work_on)
            .limit(1)
        )
        is None
    )
    made = Punch(
        tenant_id=ctx.tenant_id,
        staff_member_id=member,
        direction=body.direction,
        punched_at=ctx.now,
        work_on=work_on,
        source=PunchSource.APP,
        location_consent=body.location_consent,
        latitude=Decimal(str(body.latitude)) if located and body.latitude is not None else None,
        longitude=Decimal(str(body.longitude)) if located and body.longitude is not None else None,
        accuracy_metres=body.accuracy_metres if located else None,
        site_id=placement.site_id,
        flag_reason=placement.flag,
        created_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    if ctx.user_id is not None:
        await live.publish(ctx, "chat", {"kind": "presence", "account": str(ctx.user_id)})
    if first_of_day:
        await set_place(
            ctx,
            member,
            work_on,
            body.location or rules.WorkLocation.OFFICE,
            keep=body.location is None,
        )
    await ctx.db.flush()
    if ctx.user_id is not None and body.direction is rules.Direction.OUT:
        await defer(
            ctx,
            STOP_WORK,
            account_id=ctx.user_id,
            reason=WorkStop.CHECKED_OUT,
            before=ctx.now,
            ended_at=ctx.now,
        )
    elif ctx.user_id is not None and latest is not None and latest.direction is rules.Direction.IN:
        await defer(
            ctx, STOP_WORK, account_id=ctx.user_id, reason=WorkStop.SHIFT_ENDED, before=ctx.now
        )
    return punch_out(made)


async def set_location(ctx: RequestContext, body: LocationSet) -> None:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.set_location")
    member = await my_member(ctx)
    await lock_person(ctx, member)
    current = {await work_day_for(ctx, member, ctx.now)}
    latest = await ctx.db.scalar(
        select(Punch)
        .where(Punch.staff_member_id == member)
        .order_by(Punch.punched_at.desc())
        .limit(1)
    )
    if latest is not None and rules.is_open(
        rules.Mark(latest.direction, latest.punched_at), ctx.now
    ):
        current.add(latest.work_on)
    if body.work_on not in current:
        raise Conflict(
            "attendance.location_past_day",
            "That day is over. Ask for a correction to change where you worked.",
        )
    await set_place(ctx, member, body.work_on, body.location)


async def _past_day(ctx: RequestContext, on: date) -> None:
    _, today = await zone_and_today(ctx)
    if on > today:
        raise Invalid("attendance.future_day", "That day has not happened yet.")
    if (today - on).days > MOST_BACK_DAYS:
        raise Invalid("attendance.too_old", f"Ask within {MOST_BACK_DAYS} days of the day.")


async def _check_against_punches(
    ctx: RequestContext,
    member: UUID,
    work_on: date,
    claim: tuple[str, datetime | None, datetime | None],
) -> None:
    kind, claimed_in, claimed_out = claim
    punches = list(
        await ctx.db.scalars(
            select(Punch)
            .where(Punch.staff_member_id == member, Punch.work_on == work_on)
            .order_by(Punch.punched_at)
        )
    )
    ins = [p.punched_at for p in punches if p.direction is rules.Direction.IN]
    outs = [p.punched_at for p in punches if p.direction is rules.Direction.OUT]
    clash = bool(punches) and (
        kind == "no_punch"
        or (kind == "missed_in" and len(ins) >= len(outs))
        or (kind == "missed_out" and len(outs) >= len(ins))
    )
    if clash:
        raise Conflict(
            "attendance.correction_conflicts",
            "That day already has punches that this correction would duplicate.",
        )
    if kind == "missed_out" and claimed_out is not None and ins and claimed_out <= max(ins):
        raise Invalid("attendance.correction_order", "The time you left must be after you came in.")
    if (
        kind == "missed_in"
        and claimed_in is not None
        and punches
        and claimed_in >= punches[0].punched_at
    ):
        raise Invalid(
            "attendance.correction_order",
            "The time you came in must be before your first punch.",
        )


async def _need_punches(ctx: RequestContext, member: UUID, work_on: date) -> None:
    found = await ctx.db.scalar(
        select(Punch.id).where(Punch.staff_member_id == member, Punch.work_on == work_on).limit(1)
    )
    if found is None:
        raise Conflict(
            "attendance.correction_no_punches",
            "That day has no punches, so there is no place of work to correct.",
        )


async def request_correction(ctx: RequestContext, body: CorrectionCreate) -> CorrectionOut:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.request_correction")
    member = await my_member(ctx)
    await _past_day(ctx, body.work_on)
    problem = rules.check_correction(
        body.kind.value, body.claimed_in_at, body.claimed_out_at, body.location
    )
    if problem is not None:
        raise refused(problem)
    tz, _ = await zone_and_today(ctx)
    base = start_of_day(body.work_on, tz)
    for claimed in (body.claimed_in_at, body.claimed_out_at):
        if claimed is not None and claimed > ctx.now:
            raise Invalid("attendance.correction_future", "A claimed time cannot be in the future.")
        if (
            claimed is not None
            and not base - timedelta(hours=12) <= claimed <= base + CORRECTION_SPAN
        ):
            raise Invalid("attendance.correction_range", "The time is too far from that day.")
    await lock_person(ctx, member)
    if rules.only_location(body.location, body.claimed_in_at, body.claimed_out_at):
        await _need_punches(ctx, member, body.work_on)
    else:
        await _check_against_punches(
            ctx, member, body.work_on, (body.kind.value, body.claimed_in_at, body.claimed_out_at)
        )
    open_one = await ctx.db.scalar(
        select(Correction.id).where(
            Correction.staff_member_id == member,
            Correction.work_on == body.work_on,
            Correction.decision.is_(None),
        )
    )
    if open_one is not None:
        raise Conflict("attendance.correction_open", "A correction for that day is waiting.")
    made = Correction(
        tenant_id=ctx.tenant_id,
        staff_member_id=member,
        work_on=body.work_on,
        kind=body.kind,
        claimed_in_at=body.claimed_in_at,
        claimed_out_at=body.claimed_out_at,
        location=body.location,
        reason=body.reason,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return correction_out(made, await person(ctx, member), None)


async def _check_decision(ctx: RequestContext, involved: list[UUID], subject: Colleague) -> None:
    problem = rules.check_decider(await decider_of(ctx), involved, subject.department_ids)
    if problem is not None:
        raise refused(problem)


async def _open_claim[T: Correction | OvertimeClaim | ShiftSwap](
    ctx: RequestContext, model: type[T], claim_id: UUID, missing: tuple[str, str]
) -> T:
    found = await ctx.db.scalar(select(model).where(model.id == claim_id).with_for_update())
    if found is None:
        raise NotFound(*missing)
    if found.decision is not None:
        raise Conflict("attendance.already_decided", OPEN)
    return found


def _stamp(
    ctx: RequestContext, row: Correction | OvertimeClaim | ShiftSwap, body: DecisionCreate
) -> None:
    row.decision = body.decision
    row.decided_at = ctx.now
    row.decided_by_id = ctx.user_id
    row.decision_note = body.note


async def decide_correction(ctx: RequestContext, correction_id: UUID, body: DecisionCreate) -> None:
    ctx.require("attendance.approve_corrections")
    await ctx.set_command("attendance.decide_correction")
    found = await _open_claim(
        ctx,
        Correction,
        correction_id,
        ("attendance.correction_not_found", "There is no such correction."),
    )
    subject = await person(ctx, found.staff_member_id)
    await _check_decision(ctx, parties(subject), subject)
    _stamp(ctx, found, body)
    if body.decision is Decision.APPROVED:
        await lock_person(ctx, found.staff_member_id)
        if rules.only_location(found.location, found.claimed_in_at, found.claimed_out_at):
            await _need_punches(ctx, found.staff_member_id, found.work_on)
        else:
            await _check_against_punches(
                ctx,
                found.staff_member_id,
                found.work_on,
                (found.kind.value, found.claimed_in_at, found.claimed_out_at),
            )
        for direction, at in (
            (rules.Direction.IN, found.claimed_in_at),
            (rules.Direction.OUT, found.claimed_out_at),
        ):
            if at is not None:
                ctx.db.add(
                    Punch(
                        tenant_id=ctx.tenant_id,
                        staff_member_id=found.staff_member_id,
                        direction=direction,
                        punched_at=at,
                        work_on=found.work_on,
                        source=PunchSource.CORRECTION,
                        created_by_id=ctx.user_id,
                    )
                )
        if found.location is not None:
            await set_place(ctx, found.staff_member_id, found.work_on, found.location)
    await ctx.db.flush()


async def claim_overtime(ctx: RequestContext, body: OvertimeCreate) -> OvertimeOut:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.claim_overtime")
    member = await my_member(ctx)
    await _past_day(ctx, body.work_on)
    await lock_person(ctx, member)
    settings = await config(ctx)
    (day,) = await compute_days(ctx, [member], body.work_on, body.work_on)
    first = body.work_on.replace(day=1)
    following = (first + timedelta(days=32)).replace(day=1)
    claimed = await ctx.db.scalar(
        select(func.coalesce(func.sum(OvertimeClaim.minutes), 0)).where(
            OvertimeClaim.staff_member_id == member,
            OvertimeClaim.work_on >= first,
            OvertimeClaim.work_on < following,
            OvertimeClaim.decision.is_distinct_from(Decision.REFUSED),
        )
    )
    problem = rules.check_overtime(
        body.minutes,
        day.record.overtime_minutes,
        settings.overtime_min_minutes,
        int(claimed or 0),
        settings.overtime_monthly_cap_minutes,
    )
    if problem is not None:
        raise refused(problem)
    live = await ctx.db.scalar(
        select(OvertimeClaim.id).where(
            OvertimeClaim.staff_member_id == member,
            OvertimeClaim.work_on == body.work_on,
            OvertimeClaim.decision.is_distinct_from(Decision.REFUSED),
        )
    )
    if live is not None:
        raise Conflict("attendance.overtime_claimed", "Overtime for that day is already claimed.")
    made = OvertimeClaim(
        tenant_id=ctx.tenant_id,
        staff_member_id=member,
        work_on=body.work_on,
        minutes=body.minutes,
        computed_minutes=day.record.overtime_minutes,
        reason=body.reason,
    )
    if not settings.overtime_needs_approval:
        made.decision = Decision.APPROVED
        made.decided_at = ctx.now
        made.decision_note = "Approval is not required."
    ctx.db.add(made)
    await ctx.db.flush()
    return overtime_out(made, await person(ctx, member), None)


async def decide_overtime(ctx: RequestContext, claim_id: UUID, body: DecisionCreate) -> None:
    ctx.require("attendance.approve_overtime")
    await ctx.set_command("attendance.decide_overtime")
    found = await _open_claim(
        ctx,
        OvertimeClaim,
        claim_id,
        ("attendance.overtime_not_found", "There is no such overtime claim."),
    )
    subject = await person(ctx, found.staff_member_id)
    await _check_decision(ctx, parties(subject), subject)
    _stamp(ctx, found, body)
    await ctx.db.flush()


async def request_swap(ctx: RequestContext, body: SwapCreate) -> SwapOut:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.request_swap")
    member = await my_member(ctx)
    _, today = await zone_and_today(ctx)
    if body.work_on < today:
        raise Invalid("attendance.swap_past", "Choose today or a later day.")
    cover = await person(ctx, body.cover_staff_member_id)
    if cover.id == member or cover.status == "left":
        raise Invalid("attendance.swap_cover", "Choose someone else who still works here.")
    await lock_person(ctx, member)
    taken = await ctx.db.scalar(
        select(ShiftSwap.id).where(
            ShiftSwap.requester_staff_member_id == member,
            ShiftSwap.work_on == body.work_on,
            ShiftSwap.decision.is_(None),
        )
    )
    if taken is not None:
        raise Conflict("attendance.swap_open", "A swap for that day is waiting.")
    made = ShiftSwap(
        tenant_id=ctx.tenant_id,
        requester_staff_member_id=member,
        cover_staff_member_id=cover.id,
        work_on=body.work_on,
        reason=body.reason,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return swap_out(made, await person(ctx, member), cover, None)


async def respond_to_swap(ctx: RequestContext, swap_id: UUID, body: SwapResponse) -> None:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.respond_to_swap")
    member = await my_member(ctx)
    found = await ctx.db.scalar(select(ShiftSwap).where(ShiftSwap.id == swap_id).with_for_update())
    if found is None or found.cover_staff_member_id != member:
        raise NotFound("attendance.swap_not_found", "There is no such swap waiting for you.")
    if found.decision is not None or found.cover_response is not None:
        raise Conflict("attendance.already_decided", OPEN)
    found.cover_response = CoverResponse.AGREED if body.agree else CoverResponse.DECLINED
    found.cover_responded_at = ctx.now
    if not body.agree:
        found.decision = Decision.REFUSED
        found.decided_at = ctx.now
        found.decided_by_id = ctx.user_id
        found.decision_note = "The cover declined."
    await ctx.db.flush()


async def decide_swap(ctx: RequestContext, swap_id: UUID, body: DecisionCreate) -> None:
    ctx.require("attendance.approve_swaps")
    await ctx.set_command("attendance.decide_swap")
    found = await _open_claim(
        ctx, ShiftSwap, swap_id, ("attendance.swap_not_found", "There is no such swap.")
    )
    requester = await person(ctx, found.requester_staff_member_id)
    cover = await person(ctx, found.cover_staff_member_id)
    both = parties(requester, cover)
    await _check_decision(ctx, both, requester)
    await _check_decision(ctx, both, cover)
    if body.decision is Decision.APPROVED:
        if found.cover_response is not CoverResponse.AGREED:
            raise Conflict("attendance.cover_not_agreed", "The cover has not agreed yet.")
        _, today = await zone_and_today(ctx)
        if found.work_on < today:
            raise Conflict("attendance.swap_expired", "That day has passed.")
        for locked in sorted([requester.id, cover.id]):
            await lock_person(ctx, locked)
        slots = await slots_for(ctx, [requester.id, cover.id], found.work_on, found.work_on)
        mine = slots[(requester.id, found.work_on)]
        theirs = slots[(cover.id, found.work_on)]
        if mine is None:
            raise Conflict("attendance.swap_no_shift", "The requester has no shift that day.")
        busy = await ctx.db.scalar(
            select(ShiftSwap.id).where(
                ShiftSwap.id != found.id,
                ShiftSwap.work_on == found.work_on,
                ShiftSwap.decision.is_(None),
                ShiftSwap.requester_staff_member_id.in_([requester.id, cover.id])
                | ShiftSwap.cover_staff_member_id.in_([requester.id, cover.id]),
            )
        )
        if busy is not None:
            raise Conflict("attendance.swap_busy", "Either person has another swap open that day.")
        await _write_entry(
            ctx, requester.id, found.work_on, theirs.shift_id if theirs else None, RosterSource.SWAP
        )
        await _write_entry(
            ctx, cover.id, found.work_on, mine.shift_id if mine else None, RosterSource.SWAP
        )
    _stamp(ctx, found, body)
    await ctx.db.flush()


async def add_late_reason(ctx: RequestContext, body: LateReasonCreate) -> None:
    ctx.require("attendance.punch")
    await ctx.set_command("attendance.add_late_reason")
    member = await my_member(ctx)
    await _past_day(ctx, body.work_on)
    await ctx.db.execute(
        insert(LateReview)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=member,
            work_on=body.work_on,
            reason=body.reason,
        )
        .on_conflict_do_update(
            index_elements=["tenant_id", "staff_member_id", "work_on"],
            set_={"reason": body.reason},
        )
    )


async def waive_late(ctx: RequestContext, body: LateWaive) -> None:
    ctx.require("attendance.approve_corrections")
    await ctx.set_command("attendance.waive_late")
    subject = await person(ctx, body.staff_member_id)
    await _check_decision(ctx, parties(subject), subject)
    values = {"waived": body.waived, "waived_by_id": ctx.user_id if body.waived else None}
    await ctx.db.execute(
        insert(LateReview)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=subject.id,
            work_on=body.work_on,
            **values,
        )
        .on_conflict_do_update(
            index_elements=["tenant_id", "staff_member_id", "work_on"], set_=values
        )
    )
