from datetime import date, datetime
from decimal import Decimal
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

from titlecrm.core.schemas import IsoDay, Money, MonthKey, Text
from titlecrm.modules.invoices.rules import InvoiceStatus, PaymentMethod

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


class InvoicePage(InvoiceFilter):
    before_created_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Limit = 200

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_created_at is None) != (self.before_id is None):
            raise ValueError("send before_created_at and before_id together, or neither")
        return self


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


class MatrixFilter(BaseModel):
    status: InvoiceStatus | None = None
    issued_from: IsoDay | None = None
    issued_to: IsoDay | None = None

    @model_validator(mode="after")
    def short_window(self) -> Self:
        if (
            self.issued_from
            and self.issued_to
            and (self.issued_to - self.issued_from).days >= MATRIX_DAYS
        ):
            raise ValueError(f"the matrix covers at most {MATRIX_DAYS} days")
        return self


class LineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    order_id: UUID | None
    description: str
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
    created_at: datetime


class InvoiceDetail(InvoiceOut):
    void_note: str | None
    client_snapshot: dict[str, object]
    lines: list[LineOut]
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
