from datetime import date
from typing import Annotated
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    Strict,
    StrictBool,
    WithJsonSchema,
    model_validator,
)

from titlecrm.core.schemas import IsoDay as _IsoDay
from titlecrm.core.schemas import Page, Text
from titlecrm.modules.attendance.models import CorrectionKind, Decision, RosterSource
from titlecrm.modules.attendance.rules import DayStatus, Direction, Flag, WorkLocation

MOST_DAYS = 62


PLAIN_DAY = {"type": "string", "format": "date"}


def _either(value: object) -> object:
    return value.isoformat() if isinstance(value, date) else value


IsoDay = Annotated[_IsoDay, BeforeValidator(_either), WithJsonSchema(PLAIN_DAY)]
Name = Annotated[Text, Field(min_length=1, max_length=120)]
Reason = Annotated[Text, Field(min_length=1, max_length=500)]
Latitude = Annotated[float, Strict(), Field(ge=-90, le=90, allow_inf_nan=False)]
Longitude = Annotated[float, Strict(), Field(ge=-180, le=180, allow_inf_nan=False)]
Code = Annotated[Text, Field(pattern=r"^[a-z][a-z0-9_]{1,39}$")]
Clock = Annotated[Text, Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")]


class SiteCreate(BaseModel):
    name: Name
    latitude: Latitude
    longitude: Longitude
    radius_metres: Annotated[int, Strict(), Field(ge=10, le=10000)] = 250


class SiteUpdate(BaseModel):
    name: Name | None = None
    latitude: Latitude | None = None
    longitude: Longitude | None = None
    radius_metres: Annotated[int, Strict(), Field(ge=10, le=10000)] | None = None


class SiteOut(BaseModel):
    id: UUID
    name: str
    latitude: float
    longitude: float
    radius_metres: int


class ShiftCreate(BaseModel):
    code: Code
    name: Name
    starts_at: Clock
    duration_minutes: Annotated[int, Strict(), Field(ge=60, le=960)]
    colour: Annotated[Text, Field(min_length=1, max_length=20)] | None = None


class ShiftUpdate(BaseModel):
    name: Name | None = None
    starts_at: Clock | None = None
    duration_minutes: Annotated[int, Strict(), Field(ge=60, le=960)] | None = None
    colour: Annotated[Text, Field(min_length=1, max_length=20)] | None = None


class ShiftOut(BaseModel):
    id: UUID
    code: str
    name: str
    starts_at: str
    duration_minutes: int
    ends_at: str
    crosses_midnight: bool
    colour: str | None


class PatternSet(BaseModel):
    staff_member_id: UUID
    days: dict[Annotated[int, Field(ge=1, le=7)], UUID | None]


class EntrySet(BaseModel):
    staff_member_id: UUID
    work_on: IsoDay
    shift_id: UUID | None = None


class RosterDayOut(BaseModel):
    work_on: date
    shift_id: UUID | None
    source: RosterSource | None
    holiday: bool


class RosterRowOut(BaseModel):
    staff_member_id: UUID
    full_name: str
    pattern: dict[int, UUID | None]
    days: list[RosterDayOut]


class RosterFilter(BaseModel):
    first: IsoDay
    last: IsoDay
    department_id: UUID | None = None

    @model_validator(mode="after")
    def ordered(self) -> RosterFilter:
        if self.last < self.first or (self.last - self.first).days > MOST_DAYS:
            raise ValueError("choose a range of up to 63 days")
        return self


class PunchCreate(BaseModel):
    direction: Direction
    location: WorkLocation = WorkLocation.OFFICE
    location_consent: StrictBool = False
    latitude: Latitude | None = None
    longitude: Longitude | None = None
    accuracy_metres: Annotated[int, Strict(), Field(ge=0, le=100000)] | None = None

    @model_validator(mode="after")
    def located(self) -> PunchCreate:
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("send both latitude and longitude, or neither")
        return self


class PunchOut(BaseModel):
    id: UUID
    staff_member_id: UUID
    direction: Direction
    punched_at: AwareDatetime
    work_on: date
    source: str
    site_id: UUID | None
    flag_reason: Flag | None
    located: bool


class DayOut(BaseModel):
    staff_member_id: UUID
    work_on: date
    status: DayStatus
    shift_id: UUID | None
    shift_name: str | None
    first_in: AwareDatetime | None
    last_out: AwareDatetime | None
    worked_minutes: int
    late_minutes: int
    overtime_minutes: int
    missing: Direction | None
    flagged: bool
    holiday: bool
    location: WorkLocation | None


class TodayOut(BaseModel):
    day: DayOut
    punches: list[PunchOut]
    on_the_clock: bool
    staff_tz: str
    last_location: WorkLocation | None


class LocationSet(BaseModel):
    work_on: IsoDay
    location: WorkLocation


class DayFilter(BaseModel):
    first: IsoDay
    last: IsoDay
    staff_member_id: UUID | None = None

    @model_validator(mode="after")
    def ordered(self) -> DayFilter:
        if self.last < self.first or (self.last - self.first).days > MOST_DAYS:
            raise ValueError("choose a range of up to 63 days")
        return self


class PendingFilter(Page):
    pending: bool = False


class CorrectionCreate(BaseModel):
    work_on: IsoDay
    kind: CorrectionKind
    claimed_in_at: AwareDatetime | None = None
    claimed_out_at: AwareDatetime | None = None
    location: WorkLocation | None = None
    reason: Reason

    @model_validator(mode="after")
    def located(self) -> CorrectionCreate:
        if self.kind is CorrectionKind.LOCATION and self.location is None:
            raise ValueError("a location correction needs the location")
        return self


class DecisionCreate(BaseModel):
    decision: Decision
    note: Reason | None = None


class DecidedOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    decision: Decision | None
    decided_at: AwareDatetime | None
    decided_by_id: UUID | None
    decision_note: str | None
    created_at: AwareDatetime


class CorrectionOut(DecidedOut):
    id: UUID
    staff_member_id: UUID
    full_name: str
    work_on: date
    kind: CorrectionKind
    claimed_in_at: AwareDatetime | None
    claimed_out_at: AwareDatetime | None
    location: WorkLocation | None
    reason: str
    can_decide: bool


class OvertimeCreate(BaseModel):
    work_on: IsoDay
    minutes: Annotated[int, Strict(), Field(ge=1, le=960)]
    reason: Reason


class OvertimeOut(DecidedOut):
    id: UUID
    staff_member_id: UUID
    full_name: str
    work_on: date
    minutes: int
    computed_minutes: int
    reason: str
    can_decide: bool


class SwapCreate(BaseModel):
    cover_staff_member_id: UUID
    work_on: IsoDay
    reason: Reason


class SwapResponse(BaseModel):
    agree: StrictBool


class SwapOut(DecidedOut):
    id: UUID
    requester_staff_member_id: UUID
    requester_name: str
    cover_staff_member_id: UUID
    cover_name: str
    work_on: date
    reason: str
    cover_response: str | None
    cover_responded_at: AwareDatetime | None
    can_decide: bool


class LateOut(BaseModel):
    staff_member_id: UUID
    full_name: str
    work_on: date
    shift_name: str | None
    due: str | None
    arrived: AwareDatetime
    late_minutes: int
    reason: str | None
    waived: bool


class LateReasonCreate(BaseModel):
    work_on: IsoDay
    reason: Reason


class LateWaive(BaseModel):
    staff_member_id: UUID
    work_on: IsoDay
    waived: StrictBool


class SettingsOut(BaseModel):
    late_grace_minutes: int
    overtime_min_minutes: int
    overtime_monthly_cap_minutes: int
    overtime_needs_approval: bool
    overtime_rate_bps: int


class SettingsUpdate(BaseModel):
    late_grace_minutes: Annotated[int, Strict(), Field(ge=0, le=120)]
    overtime_min_minutes: Annotated[int, Strict(), Field(ge=1, le=240)]
    overtime_monthly_cap_minutes: Annotated[int, Strict(), Field(ge=0, le=100000)]
    overtime_needs_approval: StrictBool
    overtime_rate_bps: Annotated[int, Strict(), Field(ge=10000, le=100000)]
