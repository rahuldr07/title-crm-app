from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from enum import StrEnum
from uuid import UUID
from zoneinfo import ZoneInfo

from titlecrm.core.dates import local_date
from titlecrm.core.refusal import Refusal, RefusalKind

SECOND = timedelta(seconds=1)
MICROSECOND = timedelta(microseconds=1)
HOUR_SECONDS = 3600
FULL = 10000
SCAN_DAYS = 3660
ISO_WEEKDAYS = frozenset(range(1, 8))
STAGES = ("search", "search_qc", "typing", "typing_qc", "rts")


class ClockMode(StrEnum):
    ALWAYS = "always"
    BUSINESS_HOURS = "business_hours"


class SlaStanding(StrEnum):
    ON_TRACK = "on_track"
    AT_RISK = "at_risk"
    BREACHED = "breached"
    PAUSED = "paused"


@dataclass(frozen=True, slots=True)
class Promise:
    id: UUID
    client_id: UUID | None
    product_id: UUID | None
    promise_hours: int


@dataclass(frozen=True, slots=True)
class Clock:
    mode: ClockMode = ClockMode.ALWAYS
    start: time = time(9, 0)
    end: time = time(18, 0)
    weekdays: frozenset[int] = frozenset({1, 2, 3, 4, 5})


@dataclass(frozen=True, slots=True)
class Calendar:
    clock: Clock
    holidays: frozenset[date]
    zone: ZoneInfo


@dataclass(frozen=True, slots=True)
class Moments:
    now: datetime
    received: datetime
    due: datetime
    paused_at: datetime | None
    paused: timedelta = timedelta(0)


@dataclass(frozen=True, slots=True)
class Shares:
    search: int
    search_qc: int
    typing: int
    typing_qc: int
    rts: int

    @property
    def values(self) -> tuple[int, ...]:
        return (self.search, self.search_qc, self.typing, self.typing_qc, self.rts)

    @property
    def total(self) -> int:
        return sum(self.values)


DEFAULT_SHARES = Shares(5000, 1100, 2500, 1000, 400)


@dataclass(frozen=True, slots=True)
class Split:
    product_id: UUID | None
    tier: str | None
    shares: Shares


@dataclass(frozen=True, slots=True)
class StageWindow:
    stage: str
    bps: int
    span: timedelta
    by: timedelta


def specificity(rule: Promise, client_id: UUID, product_id: UUID) -> int | None:
    if rule.client_id not in (None, client_id) or rule.product_id not in (None, product_id):
        return None
    return (2 if rule.client_id is not None else 0) + (1 if rule.product_id is not None else 0)


def promise_for(rules: list[Promise], client_id: UUID, product_id: UUID) -> Promise | Refusal:
    best: int | None = None
    chosen: Promise | None = None
    for rule in rules:
        rank = specificity(rule, client_id, product_id)
        if rank is not None and (best is None or rank > best):
            best, chosen = rank, rule
    if chosen is None:
        return Refusal(
            RefusalKind.NOT_FOUND,
            "sla.no_promise",
            "No promise rule covers this client and product.",
        )
    return chosen


def _invalid(code: str, detail: str) -> Refusal:
    return Refusal(RefusalKind.INVALID, code, detail)


def check_clock(clock: Clock) -> Refusal | None:
    if clock.start >= clock.end:
        return _invalid("sla.business_hours", "The business day must end after it starts.")
    if not clock.weekdays or not clock.weekdays <= ISO_WEEKDAYS:
        return _invalid("sla.business_weekdays", "Working days are numbered 1 (Monday) to 7.")
    return None


def check_shares(shares: Shares) -> Refusal | None:
    if any(value < 0 for value in shares.values) or shares.total != FULL:
        return _invalid("sla.shares_total", "The five stage shares must add up to 100%.")
    return None


def check_thresholds(buffer_bps: int, at_risk_bps: int) -> Refusal | None:
    if not 0 <= buffer_bps <= FULL // 2:
        return _invalid("sla.buffer", "The buffer is from 0% to 50%.")
    if not 1 <= at_risk_bps <= FULL:
        return _invalid("sla.at_risk", "The at-risk threshold is above 0% and at most 100%.")
    return None


def _window(
    clock: Clock, holidays: frozenset[date], zone: ZoneInfo, day: date
) -> tuple[datetime, datetime] | None:
    if day.isoweekday() not in clock.weekdays or day in holidays:
        return None
    opens = datetime.combine(day, clock.start, zone).astimezone(UTC)
    closes = datetime.combine(day, clock.end, zone).astimezone(UTC)
    return (opens, closes) if closes > opens else None


def add_working_time(
    start: datetime,
    span: timedelta,
    clock: Clock,
    holidays: frozenset[date],
    zone: ZoneInfo,
) -> datetime:
    if span < timedelta(0):
        raise ValueError("a span to add cannot be negative")
    if clock.mode is ClockMode.ALWAYS or span == timedelta(0):
        return start.astimezone(UTC) + span
    if (found := check_clock(clock)) is not None:
        raise ValueError(found.detail)
    remaining = span
    cursor = start.astimezone(UTC)
    day = local_date(start, zone)
    for _ in range(SCAN_DAYS):
        opening = _window(clock, holidays, zone, day)
        if opening is not None:
            begin = max(opening[0], cursor)
            if begin < opening[1]:
                available = opening[1] - begin
                if remaining <= available:
                    return begin + remaining
                remaining -= available
        day += timedelta(days=1)
    raise ValueError("no working time within ten years of the start")


def add_working_hours(
    start: datetime,
    hours: Decimal | int,
    clock: Clock,
    holidays: frozenset[date],
    zone: ZoneInfo,
) -> datetime:
    seconds = int((Decimal(hours) * HOUR_SECONDS).to_integral_value())
    return add_working_time(start, timedelta(seconds=seconds), clock, holidays, zone)


def working_time_between(
    begin: datetime,
    end: datetime,
    clock: Clock,
    holidays: frozenset[date],
    zone: ZoneInfo,
) -> timedelta:
    begin, end = begin.astimezone(UTC), end.astimezone(UTC)
    if end <= begin:
        return timedelta(0)
    if clock.mode is ClockMode.ALWAYS:
        return end - begin
    total = timedelta(0)
    day = local_date(begin, zone)
    last = local_date(end, zone)
    while day <= last:
        opening = _window(clock, holidays, zone, day)
        if opening is not None:
            low, high = max(opening[0], begin), min(opening[1], end)
            if high > low:
                total += high - low
        day += timedelta(days=1)
    return total


def working_hours_between(
    begin: datetime,
    end: datetime,
    clock: Clock,
    holidays: frozenset[date],
    zone: ZoneInfo,
) -> Decimal:
    span = working_time_between(begin, end, clock, holidays, zone)
    return Decimal(span // SECOND) / HOUR_SECONDS


def standing(moments: Moments, at_risk_bps: int, calendar: Calendar) -> SlaStanding:
    if moments.paused_at is not None:
        return SlaStanding.PAUSED
    if moments.now > moments.due:
        return SlaStanding.BREACHED
    c = calendar
    received = moments.received
    window = working_time_between(received, moments.due, c.clock, c.holidays, c.zone)
    used = working_time_between(received, moments.now, c.clock, c.holidays, c.zone)
    window = max(window - moments.paused, timedelta(0))
    used = max(used - moments.paused, timedelta(0))
    if window == timedelta(0):
        return SlaStanding.ON_TRACK
    if used // MICROSECOND * FULL >= at_risk_bps * (window // MICROSECOND):
        return SlaStanding.AT_RISK
    return SlaStanding.ON_TRACK


def settled(delivered_at: datetime, due: datetime) -> SlaStanding:
    return SlaStanding.BREACHED if delivered_at > due else SlaStanding.ON_TRACK


def shares_for(
    splits: list[Split], product_id: UUID, tier: str, default: Shares = DEFAULT_SHARES
) -> Shares:
    for wanted in ((product_id, tier), (product_id, None), (None, tier)):
        for split in splits:
            if (split.product_id, split.tier) == wanted:
                return split.shares
    return default


def _round_half_up(numerator: int, denominator: int) -> int:
    return (2 * numerator + denominator) // (2 * denominator)


def stage_windows(
    turnaround_hours: int, buffer_bps: int, shares: Shares
) -> tuple[StageWindow, ...]:
    usable = turnaround_hours * HOUR_SECONDS * (FULL - buffer_bps)
    found: list[StageWindow] = []
    cumulative = 0
    previous = timedelta(0)
    for stage, bps in zip(STAGES, shares.values, strict=True):
        cumulative += bps
        by = timedelta(seconds=_round_half_up(usable * cumulative, FULL * FULL))
        found.append(StageWindow(stage, bps, by - previous, by))
        previous = by
    return tuple(found)


def stage_checkpoints(
    received: datetime,
    windows: tuple[StageWindow, ...],
    clock: Clock,
    holidays: frozenset[date],
    zone: ZoneInfo,
) -> tuple[tuple[str, datetime], ...]:
    return tuple(
        (w.stage, add_working_time(received, w.by, clock, holidays, zone)) for w in windows
    )
