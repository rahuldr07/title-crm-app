import math
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from enum import StrEnum
from uuid import UUID
from zoneinfo import ZoneInfo

from titlecrm.core.floors import own_request
from titlecrm.core.refusal import Refusal, RefusalKind

EARTH_METRES = 6_371_000
EARLY = timedelta(hours=4)
LATE = timedelta(hours=4)
MAX_OPEN = timedelta(hours=20)
MOST_SHIFT_MINUTES = 960


class Direction(StrEnum):
    IN = "in"
    OUT = "out"


class WorkLocation(StrEnum):
    OFFICE = "office"
    HOME = "home"


class Flag(StrEnum):
    OUTSIDE_SITE = "outside_site"
    NO_LOCATION = "no_location"


class DayStatus(StrEnum):
    REST = "rest"
    UPCOMING = "upcoming"
    IN_PROGRESS = "in_progress"
    PRESENT = "present"
    ABSENT = "absent"
    MISSING_PUNCH = "missing_punch"


@dataclass(frozen=True, slots=True)
class Decider:
    account_id: UUID
    member_id: UUID | None
    is_admin: bool
    departments: frozenset[UUID]


@dataclass(frozen=True, slots=True)
class ShiftSpec:
    code: str
    starts: time
    duration_minutes: int


@dataclass(frozen=True, slots=True)
class Mark:
    direction: Direction
    at: datetime


@dataclass(frozen=True, slots=True)
class SiteSpec:
    id: UUID
    latitude: float
    longitude: float
    radius_metres: int


@dataclass(frozen=True, slots=True)
class Placement:
    site_id: UUID | None
    flag: Flag | None


@dataclass(frozen=True, slots=True)
class DayRecord:
    work_on: date
    shift_code: str | None
    first_in: datetime | None
    last_out: datetime | None
    worked_minutes: int
    late_minutes: int
    overtime_minutes: int
    missing: Direction | None
    status: DayStatus


@dataclass(frozen=True, slots=True)
class Availability:
    available: bool
    reason: str | None


def window(on: date, shift: ShiftSpec, tz: ZoneInfo) -> tuple[datetime, datetime]:
    start = datetime.combine(on, shift.starts, tz)
    return start, start + timedelta(minutes=shift.duration_minutes)


def assign_day(at: datetime, shifts: Mapping[date, ShiftSpec], tz: ZoneInfo) -> date:
    local = at.astimezone(tz).date()
    best: tuple[timedelta, date] | None = None
    for offset in (-1, 0, 1):
        day = local + timedelta(days=offset)
        shift = shifts.get(day)
        if shift is None:
            continue
        start, end = window(day, shift, tz)
        if start - EARLY <= at <= end + LATE:
            gap = abs(at - start)
            if best is None or gap < best[0]:
                best = (gap, day)
    return best[1] if best else local


def metres_between(a_lat: float, a_lng: float, b_lat: float, b_lng: float) -> int:
    d_lat = math.radians(b_lat - a_lat)
    d_lng = math.radians(b_lng - a_lng)
    h = (
        math.sin(d_lat / 2) ** 2
        + math.cos(math.radians(a_lat)) * math.cos(math.radians(b_lat)) * math.sin(d_lng / 2) ** 2
    )
    return round(2 * EARTH_METRES * math.asin(math.sqrt(h)))


def place(latitude: float | None, longitude: float | None, sites: Sequence[SiteSpec]) -> Placement:
    if not sites:
        return Placement(None, None)
    if latitude is None or longitude is None:
        return Placement(None, Flag.NO_LOCATION)
    near = min(
        ((metres_between(latitude, longitude, s.latitude, s.longitude), s) for s in sites),
        key=lambda found: (found[0] > found[1].radius_metres, found[0]),
    )
    if near[0] <= near[1].radius_metres:
        return Placement(near[1].id, None)
    return Placement(None, Flag.OUTSIDE_SITE)


def is_open(latest: Mark | None, now: datetime) -> bool:
    return latest is not None and latest.direction is Direction.IN and now - latest.at <= MAX_OPEN


@dataclass(frozen=True, slots=True)
class Pairing:
    worked_minutes: int
    first_in: datetime | None
    last_out: datetime | None
    open_since: datetime | None
    missing: Direction | None


def pair(marks: Sequence[Mark]) -> Pairing:
    worked = timedelta()
    open_since: datetime | None = None
    first_in: datetime | None = None
    last_out: datetime | None = None
    missing: Direction | None = None
    for mark in sorted(marks, key=lambda m: m.at):
        if mark.direction is Direction.IN:
            if open_since is not None:
                missing = Direction.OUT
            if first_in is None:
                first_in = mark.at
            open_since = mark.at
        elif open_since is None:
            missing = Direction.IN
            last_out = mark.at
        else:
            worked += mark.at - open_since
            last_out = mark.at
            open_since = None
    return Pairing(int(worked.total_seconds() // 60), first_in, last_out, open_since, missing)


def late_minutes(
    first_in: datetime | None, shift: ShiftSpec | None, on: date, grace: int, tz: ZoneInfo
) -> int:
    if first_in is None or shift is None:
        return 0
    start, _ = window(on, shift, tz)
    behind = int((first_in - start).total_seconds() // 60)
    return behind if behind > grace else 0


@dataclass(frozen=True, slots=True)
class Clock:
    grace: int
    now: datetime
    tz: ZoneInfo


def day_record(on: date, shift: ShiftSpec | None, marks: Sequence[Mark], clock: Clock) -> DayRecord:
    grace, now, tz = clock.grace, clock.now, clock.tz
    paired = pair(marks)
    late = late_minutes(paired.first_in, shift, on, grace, tz)
    missing = paired.missing
    status = DayStatus.PRESENT
    if paired.open_since is not None:
        end = window(on, shift, tz)[1] + LATE if shift else paired.open_since + MAX_OPEN
        if now > end or now - paired.open_since > MAX_OPEN:
            missing = Direction.OUT
        else:
            status = DayStatus.IN_PROGRESS
    if missing is not None:
        status = DayStatus.MISSING_PUNCH
    if not marks:
        if shift is None:
            status = DayStatus.REST
        elif now < window(on, shift, tz)[1]:
            status = DayStatus.UPCOMING
        else:
            status = DayStatus.ABSENT
    complete = status is DayStatus.PRESENT
    base = shift.duration_minutes if shift else 0
    overtime = max(0, paired.worked_minutes - base) if complete else 0
    return DayRecord(
        work_on=on,
        shift_code=shift.code if shift else None,
        first_in=paired.first_in,
        last_out=paired.last_out,
        worked_minutes=paired.worked_minutes,
        late_minutes=late,
        overtime_minutes=overtime,
        missing=missing,
        status=status,
    )


def check_decider(
    decider: Decider, parties: Sequence[UUID], subject_departments: frozenset[UUID]
) -> Refusal | None:
    own = own_request(decider.account_id, parties)
    if own is None and decider.member_id is not None:
        own = own_request(decider.member_id, parties)
    if own is not None:
        return own
    if decider.is_admin or decider.departments & subject_departments:
        return None
    return Refusal(
        RefusalKind.FORBIDDEN,
        "attendance.other_department",
        "Only the lead of this person's department, or an admin, can decide this.",
    )


def check_overtime(
    minutes: int,
    computed: int,
    minimum: int,
    month_claimed: int,
    cap: int,
) -> Refusal | None:
    if minutes < minimum:
        return Refusal(
            RefusalKind.INVALID,
            "attendance.overtime_too_short",
            f"Overtime is claimed in at least {minimum} minutes.",
        )
    if minutes > computed:
        return Refusal(
            RefusalKind.INVALID,
            "attendance.overtime_exceeds_worked",
            f"Only {computed} minutes were worked beyond the shift that day.",
        )
    if month_claimed + minutes > cap:
        return Refusal(
            RefusalKind.CONFLICT,
            "attendance.overtime_cap",
            f"This would pass the monthly overtime limit of {cap} minutes.",
        )
    return None


def only_location(
    location: WorkLocation | None, claimed_in: datetime | None, claimed_out: datetime | None
) -> bool:
    return location is not None and claimed_in is None and claimed_out is None


def check_correction(
    kind: str,
    claimed_in: datetime | None,
    claimed_out: datetime | None,
    location: WorkLocation | None = None,
) -> Refusal | None:
    if only_location(location, claimed_in, claimed_out):
        return None
    needs_in = kind in {"missed_in", "no_punch"}
    needs_out = kind in {"missed_out", "no_punch"}
    if (needs_in and claimed_in is None) or (needs_out and claimed_out is None):
        return Refusal(
            RefusalKind.INVALID,
            "attendance.correction_incomplete",
            "Give the time you came in and the time you left that this correction needs.",
        )
    if (claimed_in is not None and not needs_in) or (claimed_out is not None and not needs_out):
        return Refusal(
            RefusalKind.INVALID,
            "attendance.correction_extra",
            "Give only the time that is missing.",
        )
    if claimed_in is not None and claimed_out is not None and claimed_out <= claimed_in:
        return Refusal(
            RefusalKind.INVALID,
            "attendance.correction_order",
            "The time you left must be after the time you came in.",
        )
    return None
