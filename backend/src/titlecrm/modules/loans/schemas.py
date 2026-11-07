from datetime import date
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StrictInt

from titlecrm.core.schemas import Instant, Money, NonNegativeMoney, Page, PositiveMoney, Text
from titlecrm.modules.loans.rules import Action, Kind, Move, Status

Note = Annotated[Text, Field(min_length=1, max_length=300)]
Bps = Annotated[StrictInt, Field(ge=0, le=1_200_000)]
AdvanceBps = Annotated[StrictInt, Field(ge=0, le=100_000)]


class LimitOut(BaseModel):
    kind: Kind
    monthly_pay: Money
    limit: Money
    annual_ctc_known: bool


class RequestCreate(BaseModel):
    kind: Kind
    amount: PositiveMoney
    emi: PositiveMoney
    note: Note
    staff_member_id: UUID | None = None


class PreviewCreate(BaseModel):
    kind: Kind
    amount: PositiveMoney
    emi: PositiveMoney
    staff_member_id: UUID | None = None


class MoveCreate(BaseModel):
    move: Move
    note: Annotated[Text, Field(max_length=300)] | None = None


class LoanFilter(Page):
    status: Status | None = None
    staff_member_id: UUID | None = None
    open_only: bool = False


class ScheduleRowOut(BaseModel):
    seq: int
    period: str
    amount: Money
    paid: bool
    opening_balance: Money
    perquisite: Money


class ProblemItem(BaseModel):
    code: str
    detail: str


class PreviewOut(BaseModel):
    allowed: bool
    problems: list[ProblemItem]
    limit: LimitOut
    months: int
    schedule: list[ScheduleRowOut]
    perquisite_total: Money


class LoanOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    staff_name: str
    kind: Kind
    amount: Money
    emi: Money
    recovered: Money
    outstanding: Money
    status: Status
    note: str
    requested_at: Instant
    decided_at: Instant | None
    decided_by_id: UUID | None
    decision_note: str | None
    taken_on: date | None
    next_period: str | None
    can_decide: bool


class EventOut(BaseModel):
    action: Action
    at: Instant
    actor_id: UUID | None
    note: str | None


class RecoveryOut(BaseModel):
    period: str
    amount: Money
    run_id: UUID | None
    recovered_at: Instant


class LoanDetailOut(BaseModel):
    loan: LoanOut
    events: list[EventOut]
    recoveries: list[RecoveryOut]
    schedule: list[ScheduleRowOut]
    perquisite_total: Money


class SettingsOut(BaseModel):
    advance_bps_of_monthly: int
    loan_bps_of_monthly: int
    max_months: int
    benchmark_bps: int
    perquisite_exempt_below: Money
    benchmark_note: str
    saved: bool


class SettingsUpdate(BaseModel):
    advance_bps_of_monthly: AdvanceBps
    loan_bps_of_monthly: Bps
    max_months: Annotated[StrictInt, Field(ge=1, le=120)]
    benchmark_bps: Annotated[StrictInt, Field(ge=0, le=10000)]
    perquisite_exempt_below: NonNegativeMoney
    benchmark_note: Note
