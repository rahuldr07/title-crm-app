from datetime import date
from decimal import Decimal
from enum import StrEnum
from typing import Annotated, Any, Self
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    Field,
    PlainSerializer,
    StrictBool,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema

from titlecrm.core.schemas import Instant, Money, Text, WholeNumber
from titlecrm.modules.orders.rules import EventKind, Stage, StageStatus, Standing, Tier
from titlecrm.modules.sla import SlaStanding

Code = Annotated[Text, Field(min_length=1, max_length=40)]
Line = Annotated[Text, Field(min_length=1, max_length=200)]
Reason = Annotated[Text, Field(max_length=500)]
Note = Annotated[Text, Field(max_length=2000)]
Version = Annotated[int, Field(ge=0)]


class OrderCreate(BaseModel):
    client_id: UUID
    product_id: UUID
    tier: Tier = Tier.STANDARD
    county_id: UUID | None = None
    client_file_number: Annotated[Text, Field(min_length=1, max_length=60)] | None = None
    property_street: Line
    property_city: Line
    property_state: Annotated[Text, Field(pattern=r"^[A-Z]{2}$")]
    property_zip: Annotated[Text, Field(pattern=r"^[0-9]{5}(-[0-9]{4})?$")] | None = None
    received_at: AwareDatetime | None = None


class Seen(BaseModel):
    expected_status: Code
    lock_version: Version


class OrderMove(Seen):
    to: Code
    reason: Reason | None = None
    note: Note | None = None


class OrderCancel(Seen):
    reason: Reason
    note: Note | None = None


class OrderReopen(Seen):
    reason: Reason
    to: Code | None = None
    note: Note | None = None


class OrderFilter(BaseModel):
    status: Code | None = None
    client_id: UUID | None = None
    q: Annotated[Text, Field(min_length=1, max_length=100)] | None = None
    before_received_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_received_at is None) != (self.before_id is None):
            raise ValueError("send before_received_at and before_id together, or neither")
        return self


class StageOut(BaseModel):
    stage: Stage
    status: StageStatus
    started_at: Instant | None
    finished_at: Instant | None
    finished_by_id: UUID | None
    checkpoint_at: Instant | None


class EventOut(BaseModel):
    id: UUID
    kind: EventKind
    from_status_code: str | None
    to_status_code: str | None
    reason: str | None
    note: str | None
    data: dict[str, Any]
    actor_id: UUID | None
    occurred_at: Instant


class OrderOut(BaseModel):
    id: UUID
    number: str
    client_id: UUID
    product_id: UUID
    client_file_number: str | None
    tier: Tier
    status: str
    resume_status: str | None
    standing: Standing
    sla_standing: SlaStanding | None
    property_street: str
    property_city: str
    property_state: str
    property_zip: str | None
    county_id: UUID | None
    received_at: Instant
    promise_hours: int
    turnaround_hours: int
    due_at: Instant
    paused_at: Instant | None
    delivered_at: Instant | None
    rate_card_id: UUID | None
    fee: Money | None
    fee_breakdown: dict[str, Any] | None
    cancelled_at: Instant | None
    cancelled_by_id: UUID | None
    cancel_reason: str | None
    cancel_note: str | None
    reopened_at: Instant | None
    reopened_by_id: UUID | None
    reopen_reason: str | None
    reopen_note: str | None
    lock_version: int
    stages: list[StageOut]


class OrderDetail(OrderOut):
    events: list[EventOut]


Score = Annotated[WholeNumber, Field(ge=1, le=5)]


class RatingStage(StrEnum):
    SEARCH = "search"
    TYPING = "typing"


class RatingCreate(BaseModel):
    stage: RatingStage
    accuracy: Score
    completeness: Score
    format: Score
    note: Note | None = None


class RatingRevisionOut(BaseModel):
    revision: int
    rater_id: UUID
    accuracy: int
    completeness: int
    format: int
    overall: Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str)]
    defect: bool
    note: str | None
    rated_at: Instant


class RatingOut(BaseModel):
    id: UUID
    order_id: UUID
    stage: RatingStage
    rated_id: UUID
    rater_id: UUID
    accuracy: int
    completeness: int
    format: int
    overall: Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str)]
    defect: bool
    lowest_criterion: str | None
    note: str | None
    rated_at: Instant
    revision: int
    revisions: list[RatingRevisionOut]


class QualitySettingsOut(BaseModel):
    rating_required: bool
    defect_threshold: int


class QualitySettingsUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        if isinstance(data, dict):
            for name in ("rating_required", "defect_threshold"):
                if name in data and data[name] is None:
                    raise ValueError(f"{name} cannot be cleared")
        return data

    rating_required: StrictBool | SkipJsonSchema[None] = None
    defect_threshold: Annotated[WholeNumber, Field(ge=1, le=4)] | SkipJsonSchema[None] = None


class QualityRange(BaseModel):
    since: date | None = None
    until: date | None = None
    stage: RatingStage | None = None


class PersonRange(QualityRange):
    person_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50


Percent = Annotated[Decimal, PlainSerializer(lambda v: f"{v:.2f}", return_type=str)]


class QualityFigures(BaseModel):
    count: int
    accuracy: Percent | None
    completeness: Percent | None
    format: Percent | None
    overall: Percent | None
    defects: int
    defect_rate: Percent | None


class PersonQuality(QualityFigures):
    person_id: UUID


class DepartmentQuality(QualityFigures):
    department: RatingStage


class ClientQuality(QualityFigures):
    client_id: UUID


class RatingEntry(BaseModel):
    id: UUID
    order_id: UUID
    order_number: str
    client_id: UUID
    stage: RatingStage
    rated_id: UUID
    rater_id: UUID
    accuracy: int
    completeness: int
    format: int
    overall: Percent
    defect: bool
    lowest_criterion: str | None
    note: str | None
    rated_at: Instant
