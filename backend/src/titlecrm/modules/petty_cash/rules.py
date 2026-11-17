from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_box
from titlecrm.core.money import ZERO
from titlecrm.core.refusal import Refusal, RefusalKind

BACKDATE_DAYS = 7
PENDING = 10**9


class EntryKind(StrEnum):
    CREDIT = "credit"
    DEBIT = "debit"


@dataclass(frozen=True, slots=True)
class Line:
    voucher: int
    kind: EntryKind
    amount: Decimal
    occurred_on: date
    receipt: bool


@dataclass(frozen=True, slots=True)
class Ledgered:
    line: Line
    before: Decimal
    after: Decimal


def signed(line: Line) -> Decimal:
    return line.amount if line.kind is EntryKind.CREDIT else -line.amount


def balance(lines: Sequence[Line]) -> Decimal:
    return sum((signed(x) for x in lines), ZERO)


def ledger(lines: Sequence[Line]) -> list[Ledgered]:
    running = ZERO
    found: list[Ledgered] = []
    for line in sorted(lines, key=lambda x: (x.occurred_on, x.voucher)):
        before = running
        running += signed(line)
        found.append(Ledgered(line, before, running))
    return found


@dataclass(frozen=True, slots=True)
class Posting:
    kind: EntryKind
    amount: Decimal
    occurred_on: date


@dataclass(frozen=True, slots=True)
class Box:
    held: Decimal
    limit: Decimal
    today: date
    ceiling: Decimal = ZERO
    lines: Sequence[Line] = ()


def _dated(occurred_on: date, today: date) -> Refusal | None:
    if occurred_on > today:
        return Refusal(
            RefusalKind.INVALID, "petty_cash.future", "An entry cannot be dated in the future."
        )
    if (today - occurred_on).days > BACKDATE_DAYS:
        return Refusal(
            RefusalKind.INVALID,
            "petty_cash.too_old",
            f"An entry cannot be dated more than {BACKDATE_DAYS} days back.",
        )
    return None


def _credit(amount: Decimal, box: Box) -> Refusal | None:
    if box.ceiling > 0 and box.held + amount > box.ceiling:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.over_float",
            f"The box is capped at {box.ceiling}; it holds {box.held}, so it takes at most"
            f" {max(ZERO, box.ceiling - box.held)} more.",
        )
    return None


def _debit(posting: Posting, box: Box) -> Refusal | None:
    amount = posting.amount
    if amount > box.limit:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.over_limit",
            f"A single payment from this box is capped at {box.limit}; top up and pay in parts or"
            " raise the limit.",
        )
    if amount > box.held:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.overdrawn",
            f"The box holds {box.held}, which is less than {amount}.",
        )
    if box.lines:
        with_it = [*box.lines, Line(PENDING, posting.kind, amount, posting.occurred_on, False)]
        if any(x.after < 0 for x in ledger(with_it)):
            return Refusal(
                RefusalKind.CONFLICT,
                "petty_cash.overdrawn_then",
                "That payment would leave the box short on the day it is dated.",
            )
    return None


def check_entry(posting: Posting, box: Box) -> Refusal | None:
    late = _dated(posting.occurred_on, box.today)
    if late is not None:
        return late
    if posting.kind is EntryKind.CREDIT:
        return _credit(posting.amount, box)
    return _debit(posting, box)


def check_counter(counter: UUID | None, custodian_account: UUID | None) -> Refusal | None:
    if custodian_account is None:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.custodian_no_account",
            "The person who looks after this box has no login, so nobody can count it fairly.",
        )
    return None if counter is None else own_box(counter, custodian_account)


def check_custodian_change(due: bool) -> Refusal | None:
    if due:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.count_first",
            "Count the box before changing who looks after it.",
        )
    return None


def count_due(last: date | None, today: date, every_days: int) -> bool:
    return last is None or (today - last).days >= every_days


def unvouched(lines: Sequence[Line]) -> list[Line]:
    return [x for x in lines if x.kind is EntryKind.DEBIT and not x.receipt]
