from datetime import date
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool

from titlecrm.core.schemas import ClientZone, IsoDay, Text
from titlecrm.modules.company.models import (
    Calendar,
    DateFormat,
    StageAccessKind,
    StatusKind,
    WaitingOn,
    WaitWho,
    WorkflowStage,
)


class StaffZone(StrEnum):
    KOLKATA = "Asia/Kolkata"
    UTC = "UTC"


class CompanyOut(BaseModel):
    id: UUID
    name: str
    slug: str
    status: str
    plan: str
    seats: int
    seats_used: int
    home_state: str | None
    staff_tz: str
    client_tz: str
    date_format: DateFormat


class CompanyUpdate(BaseModel):
    home_state: Annotated[Text, Field(min_length=1, max_length=64)] | None = None
    staff_tz: StaffZone | None = None
    client_tz: ClientZone | None = None
    date_format: DateFormat | None = None


class HolidayCreate(BaseModel):
    day: IsoDay
    name: Annotated[Text, Field(min_length=1, max_length=100)]
    calendar: Calendar


class HolidayOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    day: date
    name: str
    calendar: Calendar


class HolidayFilter(BaseModel):
    year: Annotated[int, Field(ge=2000, le=2100)]
    calendar: Calendar | None = None


class StatusOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    code: str
    name: str
    kind: StatusKind
    position: int
    pauses_clock: bool
    needs_reason: bool
    is_locked: bool


class StatusUpdate(BaseModel):
    name: Annotated[Text, Field(min_length=1, max_length=60)] | None = None
    pauses_clock: StrictBool | None = None
    needs_reason: StrictBool | None = None


class WaitingStatusOut(BaseModel):
    id: UUID
    code: str
    name: str
    needs_reason: bool
    pauses_clock: bool
    waiting_on: WaitingOn | None
    retired: bool


class WaitRuleOut(BaseModel):
    status: str
    stage: WorkflowStage
    who: WaitWho


class StageAccessOut(BaseModel):
    stage: WorkflowStage
    department_id: UUID
    access: StageAccessKind


class WorkflowOut(BaseModel):
    version: int
    statuses: list[WaitingStatusOut]
    waits: list[WaitRuleOut]
    access: list[StageAccessOut]
    scale: Annotated[list[str], Field(min_length=5, max_length=5)]
