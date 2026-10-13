from typing import Annotated, Any, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, model_validator

from titlecrm.core.schemas import Instant, Money, Text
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
