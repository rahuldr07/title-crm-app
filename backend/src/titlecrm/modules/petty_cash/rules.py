from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_box
from titlecrm.core.refusal import Refusal, RefusalKind

ZERO = Decimal(0)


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


def check_entry(posting: Posting, box: Box) -> Refusal | None:
    kind, amount, occurred_on = posting.kind, posting.amount, posting.occurred_on
    today, held, limit = box.today, box.held, box.limit
    if occurred_on > today:
        return Refusal(
            RefusalKind.INVALID, "petty_cash.future", "An entry cannot be dated in the future."
        )
    if kind is EntryKind.DEBIT and amount > limit:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.over_limit",
            f"A single payment from this box is capped at {limit}; top up and pay in parts or"
            " raise the limit.",
        )
    if kind is EntryKind.DEBIT and amount > held:
        return Refusal(
            RefusalKind.CONFLICT,
            "petty_cash.overdrawn",
            f"The box holds {held}, which is less than {amount}.",
        )
    return None


def check_counter(counter: UUID, custodian_account: UUID | None) -> Refusal | None:
    if custodian_account is None:
        return None
    return own_box(counter, custodian_account)


def count_due(last: date | None, today: date, every_days: int) -> bool:
    return last is None or (today - last).days >= every_days


def unvouched(lines: Sequence[Line]) -> list[Line]:
    return [x for x in lines if x.kind is EntryKind.DEBIT and not x.receipt]
