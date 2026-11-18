from datetime import date
from enum import StrEnum
from typing import Annotated, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StrictBool, model_validator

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


Code = Annotated[Text, Field(min_length=1, max_length=40)]


class WaitingStatusIn(BaseModel):
    code: Code
    needs_reason: StrictBool
    waiting_on: WaitingOn | None
    retired: StrictBool


class WaitRuleIn(BaseModel):
    status: Code
    stage: WorkflowStage
    who: WaitWho


class WorkflowChange(BaseModel):
    expected_version: int
    statuses: list[WaitingStatusIn]
    waits: list[WaitRuleIn]
    access: list[StageAccessOut]
    scale: Annotated[
        list[Annotated[Text, Field(min_length=1, max_length=30)]],
        Field(min_length=5, max_length=5),
    ]

    @model_validator(mode="after")
    def each_once(self) -> Self:
        if len({s.code for s in self.statuses}) != len(self.statuses):
            raise ValueError("name each status once")
        if len({(w.status, w.stage) for w in self.waits}) != len(self.waits):
            raise ValueError("give each status one cell per stage")
        if len({(a.stage, a.department_id) for a in self.access}) != len(self.access):
            raise ValueError("give each department one access per stage")
        return self


class WorkflowOut(BaseModel):
    version: int
    statuses: list[WaitingStatusOut]
    waits: list[WaitRuleOut]
    access: list[StageAccessOut]
    scale: Annotated[list[str], Field(min_length=5, max_length=5)]
