from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    WithJsonSchema,
    model_validator,
)

from titlecrm.core.schemas import IsoDay, Money, MonthKey, Page, Text
from titlecrm.modules.invoices.rules import EntryKind, InvoiceStatus, PaymentMethod

Note = Annotated[Text, Field(min_length=1, max_length=2000)]
Reference = Annotated[Text, Field(min_length=1, max_length=120)]
MATRIX_DAYS = 366
Limit = Annotated[int, Field(ge=1, le=200)]
POSITIVE_PATTERN = r"^(0\.(0[1-9]|[1-9][0-9]?)|[1-9][0-9]{0,11}(\.[0-9]{1,2})?)$"


def _positive(value: Decimal) -> Decimal:
    if value <= 0:
        raise ValueError("an amount above zero")
    return value


Positive = Annotated[
    Money,
    AfterValidator(_positive),
    WithJsonSchema({"type": "string", "pattern": POSITIVE_PATTERN, "examples": ["25.50"]}),
]


class DraftCreate(BaseModel):
    client_id: UUID
    month: MonthKey | None = None
    order_id: UUID | None = None


class InvoiceIssue(BaseModel):
    issued_on: IsoDay | None = None


class InvoiceVoid(BaseModel):
    note: Note


class PaymentCreate(BaseModel):
    amount: Positive
    received_on: IsoDay | None = None
    method: PaymentMethod
    reference: Reference | None = None


class CreditNoteCreate(BaseModel):
    amount: Positive | None = None
    reason_note: Note
    issued_on: IsoDay | None = None


class InvoiceFilter(BaseModel):
    client_id: UUID | None = None
    status: InvoiceStatus | None = None
    month: MonthKey | None = None
    issued_from: IsoDay | None = None
    issued_to: IsoDay | None = None
    sent: bool | None = None


class InvoicePage(InvoiceFilter, Page):
    pass


class UnbilledFilter(BaseModel):
    client_id: UUID | None = None
    after_delivered_at: AwareDatetime | None = None
    after_id: UUID | None = None
    limit: Limit = 200

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.after_delivered_at is None) != (self.after_id is None):
            raise ValueError("send after_delivered_at and after_id together, or neither")
        return self


class IssuedWindow(BaseModel):
    issued_from: IsoDay | None = None
    issued_to: IsoDay | None = None

    @model_validator(mode="after")
    def short_window(self) -> Self:
        if (
            self.issued_from
            and self.issued_to
            and (self.issued_to - self.issued_from).days >= MATRIX_DAYS
        ):
            raise ValueError(f"a window covers at most {MATRIX_DAYS} days")
        return self


class MatrixFilter(IssuedWindow):
    status: InvoiceStatus | None = None


class SummaryBy(StrEnum):
    MONTH = "month"
    CLIENT = "client"


class SummaryFilter(IssuedWindow):
    by: SummaryBy = SummaryBy.MONTH


class StatementFilter(BaseModel):
    client_id: UUID


class GlanceFilter(BaseModel):
    client_id: UUID | None = None


class LineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    order_id: UUID | None
    cost_id: UUID | None = None
    description: str
    quantity: int
    unit_amount: Money
    amount: Money
    product_code: str | None
    product_name: str | None


class ProductLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    product_code: str | None
    product_name: str | None
    quantity: int
    unit_amount: Money
    amount: Money


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    invoice_id: UUID
    received_on: date
    amount: Money
    method: PaymentMethod
    reference: str | None
    created_at: datetime


class CreditNoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    number: str
    invoice_id: UUID
    issued_on: date
    amount: Money
    reason_note: str
    created_at: datetime


class InvoiceOut(BaseModel):
    id: UUID
    number: str | None
    client_id: UUID
    client_code: str
    client_name: str
    period_month: str | None
    month: str | None
    issued_on: date | None
    due_on: date | None
    status: InvoiceStatus
    partly_paid: bool
    line_count: int
    subtotal: Money
    total: Money
    paid: Money
    credited: Money
    outstanding: Money
    voided_at: datetime | None
    sent_at: datetime | None
    sent_to: str | None
    created_at: datetime


class InvoiceDetail(InvoiceOut):
    void_note: str | None
    client_snapshot: dict[str, object]
    lines: list[LineOut]
    by_product: list[ProductLineOut]
    payments: list[PaymentOut]
    credit_notes: list[CreditNoteOut]


class UnbilledOrderOut(BaseModel):
    order_id: UUID
    number: str
    client_id: UUID
    client_code: str
    client_name: str
    invoices_every_order: bool
    client_file_number: str | None
    delivered_at: datetime
    month: str
    fee: Money
    charges: Money = Decimal(0)


class MatrixCell(BaseModel):
    client_id: UUID
    month: str
    invoices: int
    amount: Money


class MatrixClient(BaseModel):
    client_id: UUID
    code: str
    name: str
    total: Money


class MatrixOut(BaseModel):
    months: list[str]
    clients: list[MatrixClient]
    cells: list[MatrixCell]
    month_totals: dict[str, Money]
    grand_total: Money


class AgeingBuckets(BaseModel):
    not_yet_due: Money
    days_1_30: Money
    days_31_60: Money
    days_61_90: Money
    over_90: Money
    total: Money
    invoices: int


class AgeingRow(AgeingBuckets):
    client_id: UUID
    client_code: str
    client_name: str


class AgeingOut(BaseModel):
    rows: list[AgeingRow]
    totals: AgeingBuckets


class MoneyFigures(BaseModel):
    invoices: int
    orders: int
    billed: Money
    paid: Money
    credited: Money
    owed: Money
    overdue: Money
    overdue_invoices: int


class GlanceOut(MoneyFigures):
    unbilled_orders: int
    unbilled_amount: Money
    clients_to_bill: int
    lifetime_orders: int


class SummaryRow(MoneyFigures):
    month: str | None
    client_id: UUID | None
    client_code: str | None
    client_name: str | None


class SummaryOut(BaseModel):
    rows: list[SummaryRow]
    totals: MoneyFigures


class ToBillOut(BaseModel):
    client_id: UUID
    client_code: str
    client_name: str
    invoices_every_order: bool
    month: str | None
    orders: int
    amount: Money
    oldest_delivered_at: datetime
    open_draft_id: UUID | None


class StatementLineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    on: date
    kind: EntryKind
    invoice_id: UUID
    description: str
    charge: Money
    credit: Money
    running: Money


class OpenItemOut(BaseModel):
    invoice_id: UUID
    number: str
    due_on: date
    days_late: int
    balance: Money


class StatementOut(BaseModel):
    client_id: UUID
    client_code: str
    client_name: str
    today: date
    lines: list[StatementLineOut]
    open: list[OpenItemOut]
    owed: Money
    overdue: Money


class InvoiceSort(StrEnum):
    OWED = "owed"
    NUMBER = "number"
    CLIENT = "client"
    MONTH = "month"
    ISSUED = "issued"
    DUE = "due"
    TOTAL = "total"
    OUTSTANDING = "outstanding"


class InvoiceDir(StrEnum):
    ASC = "asc"
    DESC = "desc"


class InvoiceListQuery(InvoiceFilter):
    q: Annotated[Text, Field(min_length=2, max_length=100)] | None = None
    month_from: MonthKey | None = None
    month_to: MonthKey | None = None
    sort: InvoiceSort = InvoiceSort.OWED
    dir: InvoiceDir = InvoiceDir.ASC
    offset: Annotated[int, Field(ge=0, le=1_000_000)] = 0
    limit: Annotated[int, Field(ge=1, le=100)] = 25


class InvoiceTotals(BaseModel):
    billed: Money
    paid: Money
    due: Money


class InvoiceCounts(BaseModel):
    all: int
    draft: int
    issued: int
    partly_paid: int
    paid: int
    credited: int
    overdue: int
    void: int


class InvoiceList(BaseModel):
    rows: list[InvoiceOut]
    total: int
    totals: InvoiceTotals
    counts: InvoiceCounts
