from datetime import date
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, model_validator

from titlecrm.core.schemas import Instant, IsoDay, Money, NonNegativeMoney, PositiveMoney, Text
from titlecrm.modules.petty_cash.rules import EntryKind

Name = Annotated[Text, Field(min_length=1, max_length=80)]
What = Annotated[Text, Field(min_length=1, max_length=200)]
Note = Annotated[Text, Field(max_length=300)]
Days = Annotated[int, Field(ge=1, le=90)]


class BoxCreate(BaseModel):
    name: Name
    custodian_staff_id: UUID
    float_amount: NonNegativeMoney
    entry_limit: PositiveMoney
    count_every_days: Days = 7


class BoxUpdate(BaseModel):
    name: Name | None = None
    custodian_staff_id: UUID | None = None
    float_amount: NonNegativeMoney | None = None
    entry_limit: PositiveMoney | None = None
    count_every_days: Days | None = None


class BoxOut(BaseModel):
    id: UUID
    name: str
    custodian_staff_id: UUID
    custodian_name: str
    float_amount: Money
    entry_limit: Money
    count_every_days: int
    balance: Money
    last_counted_on: date | None
    last_counted_by_name: str | None
    count_due: bool
    unvouched: int
    retired: bool


class EntryCreate(BaseModel):
    kind: EntryKind
    what: What
    party: Annotated[Text, Field(max_length=120)] | None = None
    amount: PositiveMoney
    occurred_on: IsoDay | None = None
    receipt: StrictBool = False


class LedgerRowOut(BaseModel):
    id: UUID
    voucher: int
    kind: EntryKind
    what: str
    party: str | None
    amount: Money
    occurred_on: date
    receipt: bool
    balance_before: Money
    balance_after: Money
    recorded_by_id: UUID | None


class LedgerFilter(BaseModel):
    first: IsoDay | None = None
    last: IsoDay | None = None
    before_on: IsoDay | None = None
    before_voucher: Annotated[int, Field(ge=1)] | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 200

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_on is None) != (self.before_voucher is None):
            raise ValueError("send before_on and before_voucher together, or neither")
        return self

    @property
    def cursor(self) -> tuple[object, object] | None:
        return None if self.before_on is None else (self.before_on, self.before_voucher)


class CountCreate(BaseModel):
    counted: NonNegativeMoney
    note: Note | None = None


class CountOut(BaseModel):
    id: UUID
    box_id: UUID
    counted: Money
    counted_at: Instant
    counted_by_id: UUID | None
    counted_by_name: str | None
    note: str | None
    expected: Money | None
    variance: Money | None
