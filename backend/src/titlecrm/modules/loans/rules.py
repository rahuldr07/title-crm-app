from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request
from titlecrm.core.money import Rounding
from titlecrm.core.refusal import Refusal, RefusalKind

PAISE = Rounding(Decimal("0.01"), ROUND_HALF_UP)
ZERO = Decimal(0)
TWELVE = Decimal(12)
MONTHS = 12
BPS = Decimal(10000)


class Kind(StrEnum):
    LOAN = "loan"
    ADVANCE = "advance"


class Status(StrEnum):
    REQUESTED = "requested"
    ACTIVE = "active"
    PAUSED = "paused"
    REJECTED = "rejected"
    CANCELLED = "cancelled"
    CLOSED = "closed"


class Action(StrEnum):
    REQUESTED = "requested"
    APPROVED = "approved"
    REJECTED = "rejected"
    PAUSED = "paused"
    RESUMED = "resumed"
    CANCELLED = "cancelled"
    CLOSED = "closed"


class Move(StrEnum):
    APPROVE = "approve"
    REJECT = "reject"
    PAUSE = "pause"
    RESUME = "resume"
    CANCEL = "cancel"


LIVE = (Status.REQUESTED, Status.ACTIVE, Status.PAUSED)
OPEN = (Status.ACTIVE, Status.PAUSED)
MOVES: dict[Move, tuple[Status, Status, Action]] = {
    Move.APPROVE: (Status.REQUESTED, Status.ACTIVE, Action.APPROVED),
    Move.REJECT: (Status.REQUESTED, Status.REJECTED, Action.REJECTED),
    Move.PAUSE: (Status.ACTIVE, Status.PAUSED, Action.PAUSED),
    Move.RESUME: (Status.PAUSED, Status.ACTIVE, Action.RESUMED),
    Move.CANCEL: (Status.REQUESTED, Status.CANCELLED, Action.CANCELLED),
}


@dataclass(frozen=True, slots=True)
class Policy:
    advance_bps: int
    loan_bps: int
    max_months: int
    benchmark_bps: int
    exempt_below: Decimal


@dataclass(frozen=True, slots=True)
class Terms:
    kind: Kind
    amount: Decimal
    emi: Decimal


@dataclass(frozen=True, slots=True)
class Row:
    seq: int
    period: str
    amount: Decimal
    paid: bool
    opening: Decimal
    perquisite: Decimal


@dataclass(frozen=True, slots=True)
class Limit:
    monthly: Decimal
    limit: Decimal


def monthly_pay(annual_ctc: Decimal) -> Decimal:
    return PAISE(annual_ctc / TWELVE)


def limit_for(kind: Kind, annual_ctc: Decimal, policy: Policy) -> Limit:
    monthly = monthly_pay(annual_ctc)
    bps = policy.loan_bps if kind is Kind.LOAN else policy.advance_bps
    return Limit(monthly, PAISE(monthly * bps / BPS))


def months_needed(amount: Decimal, emi: Decimal) -> int:
    whole, rest = divmod(amount, emi)
    return int(whole) + (1 if rest > 0 else 0)


def check_request(
    terms: Terms, annual_ctc: Decimal, live_kinds: Sequence[Kind], policy: Policy
) -> list[Refusal]:
    kind, amount, emi = terms.kind, terms.amount, terms.emi
    found: list[Refusal] = []
    noun = "a staff loan" if kind is Kind.LOAN else "a salary advance"
    if annual_ctc <= 0:
        found.append(
            Refusal(
                RefusalKind.CONFLICT,
                "loans.no_ctc",
                "There is no salary on the staff record, so there is nothing to size a limit from.",
            )
        )
    if kind in live_kinds:
        found.append(
            Refusal(
                RefusalKind.CONFLICT,
                "loans.already_open",
                f"Already has {noun} open: one of each at a time.",
            )
        )
    if emi > amount:
        found.append(
            Refusal(
                RefusalKind.INVALID,
                "loans.emi_over_amount",
                "The monthly instalment cannot be more than the amount.",
            )
        )
    elif annual_ctc > 0:
        cap = limit_for(kind, annual_ctc, policy).limit
        if amount > cap:
            found.append(
                Refusal(
                    RefusalKind.CONFLICT,
                    "loans.over_limit",
                    f"{noun.capitalize()} is capped at {cap} for this salary.",
                )
            )
        if months_needed(amount, emi) > policy.max_months:
            found.append(
                Refusal(
                    RefusalKind.CONFLICT,
                    "loans.too_long",
                    f"Repayment cannot run past {policy.max_months} months.",
                )
            )
    return found


def check_move(move: Move, status: Status, kind: Kind) -> Refusal | None:
    start, _, _ = MOVES[move]
    if status is not start:
        return Refusal(
            RefusalKind.CONFLICT,
            "loans.state",
            f"Cannot {move.value} a {kind.value} that is {status.value}.",
        )
    return None


def check_decider(move: Move, decider: UUID, parties: Sequence[UUID]) -> Refusal | None:
    if move is Move.CANCEL:
        return None
    return own_request(decider, parties)


def next_period(period: str) -> str:
    year, month = int(period[:4]), int(period[5:7])
    year, month = (year + 1, 1) if month == MONTHS else (year, month + 1)
    return f"{year:04d}-{month:02d}"


def period_of(day: date) -> str:
    return f"{day.year:04d}-{day.month:02d}"


def outstanding(amount: Decimal, recovered: Decimal) -> Decimal:
    return max(ZERO, amount - recovered)


def due_amount(emi: Decimal, amount: Decimal, recovered: Decimal) -> Decimal:
    return min(emi, outstanding(amount, recovered))


def is_due(taken_on: date, period: str) -> bool:
    return period_of(taken_on) < period


def next_due(
    status: Status, taken_on: date | None, behind: Collection[str], left: Decimal, today: date
) -> str | None:
    if status is Status.REQUESTED:
        return next_period(period_of(today))
    if status not in OPEN or taken_on is None or left <= 0:
        return None
    return next_period(max([period_of(taken_on), *behind]))


def monthly_perquisite(kind: Kind, amount: Decimal, opening: Decimal, policy: Policy) -> Decimal:
    if kind is not Kind.LOAN or amount <= policy.exempt_below:
        return ZERO
    return PAISE(opening * policy.benchmark_bps / BPS / TWELVE)


def schedule(
    terms: Terms,
    taken_on: date,
    recovered: Sequence[tuple[str, Decimal]],
    last_run: str | None,
    policy: Policy,
) -> list[Row]:
    kind, amount, emi = terms.kind, terms.amount, terms.emi
    rows: list[Row] = []
    balance = amount
    last = period_of(taken_on)
    for period, paid in sorted(recovered):
        rows.append(
            Row(
                len(rows) + 1,
                period,
                paid,
                True,
                balance,
                monthly_perquisite(kind, amount, balance, policy),
            )
        )
        balance -= paid
        last = period
    last = max(last, last_run or "")
    while balance > 0:
        last = next_period(last)
        step = min(emi, balance)
        rows.append(
            Row(
                len(rows) + 1,
                last,
                step,
                False,
                balance,
                monthly_perquisite(kind, amount, balance, policy),
            )
        )
        balance -= step
    return rows
