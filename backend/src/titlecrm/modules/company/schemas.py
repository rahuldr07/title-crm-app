from datetime import date
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, WithJsonSchema

from titlecrm.core.schemas import Text
from titlecrm.modules.company.models import Calendar, DateFormat


class StaffZone(StrEnum):
    KOLKATA = "Asia/Kolkata"
    UTC = "UTC"


class ClientZone(StrEnum):
    NEW_YORK = "America/New_York"
    CHICAGO = "America/Chicago"
    DENVER = "America/Denver"
    PHOENIX = "America/Phoenix"
    LOS_ANGELES = "America/Los_Angeles"
    ANCHORAGE = "America/Anchorage"
    HONOLULU = "Pacific/Honolulu"


def _iso_day(value: object) -> object:
    if not isinstance(value, str):
        raise ValueError("a date is a string like 2026-10-02")
    return value


IsoDay = Annotated[
    date,
    BeforeValidator(_iso_day),
    WithJsonSchema({"type": "string", "format": "date", "examples": ["2026-10-02"]}),
]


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
