from collections.abc import Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import ROUND_DOWN, Decimal
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request
from titlecrm.core.money import Rounding
from titlecrm.core.refusal import Refusal, RefusalKind

ENTITLEMENT = Rounding(Decimal("0.5"), ROUND_DOWN)
HALF = Decimal("0.5")
ONE = Decimal(1)
ZERO = Decimal(0)
MOST_SPAN_DAYS = 366
MOST_BACK_DAYS = 62
FRIDAY = 4


class Accrual(StrEnum):
    MONTHLY = "monthly"
    ANNUAL = "annual"
    NONE = "none"


class CoverMode(StrEnum):
    WARN = "warn"
    ASK_REASON = "ask_reason"
    BLOCK = "block"


class Status(StrEnum):
    WAITING = "waiting"
    APPROVED = "approved"
    DECLINED = "declined"
    CANCELLED = "cancelled"


class HalfDay(StrEnum):
    FIRST = "first"
    SECOND = "second"


class Decision(StrEnum):
    APPROVED = "approved"
    DECLINED = "declined"


class ExtraKind(StrEnum):
    REST_DAY = "rest_day"
    HOLIDAY = "holiday"
    OVERTIME = "overtime"


EXTRA_ORDER: dict[str, int] = {ExtraKind.HOLIDAY: 0, ExtraKind.REST_DAY: 1, ExtraKind.OVERTIME: 2}


@dataclass(frozen=True, slots=True)
class Decider:
    account_id: UUID
    member_id: UUID | None
    is_admin: bool
    departments: frozenset[UUID]


@dataclass(frozen=True, slots=True)
class Rates:
    company: tuple[tuple[date, Decimal], ...]
    person: tuple[tuple[date, Decimal | None], ...]
    current: Decimal

    def at(self, month: date) -> Decimal:
        chosen = [value for start, value in self.person if start <= month]
        if chosen and chosen[-1] is not None:
            return chosen[-1]
        earlier = [value for start, value in self.company if start <= month]
        return earlier[-1] if earlier else self.current


@dataclass(frozen=True, slots=True)
class TypeSpec:
    id: UUID
    code: str
    name: str
    paid: bool
    half_day_allowed: bool
    requires_document: bool
    document_after_days: int
    days_per_year: Decimal
    accrual: Accrual
    carry_forward_cap: Decimal
    is_comp_off: bool
    expires_after_days: int | None
    rates: Rates | None = None
    earns_monthly_days: bool = False

    @property
    def follows_monthly_days(self) -> bool:
        return self.earns_monthly_days and self.accrual is Accrual.MONTHLY

    def earning(self, rates: Rates) -> TypeSpec:
        return replace(self, rates=rates) if self.follows_monthly_days else self

    @property
    def tracked(self) -> bool:
        return self.is_comp_off or self.accrual is not Accrual.NONE


@dataclass(frozen=True, slots=True)
class PolicySpec:
    year_start_month: int = 4
    notice_days: int = 3
    longest_request_days: int = 10
    allows_half_days: bool = True
    minimum_cover: int = 1
    cover_mode: CoverMode = CoverMode.ASK_REASON
    weekly_off_mask: int = 64
    backdate_days: int = 31
    pattern_threshold: int = 3
    pattern_window_days: int = 180
    pattern_max_days: int = 2
    comp_half_minutes: int = 240
    comp_full_minutes: int = 480
    days_per_month: Decimal = Decimal(1)


@dataclass(frozen=True, slots=True)
class Taken:
    on: date
    days: Decimal
    waiting: bool


@dataclass(frozen=True, slots=True)
class Adjust:
    on: date
    days: Decimal


@dataclass(frozen=True, slots=True)
class Earned:
    work_on: date
    days: Decimal
    expires_on: date | None


@dataclass(frozen=True, slots=True)
class Balance:
    year_start: date | None
    year_end: date | None
    opening: Decimal
    earned: Decimal
    taken: Decimal
    pending: Decimal
    expired: Decimal

    @property
    def available(self) -> Decimal:
        return self.opening + self.earned - self.taken - self.pending - self.expired

    @property
    def left(self) -> Decimal:
        return max(ZERO, self.available)


@dataclass(frozen=True, slots=True)
class Teammate:
    id: UUID
    joined_on: date


@dataclass(frozen=True, slots=True)
class Absence:
    member: UUID
    day: date
    weight: Decimal


@dataclass(frozen=True, slots=True)
class CoverFinding:
    department_id: UUID
    name: str
    team: int
    off: Decimal
    left: Decimal
    minimum: int
    mode: CoverMode
    short: bool
    others: tuple[UUID, ...]


@dataclass(frozen=True, slots=True)
class RequestInputs:
    kind: TypeSpec
    policy: PolicySpec
    first: date
    last: date
    half: HalfDay | None
    today: date
    off: frozenset[date]
    available: Decimal | None
    cover: tuple[CoverFinding, ...]
    has_document: bool
    has_cover_reason: bool


@dataclass(frozen=True, slots=True)
class Plan:
    counted: tuple[date, ...]
    days: Decimal
    unpaid_days: Decimal
    available: Decimal | None
    remaining: Decimal | None
    notice_days: int
    short_notice: bool
    too_long: bool
    needs_document: bool
    needs_cover_reason: bool
    blocked: bool
    cover: tuple[CoverFinding, ...]
    problems: tuple[Refusal, ...]


@dataclass(frozen=True, slots=True)
class Pattern:
    total: int
    mondays: int
    fridays: int
    holiday_bridges: int
    flagged: bool
    dates: tuple[date, ...]


NO_WORKING_DAYS = Refusal(
    RefusalKind.INVALID,
    "leave.no_working_days",
    "There are no working days in these dates: each is a day off or a holiday.",
)


def leave_year(on: date, start_month: int) -> tuple[date, date]:
    year = on.year if on.month >= start_month else on.year - 1
    start = date(year, start_month, 1)
    return start, date(year + 1, start_month, 1) - timedelta(days=1)


def is_weekly_off(day: date, policy: PolicySpec) -> bool:
    return bool(policy.weekly_off_mask >> day.weekday() & 1)


def span(first: date, last: date) -> tuple[date, ...]:
    return tuple(first + timedelta(days=i) for i in range((last - first).days + 1))


def off_days(
    first: date,
    last: date,
    working: frozenset[date] | None,
    holidays: frozenset[date],
    policy: PolicySpec,
) -> frozenset[date]:
    if working is not None:
        return frozenset(day for day in span(first, last) if day not in working)
    return frozenset(
        day for day in span(first, last) if is_weekly_off(day, policy) or day in holidays
    )


def counted_days(first: date, last: date, off: frozenset[date]) -> tuple[date, ...]:
    return tuple(day for day in span(first, last) if day not in off)


def days_taken(counted: Sequence[date], half: bool) -> Decimal:
    return HALF if half and counted else Decimal(len(counted))


def months_between(first: date, last: date) -> int:
    return (last.year - first.year) * 12 + last.month - first.month + 1


def entitlement(kind: TypeSpec, joined_on: date, year: tuple[date, date], through: date) -> Decimal:
    start, end = year
    if kind.accrual is Accrual.NONE or joined_on > end:
        return ZERO
    from_day = max(start, joined_on.replace(day=1))
    if kind.accrual is Accrual.ANNUAL:
        return ENTITLEMENT(kind.days_per_year * months_between(from_day, end) / 12)
    reached = min(through, end)
    if reached < from_day:
        return ZERO
    if kind.rates is not None:
        total = ZERO
        month = from_day.replace(day=1)
        while month <= reached:
            total += kind.rates.at(month)
            month = (month + timedelta(days=32)).replace(day=1)
        return ENTITLEMENT(total)
    return ENTITLEMENT(kind.days_per_year * months_between(from_day, reached) / 12)


def _taken_in(uses: Sequence[Taken], year: tuple[date, date], waiting: bool) -> Decimal:
    return sum((u.days for u in uses if u.waiting is waiting and year[0] <= u.on <= year[1]), ZERO)


def _adjusted_in(adjustments: Sequence[Adjust], year: tuple[date, date]) -> Decimal:
    return sum((a.days for a in adjustments if year[0] <= a.on <= year[1]), ZERO)


@dataclass(frozen=True, slots=True)
class Book:
    joined_on: date
    uses: Sequence[Taken]
    adjustments: Sequence[Adjust] = ()


def balance_for(
    kind: TypeSpec, book: Book, start_month: int, year_of: date, as_of: date
) -> Balance:
    uses, adjustments = book.uses, book.adjustments
    target = leave_year(year_of, start_month)
    earliest = min([book.joined_on, *(u.on for u in uses), *(a.on for a in adjustments)])
    cursor = leave_year(earliest, start_month)
    opening = ZERO
    while cursor[0] < target[0]:
        full = entitlement(kind, book.joined_on, cursor, cursor[1]) + _adjusted_in(
            adjustments, cursor
        )
        closing = max(ZERO, opening + full - _taken_in(uses, cursor, False))
        opening = min(kind.carry_forward_cap, closing)
        cursor = leave_year(cursor[1] + timedelta(days=1), start_month)
    return Balance(
        year_start=target[0],
        year_end=target[1],
        opening=opening,
        earned=entitlement(kind, book.joined_on, target, as_of) + _adjusted_in(adjustments, target),
        taken=_taken_in(uses, target, False),
        pending=_taken_in(uses, target, True),
        expired=ZERO,
    )


def comp_balance(earned: Sequence[Earned], uses: Sequence[Taken], as_of: date) -> Balance:
    order = sorted(
        range(len(earned)),
        key=lambda i: (earned[i].expires_on is None, earned[i].expires_on or date.max, i),
    )
    remaining = {i: earned[i].days for i in order}
    allocated_taken = ZERO
    allocated_pending = ZERO
    for use in sorted(uses, key=lambda u: (u.on, u.waiting)):
        need = use.days
        for i in order:
            if need <= ZERO:
                break
            grant = earned[i]
            if grant.work_on > use.on or (
                grant.expires_on is not None and grant.expires_on < use.on
            ):
                continue
            used = min(need, remaining[i])
            remaining[i] -= used
            need -= used
            if use.waiting:
                allocated_pending += used
            else:
                allocated_taken += used
    lapsed = sum(
        (remaining[i] for i in order if (earned[i].expires_on or date.max) < as_of),
        ZERO,
    )
    return Balance(
        year_start=None,
        year_end=None,
        opening=ZERO,
        earned=sum((g.days for g in earned), ZERO),
        taken=allocated_taken,
        pending=allocated_pending,
        expired=lapsed,
    )


def comp_days(minutes: int, policy: PolicySpec) -> Decimal:
    if minutes >= policy.comp_full_minutes:
        return ONE
    if minutes >= policy.comp_half_minutes:
        return HALF
    return ZERO


@dataclass(frozen=True, slots=True)
class Team:
    department_id: UUID
    name: str
    members: Sequence[Teammate]
    minimum: int
    mode: CoverMode


@dataclass(frozen=True, slots=True)
class Away:
    member: UUID
    weight: Decimal


def cover_for(
    team: Team, days: Sequence[date], absences: Sequence[Absence], away: Away
) -> CoverFinding:
    me, my_weight = away.member, away.weight
    roster = team.members
    members = {t.id for t in roster}
    others: set[UUID] = set()
    worst: tuple[Decimal, int, Decimal] | None = None
    for day in days:
        present = {t.id for t in roster if t.joined_on <= day or t.id == me}
        weights: dict[UUID, Decimal] = {me: my_weight}
        for absence in absences:
            if absence.day == day and absence.member != me and absence.member in present:
                weights[absence.member] = max(weights.get(absence.member, ZERO), absence.weight)
                others.add(absence.member)
        off = sum((w for m, w in weights.items() if m in present), ZERO)
        left = Decimal(len(present)) - off
        if worst is None or left < worst[0]:
            worst = (left, len(present), off)
    left, size, off = worst if worst else (Decimal(len(members)), len(members), ZERO)
    return CoverFinding(
        department_id=team.department_id,
        name=team.name,
        team=size,
        off=off,
        left=left,
        minimum=team.minimum,
        mode=team.mode,
        short=left < team.minimum,
        others=tuple(sorted(others, key=str)),
    )


def decision_unpaid(kind: TypeSpec, days: Decimal, available: Decimal | None) -> Decimal:
    if not kind.paid:
        return days
    if kind.tracked and available is not None:
        return min(days, max(ZERO, days - max(ZERO, available)))
    return ZERO


def plan_request(inputs: RequestInputs) -> Plan:
    kind, policy = inputs.kind, inputs.policy
    problems: list[Refusal] = []
    counted: tuple[date, ...] = ()
    if inputs.last < inputs.first or (inputs.last - inputs.first).days >= MOST_SPAN_DAYS:
        problems.append(
            Refusal(
                RefusalKind.INVALID,
                "leave.dates",
                "The last day must be on or after the first, within a year.",
            )
        )
    else:
        counted = counted_days(inputs.first, inputs.last, inputs.off)
        if not counted:
            problems.append(NO_WORKING_DAYS)
        elif kind.tracked and not kind.is_comp_off:
            year = leave_year(counted[0], policy.year_start_month)
            if counted[-1] > year[1]:
                problems.append(
                    Refusal(
                        RefusalKind.INVALID,
                        "leave.crosses_year",
                        "A request cannot run across the start of a leave year. File one for each.",
                    )
                )
    if (inputs.today - inputs.first).days > policy.backdate_days:
        problems.append(
            Refusal(
                RefusalKind.INVALID,
                "leave.too_far_back",
                f"Leave can be filed up to {policy.backdate_days} days after it starts.",
            )
        )
    if inputs.half is not None:
        if inputs.first != inputs.last:
            problems.append(
                Refusal(
                    RefusalKind.INVALID,
                    "leave.half_day_range",
                    "A half day is one day: the first and last day must match.",
                )
            )
        elif not (kind.half_day_allowed and policy.allows_half_days):
            problems.append(
                Refusal(
                    RefusalKind.INVALID,
                    "leave.half_day_not_allowed",
                    "Half days are not allowed for this kind of leave.",
                )
            )
    days = days_taken(counted, inputs.half is not None)
    unpaid = decision_unpaid(kind, days, inputs.available)
    remaining = (
        inputs.available - (days - unpaid)
        if kind.paid and kind.tracked and inputs.available is not None
        else None
    )
    notice = (inputs.first - inputs.today).days
    needs_document = kind.requires_document and days > kind.document_after_days
    blocked = any(f.short and f.mode is CoverMode.BLOCK for f in inputs.cover)
    needs_reason = any(f.short and f.mode is CoverMode.ASK_REASON for f in inputs.cover)
    if needs_document and not inputs.has_document:
        problems.append(
            Refusal(
                RefusalKind.INVALID,
                "leave.document_required",
                "This kind of leave needs a document for a request this long.",
            )
        )
    if blocked:
        problems.append(
            Refusal(
                RefusalKind.CONFLICT,
                "leave.cover_short",
                "A department would fall below the cover it requires on those dates.",
            )
        )
    if needs_reason and not inputs.has_cover_reason:
        problems.append(
            Refusal(
                RefusalKind.INVALID,
                "leave.cover_reason_required",
                "Say how the department will manage while you are away.",
            )
        )
    return Plan(
        counted=counted,
        days=days,
        unpaid_days=unpaid,
        available=inputs.available,
        remaining=remaining,
        notice_days=notice,
        short_notice=0 <= notice < policy.notice_days,
        too_long=days > policy.longest_request_days,
        needs_document=needs_document,
        needs_cover_reason=needs_reason,
        blocked=blocked,
        cover=inputs.cover,
        problems=tuple(problems),
    )


def allocate_unpaid(weights: Sequence[Decimal], unpaid: Decimal) -> tuple[Decimal, ...]:
    left = unpaid
    shares = [ZERO] * len(weights)
    for i in range(len(weights) - 1, -1, -1):
        shares[i] = min(weights[i], left)
        left -= shares[i]
    return tuple(shares)


def check_approval_cover(findings: Sequence[CoverFinding]) -> Refusal | None:
    for found in findings:
        if found.short and found.mode is CoverMode.BLOCK:
            return Refusal(
                RefusalKind.CONFLICT,
                "leave.cover_short",
                f"{found.name} would be down to {found.left} against a minimum of {found.minimum}.",
            )
    return None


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
        "leave.other_department",
        "Only the lead of this person's department, or an admin, can decide this.",
    )


@dataclass(frozen=True, slots=True)
class Booked:
    first: date
    last: date
    half: HalfDay | None


def check_overlap(
    first: date, last: date, half: HalfDay | None, booked: Sequence[Booked]
) -> Refusal | None:
    for other in booked:
        if other.first > last or other.last < first:
            continue
        if half is not None and other.half is not None and half is not other.half:
            continue
        return Refusal(
            RefusalKind.CONFLICT,
            "leave.overlap",
            "You already have leave asked for or approved on some of those days.",
        )
    return None


def check_cancel(
    owner: bool, may_decide: bool, status: Status, first: date, today: date
) -> Refusal | None:
    if not owner and not may_decide:
        return Refusal(
            RefusalKind.NOT_FOUND, "leave.request_not_found", "There is no such leave request."
        )
    if status not in {Status.WAITING, Status.APPROVED}:
        return Refusal(RefusalKind.CONFLICT, "leave.closed", "That request is already closed.")
    if first < today:
        return Refusal(
            RefusalKind.CONFLICT,
            "leave.started",
            "That leave has already started. Raise it as an attendance correction instead.",
        )
    return None


def absence_pattern(
    spans: Sequence[tuple[date, date]],
    holidays: frozenset[date],
    off: frozenset[date],
    policy: PolicySpec,
    today: date,
) -> Pattern:
    since = today - timedelta(days=policy.pattern_window_days)

    total = mondays = fridays = bridges = 0
    dates: list[date] = []
    for first, last in sorted(spans):
        if last < since:
            continue
        worked = counted_days(first, last, off)
        if not worked or len(worked) > policy.pattern_max_days:
            continue
        head, tail = worked[0], worked[-1]
        monday, friday = head.weekday() == 0, tail.weekday() == FRIDAY
        bridge = (head - timedelta(days=1)) in holidays or (tail + timedelta(days=1)) in holidays
        if not (monday or friday or bridge):
            continue
        total += 1
        dates.append(head)
        mondays += monday
        fridays += friday
        bridges += bridge
    return Pattern(
        total, mondays, fridays, bridges, total >= policy.pattern_threshold, tuple(dates)
    )
