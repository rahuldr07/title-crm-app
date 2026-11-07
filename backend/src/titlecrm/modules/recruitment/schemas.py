from datetime import date
from decimal import Decimal
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, Field, StringConstraints, WithJsonSchema

from titlecrm.core.schemas import Instant, Page, Text
from titlecrm.core.schemas import IsoDay as _IsoDay
from titlecrm.modules.recruitment.rules import Employment, OpeningStatus, Stage
from titlecrm.modules.staff import Code, Email, Phone, StaffOut

PLAIN_DAY = {"type": "string", "format": "date"}


def _either(value: object) -> object:
    return value.isoformat() if isinstance(value, date) else value


IsoDay = Annotated[_IsoDay, BeforeValidator(_either), WithJsonSchema(PLAIN_DAY)]
Title = Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
Reason = Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]
Seats = Annotated[int, Field(ge=1, le=50)]
Experience = Annotated[Decimal, Field(ge=0, le=60, max_digits=4, decimal_places=1)]


class OpeningCreate(BaseModel):
    title: Title
    department_id: UUID | None = None
    seats: Seats
    employment_type: Employment = Employment.FULL_TIME
    reason: Reason


class OpeningOut(BaseModel):
    id: UUID
    title: str
    department_id: UUID | None
    seats: int
    filled: int
    employment_type: Employment
    reason: str
    status: OpeningStatus
    opened_at: Instant
    closed_at: Instant | None


class OpeningFilter(Page):
    status: OpeningStatus | None = None


class CandidateCreate(BaseModel):
    opening_id: UUID
    full_name: Annotated[
        Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ]
    experience_years: Experience = Decimal(0)
    source: Annotated[Text, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    note: Annotated[Text, Field(max_length=500)] = ""


class CandidateFilter(Page):
    opening_id: UUID | None = None
    stage: Stage | None = None


class CandidateOut(BaseModel):
    id: UUID
    opening_id: UUID
    opening_title: str
    full_name: str
    experience_years: Decimal
    source: str
    note: str
    stage: Stage
    stage_since: Instant
    rejected_reason: str | None
    left_stage: Stage | None
    withdrawn_at: Instant | None
    withdrawn_by_id: UUID | None
    staff_member_id: UUID | None
    applied_at: Instant
    joined_at: Instant | None


class EventOut(BaseModel):
    from_stage: str | None
    to_stage: str
    at: Instant
    actor_id: UUID | None
    note: str | None


class CandidateDetailOut(BaseModel):
    candidate: CandidateOut
    events: list[EventOut]


class RejectCreate(BaseModel):
    reason: Reason


class WithdrawCreate(BaseModel):
    reason: Reason


class JoinCreate(BaseModel):
    joined_on: IsoDay
    work_email: Email | None = None
    employee_code: Code | None = None
    phone_e164: Phone | None = None
    born_on: IsoDay | None = None
    department_ids: Annotated[list[UUID], Field(max_length=20)] | None = None


class JoinedOut(BaseModel):
    candidate: CandidateOut
    staff: StaffOut


class DraftOut(BaseModel):
    full_name: str
    department_ids: list[UUID]
    joined_on: date
