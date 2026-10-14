import unicodedata
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from enum import StrEnum
from uuid import UUID
from zoneinfo import ZoneInfo

from titlecrm.core.dates import local_date, month_key
from titlecrm.core.money import USD_CENTS
from titlecrm.core.refusal import Refusal, RefusalKind

DEFAULT_TERMS_DAYS = 30
FORMULA_STARTS = ("=", "+", "-", "@")
ZERO = Decimal("0.00")


class PaymentMethod(StrEnum):
    ACH = "ach"
    WIRE = "wire"
    CHECK = "check"
    CARD = "card"
    OTHER = "other"


class InvoiceStatus(StrEnum):
    DRAFT = "draft"
    ISSUED = "issued"
    PARTLY_PAID = "partly_paid"
    PAID = "paid"
    CREDITED = "credited"
    OVERDUE = "overdue"
    VOID = "void"


@dataclass(frozen=True, slots=True)
class Delivered:
    order_id: UUID
    number: str
    client_file_number: str | None
    street: str
    city: str
    state: str
    delivered_at: datetime
    fee: Decimal


@dataclass(frozen=True, slots=True)
class LineDraft:
    order_id: UUID
    description: str
    quantity: int
    unit_amount: Decimal
    amount: Decimal


def line_amount(unit_amount: Decimal, quantity: int) -> Decimal:
    return USD_CENTS(unit_amount * quantity)


def total_of(amounts: Iterable[Decimal]) -> Decimal:
    return USD_CENTS(sum(amounts, ZERO))


def outstanding(total: Decimal, paid: Decimal, credited: Decimal) -> Decimal:
    return USD_CENTS(total - paid - credited)


def due_on(issued_on: date, terms_days: int) -> date:
    return issued_on + timedelta(days=terms_days)


def delivery_month(delivered_at: datetime, tz: ZoneInfo) -> str:
    return month_key(local_date(delivered_at, tz))


def invoice_month(period_month: str | None, issued_on: date | None) -> str | None:
    if period_month is not None:
        return period_month
    return month_key(issued_on) if issued_on is not None else None


def line_for(order: Delivered) -> LineDraft:
    parts = [order.number, order.client_file_number, f"{order.street}, {order.city}, {order.state}"]
    return LineDraft(
        order.order_id,
        " · ".join(part for part in parts if part),
        1,
        order.fee,
        line_amount(order.fee, 1),
    )


def _refuse(kind: RefusalKind, code: str, detail: str) -> Refusal:
    return Refusal(kind, code, detail)


def _per_order(unbilled: Sequence[Delivered], order_id: UUID | None) -> list[Delivered] | Refusal:
    if order_id is None:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.order_needed",
            "This client is invoiced for every order, so name the order to invoice.",
        )
    chosen = [order for order in unbilled if order.order_id == order_id]
    if not chosen:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.not_billable",
            "That order is not delivered, or it is already on an invoice.",
        )
    return chosen


def _monthly(
    unbilled: Sequence[Delivered], month: str | None, tz: ZoneInfo
) -> list[Delivered] | Refusal:
    if month is None:
        return _refuse(
            RefusalKind.CONFLICT, "invoices.month_needed", "Choose the month to invoice."
        )
    chosen = [order for order in unbilled if delivery_month(order.delivered_at, tz) == month]
    if not chosen:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.nothing_to_bill",
            f"Nothing delivered in {month} is waiting to be invoiced.",
        )
    return chosen


def plan_draft(
    unbilled: Sequence[Delivered],
    *,
    every_order: bool,
    month: str | None,
    order_id: UUID | None,
    tz: ZoneInfo,
) -> list[Delivered] | Refusal:
    if every_order:
        return _per_order(unbilled, order_id)
    if order_id is not None:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.month_needed",
            "This client is invoiced monthly, so choose the month instead of an order.",
        )
    return _monthly(unbilled, month, tz)


def earliest_issue(today: date) -> date:
    first = today.replace(day=1)
    return (first - timedelta(days=1)).replace(day=1)


def _plain(ch: str) -> bool:
    return ch.isspace() or unicodedata.category(ch) == "Cc"


def defuse(value: str) -> str:
    lead = next((ch for ch in value if not _plain(ch)), "")
    if lead in FORMULA_STARTS or (value and unicodedata.category(value[0]) == "Cc"):
        return f"'{value}"
    return value


def check_issue(total: Decimal, issued_on: date, today: date) -> Refusal | None:
    if total <= 0:
        return _refuse(
            RefusalKind.CONFLICT, "invoices.nothing_owed", "An invoice has to be above zero."
        )
    if issued_on > today:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.future_date",
            "An invoice cannot be dated in the future.",
        )
    if issued_on < earliest_issue(today):
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.date_too_old",
            f"An invoice cannot be dated before {earliest_issue(today).isoformat()}.",
        )
    return None


@dataclass(frozen=True, slots=True)
class Position:
    issued: bool
    voided: bool
    total: Decimal
    paid: Decimal
    credited: Decimal
    due: date | None


def standing(position: Position, today: date) -> InvoiceStatus:
    if position.voided:
        return InvoiceStatus.VOID
    if not position.issued:
        return InvoiceStatus.DRAFT
    if outstanding(position.total, position.paid, position.credited) <= 0:
        return InvoiceStatus.PAID if position.paid > 0 else InvoiceStatus.CREDITED
    if position.due is not None and today > position.due:
        return InvoiceStatus.OVERDUE
    return InvoiceStatus.PARTLY_PAID if position.paid > 0 else InvoiceStatus.ISSUED


def is_partly_paid(position: Position) -> bool:
    return (
        position.issued
        and not position.voided
        and position.paid > 0
        and outstanding(position.total, position.paid, position.credited) > 0
    )


def _before_issue(on: date, issued_on: date, what: str) -> Refusal | None:
    if on < issued_on:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.date_before_issue",
            f"{what} cannot be dated before the invoice was issued on {issued_on.isoformat()}.",
        )
    return None


def check_credit_date(on: date, issued_on: date, today: date) -> Refusal | None:
    if on > today:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.future_date",
            "A credit note cannot be dated in the future.",
        )
    return _before_issue(on, issued_on, "A credit note")


def check_payment(
    amount: Decimal, owed: Decimal, received_on: date, issued_on: date, today: date
) -> Refusal | None:
    if amount <= 0:
        return _refuse(
            RefusalKind.CONFLICT, "invoices.payment_not_positive", "A payment has to be above zero."
        )
    if received_on > today:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.future_date",
            "A payment cannot be dated in the future.",
        )
    early = _before_issue(received_on, issued_on, "A payment")
    if early is not None:
        return early
    if amount > owed:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.overpayment",
            f"That is more than the {owed:.2f} still owed on this invoice.",
        )
    return None


def credit_amount(requested: Decimal | None, owed: Decimal) -> Decimal | Refusal:
    if owed <= 0:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.nothing_to_credit",
            "Nothing is left on this invoice to credit.",
        )
    if requested is None:
        return owed
    if requested <= 0:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.credit_not_positive",
            "A credit note has to be above zero.",
        )
    if requested > owed:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.credit_too_large",
            f"A credit note cannot exceed the {owed:.2f} still owed on this invoice.",
        )
    return requested
