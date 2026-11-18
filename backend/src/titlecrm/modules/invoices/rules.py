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
class Charge:
    cost_id: UUID
    description: str
    amount: Decimal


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
    product_code: str | None = None
    product_name: str | None = None
    charges: tuple[Charge, ...] = ()


@dataclass(frozen=True, slots=True)
class LineDraft:
    order_id: UUID | None
    description: str
    quantity: int
    unit_amount: Decimal
    amount: Decimal
    product_code: str | None
    product_name: str | None
    cost_id: UUID | None = None


@dataclass(frozen=True, slots=True)
class ProductLine:
    product_code: str | None
    product_name: str | None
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
        order.product_code,
        order.product_name,
    )


def lines_for(order: Delivered) -> list[LineDraft]:
    return [
        line_for(order),
        *(
            LineDraft(
                None,
                f"{order.number} · {charge.description}",
                1,
                charge.amount,
                line_amount(charge.amount, 1),
                None,
                None,
                charge.cost_id,
            )
            for charge in order.charges
        ),
    ]


def group_lines(lines: Iterable[ProductLine]) -> list[ProductLine]:
    grouped: dict[tuple[str | None, Decimal], list[ProductLine]] = {}
    for line in lines:
        grouped.setdefault((line.product_code, line.unit_amount), []).append(line)
    merged = [
        ProductLine(
            code,
            items[0].product_name,
            sum(item.quantity for item in items),
            unit,
            total_of(item.amount for item in items),
        )
        for (code, unit), items in grouped.items()
    ]
    return sorted(
        merged,
        key=lambda line: (line.product_code is None, line.product_code or "", line.unit_amount),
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


class AgeBucket(StrEnum):
    NOT_YET_DUE = "not_yet_due"
    DAYS_1_30 = "days_1_30"
    DAYS_31_60 = "days_31_60"
    DAYS_61_90 = "days_61_90"
    OVER_90 = "over_90"


AGE_LIMITS = (
    (0, AgeBucket.NOT_YET_DUE),
    (30, AgeBucket.DAYS_1_30),
    (60, AgeBucket.DAYS_31_60),
    (90, AgeBucket.DAYS_61_90),
)


def days_past_due(due: date, today: date) -> int:
    return max(0, (today - due).days)


def age_bucket(days: int) -> AgeBucket:
    for limit, bucket in AGE_LIMITS:
        if days <= limit:
            return bucket
    return AgeBucket.OVER_90


def check_send(
    *, number: str | None, sent_on: date | None, client: str, email: str | None
) -> Refusal | None:
    if number is None:
        return _refuse(
            RefusalKind.CONFLICT, "invoices.not_issued", "Only an issued invoice can be sent."
        )
    if sent_on is not None:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.already_sent",
            f"{number} was already sent on {sent_on.isoformat()}.",
        )
    if not email:
        return _refuse(
            RefusalKind.CONFLICT,
            "invoices.no_billing_email",
            f"{client} has no billing email — add one on the client first.",
        )
    return None


class EntryKind(StrEnum):
    INVOICE = "invoice"
    PAYMENT = "payment"
    CREDIT_NOTE = "credit_note"


@dataclass(frozen=True, slots=True)
class Billed:
    invoice_id: UUID
    number: str
    issued_on: date
    month: str | None
    orders: int
    total: Decimal
    due: date
    balance: Decimal


@dataclass(frozen=True, slots=True)
class Received:
    invoice_id: UUID
    number: str
    on: date
    method: PaymentMethod
    reference: str | None
    amount: Decimal


@dataclass(frozen=True, slots=True)
class Credited:
    invoice_id: UUID
    number: str
    on: date
    note_number: str
    reason: str
    amount: Decimal


@dataclass(frozen=True, slots=True)
class StatementLine:
    on: date
    kind: EntryKind
    invoice_id: UUID
    description: str
    charge: Decimal
    credit: Decimal
    running: Decimal


@dataclass(frozen=True, slots=True)
class OpenItem:
    invoice: Billed
    days_late: int


@dataclass(frozen=True, slots=True)
class Statement:
    lines: list[StatementLine]
    open: list[OpenItem]
    owed: Decimal
    overdue: Decimal


def _charge(billed: Billed) -> tuple[date, EntryKind, UUID, str, Decimal, Decimal]:
    noun = "order" if billed.orders == 1 else "orders"
    parts = [f"Invoice {billed.number}", billed.month, f"{billed.orders} {noun}"]
    text = " · ".join(part for part in parts if part)
    return billed.issued_on, EntryKind.INVOICE, billed.invoice_id, text, billed.total, ZERO


def _payment(paid: Received) -> tuple[date, EntryKind, UUID, str, Decimal, Decimal]:
    how = " ".join(part for part in (paid.method.value.upper(), paid.reference) if part)
    text = f"Payment on {paid.number} · {how}"
    return paid.on, EntryKind.PAYMENT, paid.invoice_id, text, ZERO, paid.amount


def _credit(note: Credited) -> tuple[date, EntryKind, UUID, str, Decimal, Decimal]:
    text = f"Credit note {note.note_number} on {note.number} · {note.reason}"
    return note.on, EntryKind.CREDIT_NOTE, note.invoice_id, text, ZERO, note.amount


def statement(
    invoices: Sequence[Billed],
    payments: Sequence[Received],
    credits: Sequence[Credited],
    today: date,
) -> Statement:
    events = [
        *map(_charge, invoices),
        *map(_payment, payments),
        *map(_credit, credits),
    ]
    running = ZERO
    lines: list[StatementLine] = []
    for on, kind, invoice_id, text, charge, credit in sorted(
        events, key=lambda event: (event[0], event[4] <= 0)
    ):
        running = USD_CENTS(running + charge - credit)
        lines.append(StatementLine(on, kind, invoice_id, text, charge, credit, running))
    still = sorted(
        (item for item in invoices if item.balance > 0), key=lambda item: (item.due, item.number)
    )
    items = [OpenItem(item, days_past_due(item.due, today)) for item in still]
    return Statement(
        lines,
        items,
        running,
        total_of(item.invoice.balance for item in items if item.days_late > 0),
    )
