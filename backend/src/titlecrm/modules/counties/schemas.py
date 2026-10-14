from datetime import datetime
from typing import Annotated
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from titlecrm.core.schemas import Text
from titlecrm.modules.counties.rules import LinkHealth, clean_name, valid_address

State = Annotated[Text, Field(pattern=r"^[A-Z]{2}$")]
Kind = Annotated[Text, Field(pattern=r"^[a-z][a-z0-9_]{0,29}$")]


def _address(value: str) -> str:
    stripped = value.strip()
    if not valid_address(stripped):
        raise ValueError("an address is a web link, such as https://records.example.gov/search")
    return stripped


def _name(value: str) -> str:
    cleaned = clean_name(value)
    if not cleaned:
        raise ValueError("a name cannot be blank")
    return cleaned


Address = Annotated[Text, Field(min_length=1, max_length=2000), AfterValidator(_address)]
CountyName = Annotated[Text, Field(min_length=1, max_length=100), AfterValidator(_name)]


class LinkOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    county_id: UUID
    kind: str
    url: str | None
    last_status: LinkHealth
    status_since_at: datetime | None
    last_checked_at: datetime | None
    last_ms: int | None
    last_error: str | None


class CountyOut(BaseModel):
    id: UUID
    state: str
    name: str
    fips: str | None
    index_start_year: int | None
    notes: str | None
    links: list[LinkOut]


class CountyCreate(BaseModel):
    state: State
    name: CountyName
    fips: Annotated[Text, Field(pattern=r"^[0-9]{5}$")] | None = None
    index_start_year: Annotated[int, Field(ge=1600, le=2100)] | None = None
    notes: Annotated[Text, Field(max_length=2000)] | None = None


class CountyChange(BaseModel):
    name: CountyName | None = None
    fips: Annotated[Text, Field(pattern=r"^[0-9]{5}$")] | None = None
    index_start_year: Annotated[int, Field(ge=1600, le=2100)] | None = None
    notes: Annotated[Text, Field(max_length=2000)] | None = None


class LinkCreate(BaseModel):
    kind: Kind
    url: Address | None = None


class LinkChange(BaseModel):
    url: Address | None = None


class StatusCount(BaseModel):
    status: LinkHealth
    count: int


class FailingLink(BaseModel):
    id: UUID
    county_id: UUID
    state: str
    county: str
    kind: str
    url: str | None
    last_status: LinkHealth
    status_since_at: datetime | None
    last_checked_at: datetime | None
    last_ms: int | None
    last_error: str | None


class LinkChecksOut(BaseModel):
    counts: list[StatusCount]
    last_checked_at: datetime | None
    failing: list[FailingLink]
