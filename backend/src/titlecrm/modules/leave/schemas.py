from datetime import date
from decimal import Decimal
from typing import Annotated, Self
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    Field,
    Strict,
    StrictBool,
    WithJsonSchema,
    model_validator,
)

from titlecrm.core.schemas import IsoDay as _IsoDay
from titlecrm.core.schemas import Page, Text
from titlecrm.modules.leave.rules import Accrual, CoverMode, Decision, ExtraKind, HalfDay, Status

MOST_DAYS = 366


PLAIN_DAY = {"type": "string", "format": "date"}


def _either(value: object) -> object:
    return value.isoformat() if isinstance(value, date) else value


IsoDay = Annotated[_IsoDay, BeforeValidator(_either), WithJsonSchema(PLAIN_DAY)]
Name = Annotated[Text, Field(min_length=1, max_length=80)]
Reason = Annotated[Text, Field(min_length=1, max_length=500)]
Code = Annotated[Text, Field(pattern=r"^[a-z][a-z0-9_]{1,39}$")]
Days = Annotated[Decimal, Field(ge=Decimal(0), le=Decimal(366), max_digits=5, decimal_places=2)]
PerMonth = Annotated[
    Decimal,
    Field(
        ge=Decimal(0), le=Decimal(30), max_digits=4, decimal_places=1, multiple_of=Decimal("0.5")
    ),
]
SmallInt = Annotated[int, Strict(), Field(ge=0, le=1000)]


class TypeCreate(BaseModel):
    code: Code
    name: Name
    description: Annotated[Text, Field(max_length=300)] | None = None
    paid: StrictBool = True
    half_day_allowed: StrictBool = True
    requires_document: StrictBool = False
    document_after_days: Annotated[int, Strict(), Field(ge=0, le=366)] = 0
    days_per_year: Days = Decimal(0)
    accrual: Accrual = Accrual.NONE
    carry_forward_cap: Days = Decimal(0)
    is_comp_off: StrictBool = False
    expires_after_days: Annotated[int, Strict(), Field(ge=1, le=3660)] | None = None
    encashable: StrictBool = False

    @model_validator(mode="after")
    def coherent(self) -> TypeCreate:
        if self.is_comp_off and (self.accrual is not Accrual.NONE or self.days_per_year != 0):
            raise ValueError("compensatory leave is earned by work, not granted by the year")
        if self.accrual is Accrual.NONE and self.days_per_year != 0:
            raise ValueError("a yearly quota needs an accrual of monthly or annual")
        if self.accrual is not Accrual.NONE and self.days_per_year == 0:
            raise ValueError("an accrual needs a yearly quota")
        return self


class TypeUpdate(BaseModel):
    name: Name | None = None
    description: Annotated[Text, Field(max_length=300)] | None = None
    paid: StrictBool | None = None
    half_day_allowed: StrictBool | None = None
    requires_document: StrictBool | None = None
    document_after_days: Annotated[int, Strict(), Field(ge=0, le=366)] | None = None
    days_per_year: Days | None = None
    accrual: Accrual | None = None
    carry_forward_cap: Days | None = None
    expires_after_days: Annotated[int, Strict(), Field(ge=1, le=3660)] | None = None
    encashable: StrictBool | None = None


class TypeOut(BaseModel):
    id: UUID
    code: str
    name: str
    description: str | None
    paid: bool
    half_day_allowed: bool
    requires_document: bool
    document_after_days: int
    days_per_year: Decimal
    accrual: Accrual
    carry_forward_cap: Decimal
    is_comp_off: bool
    expires_after_days: int | None
    encashable: bool
    earns_monthly_days: bool
    in_use: bool


class PolicyOut(BaseModel):
    version: int
    year_start_month: int
    notice_days: int
    longest_request_days: int
    allows_half_days: bool
    minimum_cover: int
    cover_mode: CoverMode
    weekly_off_mask: int
    exclude_weekly_offs: bool
    exclude_holidays: bool
    backdate_days: int
    pattern_threshold: int
    pattern_window_days: int
    pattern_max_days: int
    comp_half_minutes: int
    comp_full_minutes: int
    days_per_month: Decimal


class PolicyUpdate(BaseModel):
    version: Annotated[int, Strict(), Field(ge=0)]
    year_start_month: Annotated[int, Strict(), Field(ge=1, le=12)]
    notice_days: Annotated[int, Strict(), Field(ge=0, le=90)]
    longest_request_days: Annotated[int, Strict(), Field(ge=1, le=366)]
    allows_half_days: StrictBool
    minimum_cover: SmallInt
    cover_mode: CoverMode
    weekly_off_mask: Annotated[int, Strict(), Field(ge=0, le=127)]
    exclude_weekly_offs: StrictBool
    exclude_holidays: StrictBool
    backdate_days: Annotated[int, Strict(), Field(ge=0, le=366)]
    pattern_threshold: Annotated[int, Strict(), Field(ge=1, le=1000)]
    pattern_window_days: Annotated[int, Strict(), Field(ge=7, le=732)]
    pattern_max_days: Annotated[int, Strict(), Field(ge=1, le=10)]
    comp_half_minutes: Annotated[int, Strict(), Field(ge=30, le=960)]
    comp_full_minutes: Annotated[int, Strict(), Field(ge=30, le=1440)]
    days_per_month: PerMonth | None = None

    @model_validator(mode="after")
    def ordered(self) -> PolicyUpdate:
        if self.comp_full_minutes < self.comp_half_minutes:
            raise ValueError("a full compensatory day needs at least as long as a half day")
        return self


class CoverRuleSet(BaseModel):
    department_id: UUID
    minimum_cover: SmallInt | None = None
    cover_mode: CoverMode | None = None


class CoverRuleOut(BaseModel):
    department_id: UUID
    department_name: str
    minimum_cover: int
    cover_mode: CoverMode
    overridden: bool


class BalanceOut(BaseModel):
    leave_type_id: UUID
    code: str
    name: str
    paid: bool
    is_comp_off: bool
    year_start: date | None
    year_end: date | None
    opening: Decimal
    earned: Decimal
    taken: Decimal
    pending: Decimal
    expired: Decimal
    left: Decimal


class BalancesOut(BaseModel):
    staff_member_id: UUID
    full_name: str
    days_per_month: Decimal
    days_per_month_override: Decimal | None
    balances: list[BalanceOut]


class AllowanceSet(BaseModel):
    staff_member_id: UUID
    days_per_month: PerMonth | None


class RequestCreate(BaseModel):
    leave_type_id: UUID
    starts_on: IsoDay
    ends_on: IsoDay
    half_day: HalfDay | None = None
    reason: Reason
    cover_reason: Reason | None = None
    document_ref: Annotated[Text, Field(min_length=1, max_length=200)] | None = None


class PreviewCreate(BaseModel):
    leave_type_id: UUID
    starts_on: IsoDay
    ends_on: IsoDay
    half_day: HalfDay | None = None
    cover_reason: Reason | None = None
    document_ref: Annotated[Text, Field(min_length=1, max_length=200)] | None = None


class CoverOut(BaseModel):
    department_id: UUID
    department_name: str
    team: int
    off: Decimal
    left: Decimal
    minimum: int
    mode: CoverMode
    short: bool
    others: list[UUID]


class ProblemItem(BaseModel):
    code: str
    detail: str


class PreviewOut(BaseModel):
    days: Decimal
    counted_days: list[date]
    unpaid_days: Decimal
    available: Decimal | None
    remaining: Decimal | None
    notice_days: int
    short_notice: bool
    too_long: bool
    needs_document: bool
    needs_cover_reason: bool
    blocked: bool
    cover: list[CoverOut]
    problems: list[ProblemItem]
    allowed: bool


class DecisionCreate(BaseModel):
    decision: Decision
    note: Reason | None = None


class RequestOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    full_name: str
    leave_type_id: UUID
    type_name: str
    starts_on: date
    ends_on: date
    half_day: HalfDay | None
    days: Decimal
    unpaid_days: Decimal | None
    reason: str
    cover_reason: str | None
    document_ref: str | None
    short_notice: bool
    status: Status
    decided_at: AwareDatetime | None
    decided_by_id: UUID | None
    decision_note: str | None
    cancelled_at: AwareDatetime | None
    created_at: AwareDatetime
    can_decide: bool
    can_cancel: bool


class RequestFilter(Page):
    status: Status | None = None
    staff_member_id: UUID | None = None
    first: IsoDay | None = None
    last: IsoDay | None = None
    pending: bool = False

    @model_validator(mode="after")
    def ordered(self) -> RequestFilter:
        if self.first is not None and self.last is not None and self.last < self.first:
            raise ValueError("the last day is before the first")
        return self


class RangeFilter(BaseModel):
    first: IsoDay
    last: IsoDay

    @model_validator(mode="after")
    def ordered(self) -> RangeFilter:
        if self.last < self.first or (self.last - self.first).days > MOST_DAYS:
            raise ValueError("choose a range of up to a year")
        return self


class DayFilter(RangeFilter):
    staff_member_id: UUID | None = None


class LeaveDayOut(BaseModel):
    staff_member_id: UUID
    day: date
    leave_type_id: UUID
    type_name: str
    weight: Decimal
    unpaid: Decimal


class CalendarEntry(BaseModel):
    request_id: UUID
    staff_member_id: UUID
    full_name: str
    leave_type_id: UUID
    type_name: str
    starts_on: date
    ends_on: date
    half_day: HalfDay | None
    days: Decimal
    status: Status


class CalendarOut(BaseModel):
    entries: list[CalendarEntry]
    holidays: list[date]


class PatternOut(BaseModel):
    staff_member_id: UUID
    full_name: str
    total: int
    mondays: int
    fridays: int
    holiday_bridges: int
    flagged: bool
    dates: list[date]


class CompClaim(BaseModel):
    work_on: IsoDay
    reason: Reason | None = None


class CompOffFilter(BaseModel):
    pending: bool = False
    before_work_on: IsoDay | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 200

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_work_on is None) != (self.before_id is None):
            raise ValueError("send before_work_on and before_id together, or neither")
        return self


class CompOffOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    full_name: str
    work_on: date
    kind: ExtraKind
    worked_minutes: int
    days: Decimal
    reason: str | None
    status: str
    expires_on: date | None
    decided_at: AwareDatetime | None
    decision_note: str | None
    can_decide: bool


class EligibleOut(BaseModel):
    work_on: date
    kind: ExtraKind
    worked_minutes: int
    days: Decimal


class AdjustmentCreate(BaseModel):
    staff_member_id: UUID
    leave_type_id: UUID
    effective_on: IsoDay
    days: Annotated[
        Decimal,
        Field(ge=Decimal(-366), le=Decimal(366), max_digits=5, decimal_places=2),
    ]
    reason: Reason

    @model_validator(mode="after")
    def non_zero(self) -> AdjustmentCreate:
        if self.days == 0:
            raise ValueError("an adjustment of nothing changes nothing")
        return self


class AdjustmentOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    leave_type_id: UUID
    effective_on: date
    days: Decimal
    reason: str
    created_by_id: UUID | None
    created_at: AwareDatetime
