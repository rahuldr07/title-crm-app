from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from scripts.seed_base import (
    SMALL_ATTENDANCE_PEOPLE,
    STAFF_ZONE,
    Seeder,
    build,
    scaled_leads,
    scaled_staff,
)
from scripts.seed_data import ADMIN_KEY, HOLIDAYS, SHIFTS, SITES
from titlecrm.modules.attendance import service as attendance_service
from titlecrm.modules.attendance.schemas import (
    CorrectionCreate,
    DecisionCreate,
    PatternSet,
    PunchCreate,
    ShiftCreate,
    SiteCreate,
    SwapCreate,
    SwapResponse,
)
from titlecrm.modules.leads import service as leads_service
from titlecrm.modules.leads.schemas import (
    ActivityCreate,
    ContactIn,
    LeadCreate,
    LeadLose,
    LeadSettingsUpdate,
)

LATE_EVERY = 6
LATE_MINUTES = 25
LEAVE_AFTER = timedelta(minutes=5)
WEEKDAYS = range(1, 6)
WEEKEND = (6, 7)
FOLLOW_UP_AGO = timedelta(days=1)
STALE_WARN = 14
STALE_BAD = 30
SWAP_AHEAD = timedelta(days=3)
MISSING_OUT_PERSON = 0
PENDING_PERSON = 1
SWAP_PERSON = 2
COVER_PERSON = 3


async def leads(seed: Seeder) -> None:
    await seed.call(
        None,
        None,
        leads_service.change_settings,
        build(LeadSettingsUpdate, stale_warn_days=STALE_WARN, stale_bad_days=STALE_BAD),
    )
    for spec in scaled_leads(seed.options.scale):
        first, *rest = [(seed.shifted(n.at), n.text) for n in spec.notes]
        follow_up = (seed.anchor - FOLLOW_UP_AGO).date().isoformat() if spec.flagged else None
        made = await seed.call(
            seed.admin,
            first[0],
            leads_service.create_lead,
            build(
                LeadCreate,
                company_name=spec.company,
                location_note=spec.location,
                status=spec.status if spec.status != "lost" else "contacted",
                owner_id=seed.admin,
                next_follow_up_on=follow_up,
                flagged=spec.flagged,
                first_note=first[1],
                contacts=[
                    build(
                        ContactIn,
                        full_name=c.name,
                        email=c.email,
                        phone=c.phone,
                        role=c.role,
                        is_main=c.main,
                    )
                    for c in spec.contacts
                ],
            ),
        )
        seed.counts["leads"] += 1
        for at, text in rest:
            await seed.call(
                seed.admin,
                at,
                leads_service.add_activity,
                made.id,
                build(ActivityCreate, kind="note", summary=text, occurred_at=at),
            )
        if spec.status == "lost":
            await seed.call(
                seed.admin,
                seed.anchor,
                leads_service.lose_lead,
                made.id,
                build(LeadLose, reason="Went with an incumbent who dropped their price"),
            )


def local_start(day: date, clock: str) -> datetime:
    hours, minutes = clock.split(":")
    zone = ZoneInfo(STAFF_ZONE)
    return datetime.combine(day, time(int(hours), int(minutes)), zone).astimezone(UTC)


def working_days(seed: Seeder) -> list[date]:
    zone = ZoneInfo(STAFF_ZONE)
    today = seed.anchor.astimezone(zone).date()
    holidays = {h.day for h in HOLIDAYS}
    found: list[date] = []
    day = today - timedelta(days=1)
    while len(found) < seed.options.attendance_days:
        if day.isoweekday() in WEEKDAYS and day not in holidays:
            found.append(day)
        day -= timedelta(days=1)
    return sorted(found)


async def punch(seed: Seeder, who: str, at: datetime, direction: str) -> None:
    await seed.call(
        seed.accounts[who], at, attendance_service.punch, build(PunchCreate, direction=direction)
    )
    seed.counts["punches"] += 1


async def rosters(seed: Seeder) -> dict[str, tuple[str, int]]:
    shifts = {}
    for spec in SHIFTS:
        made = await seed.call(
            None,
            None,
            attendance_service.create_shift,
            build(
                ShiftCreate,
                code=spec.key,
                name=spec.name,
                starts_at=spec.starts,
                duration_minutes=spec.minutes,
            ),
        )
        shifts[spec.key] = made.id
        seed.counts["shifts"] += 1
    for site in SITES:
        await seed.call(
            None,
            None,
            attendance_service.create_site,
            build(
                SiteCreate,
                name=site.name,
                latitude=site.latitude,
                longitude=site.longitude,
                radius_metres=site.radius,
            ),
        )
        seed.counts["sites"] += 1
    starts: dict[str, tuple[str, int]] = {}
    for person in scaled_staff(seed.options.scale):
        if person.key == ADMIN_KEY:
            continue
        days = dict.fromkeys(WEEKDAYS, shifts[person.shift]) | dict.fromkeys(WEEKEND)
        await seed.call(
            None,
            None,
            attendance_service.set_pattern,
            build(PatternSet, staff_member_id=seed.members[person.key], days=days),
        )
        spec = next(s for s in SHIFTS if s.key == person.shift)
        starts[person.key] = (spec.starts, spec.minutes)
    return starts


async def exceptions(seed: Seeder, who: list[str], starts: dict[str, tuple[str, int]]) -> None:
    last = working_days(seed)[-1]
    asked = local_start(last, starts[who[MISSING_OUT_PERSON]][0]) + timedelta(
        minutes=starts[who[MISSING_OUT_PERSON]][1]
    )
    pending_start, pending_minutes = starts[who[PENDING_PERSON]]
    for index, person_at in ((MISSING_OUT_PERSON, asked), (PENDING_PERSON, None)):
        key = who[index]
        claimed = person_at or local_start(last, pending_start) + timedelta(minutes=pending_minutes)
        correction = await seed.call(
            seed.accounts[key],
            seed.anchor,
            attendance_service.request_correction,
            build(
                CorrectionCreate,
                work_on=last.isoformat(),
                kind="missed_out",
                claimed_out_at=claimed,
                reason="Forgot to check out when I left",
            ),
        )
        seed.counts["corrections"] += 1
        if index == MISSING_OUT_PERSON:
            await seed.call(
                seed.admin,
                seed.anchor,
                attendance_service.decide_correction,
                correction.id,
                build(DecisionCreate, decision="approved"),
            )
    if len(who) <= COVER_PERSON:
        return
    swap = await seed.call(
        seed.accounts[who[SWAP_PERSON]],
        seed.anchor,
        attendance_service.request_swap,
        build(
            SwapCreate,
            cover_staff_member_id=seed.members[who[COVER_PERSON]],
            work_on=(seed.anchor + SWAP_AHEAD).astimezone(ZoneInfo(STAFF_ZONE)).date().isoformat(),
            reason="Family event",
        ),
    )
    await seed.call(
        seed.accounts[who[COVER_PERSON]],
        seed.anchor,
        attendance_service.respond_to_swap,
        swap.id,
        build(SwapResponse, agree=True),
    )
    seed.counts["swaps"] += 1


async def attendance(seed: Seeder) -> None:
    starts = await rosters(seed)
    who = list(starts)
    if seed.options.scale == "small":
        who = who[:SMALL_ATTENDANCE_PEOPLE]
    days = working_days(seed)
    for turn, key in enumerate(who):
        start, minutes = starts[key]
        for number, day in enumerate(days):
            opens = local_start(day, start)
            late = timedelta(minutes=LATE_MINUTES if (turn + number) % LATE_EVERY == 0 else 1)
            await punch(seed, key, opens + late, "in")
            missing_out = turn == MISSING_OUT_PERSON and day == days[-1]
            pending = turn == PENDING_PERSON and day == days[-1]
            if not (missing_out or pending):
                await punch(seed, key, opens + timedelta(minutes=minutes) + LEAVE_AFTER, "out")
    await exceptions(seed, who, starts)
