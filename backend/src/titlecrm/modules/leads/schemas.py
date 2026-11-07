from datetime import date
from enum import StrEnum
from typing import Annotated, Any
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    model_validator,
)
from pydantic.json_schema import SkipJsonSchema

from titlecrm.core.schemas import ClientZone, IsoDay, Money, NotBool, Page, Text
from titlecrm.modules.leads.rules import Staleness

Name = Annotated[Text, Field(min_length=1, max_length=120)]
Short = Annotated[Text, Field(min_length=1, max_length=120)]
Note = Annotated[Text, Field(min_length=1, max_length=2000)]
Reason = Annotated[Text, Field(min_length=1, max_length=500)]
ClientCode = Annotated[Text, Field(pattern=r"^[A-Z0-9]{2,8}$")]
Csv = Annotated[Text, Field(min_length=1, max_length=250_000)]
EMAIL_CHAR = r"[^@\x00-\x20\x7f-\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff]"
EMAIL_PATTERN = rf"^{EMAIL_CHAR}+@{EMAIL_CHAR}+\.{EMAIL_CHAR}+$"
Email = Annotated[
    Text,
    Field(
        max_length=254,
        pattern=EMAIL_PATTERN,
    ),
]


class OpenStatus(StrEnum):
    NEW = "new"
    CONTACTED = "contacted"
    INTERESTED = "interested"
    NOT_NOW = "not_now"


class Status(StrEnum):
    NEW = "new"
    CONTACTED = "contacted"
    INTERESTED = "interested"
    NOT_NOW = "not_now"
    WON = "won"
    LOST = "lost"


class ActivityKind(StrEnum):
    CALL = "call"
    EMAIL = "email"
    MEETING = "meeting"
    NOTE = "note"


def _never_null(data: Any, *names: str) -> Any:
    if isinstance(data, dict):
        for name in names:
            if name in data and data[name] is None:
                raise ValueError(f"{name} cannot be cleared")
    return data


class ContactIn(BaseModel):
    full_name: Short | None = None
    email: Email | None = None
    phone: Annotated[Text, Field(min_length=1, max_length=40)] | None = None
    role: Short | None = None
    is_main: StrictBool = False

    @model_validator(mode="after")
    def reachable(self) -> ContactIn:
        if not (self.full_name or self.email):
            raise ValueError("a contact needs a name or an email")
        return self


class ContactUpdate(BaseModel):
    full_name: Short | None = None
    email: Email | None = None
    phone: Annotated[Text, Field(min_length=1, max_length=40)] | None = None
    role: Short | None = None
    is_main: StrictBool | SkipJsonSchema[None] = None

    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return _never_null(data, "is_main")


class ContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    full_name: str | None
    email: str | None
    phone: str | None
    role: str | None
    is_main: bool


class LeadCreate(BaseModel):
    company_name: Name
    location_note: Short | None = None
    status: OpenStatus = OpenStatus.NEW
    owner_id: UUID | None = None
    expected_value: Money | None = None
    next_follow_up_on: IsoDay | None = None
    flagged: StrictBool = False
    notes: Annotated[Text, Field(max_length=2000)] | None = None
    first_note: Note
    contacts: Annotated[list[ContactIn], Field(min_length=1, max_length=20)]

    @model_validator(mode="after")
    def one_main(self) -> LeadCreate:
        if sum(c.is_main for c in self.contacts) > 1:
            raise ValueError("only one contact can be the main contact")
        return self


class LeadUpdate(BaseModel):
    @model_validator(mode="before")
    @classmethod
    def required(cls, data: Any) -> Any:
        return _never_null(data, "company_name", "status", "flagged")

    company_name: Name | SkipJsonSchema[None] = None
    location_note: Short | None = None
    status: OpenStatus | SkipJsonSchema[None] = None
    owner_id: UUID | None = None
    expected_value: Money | None = None
    next_follow_up_on: IsoDay | None = None
    flagged: StrictBool | SkipJsonSchema[None] = None
    notes: Annotated[Text, Field(max_length=2000)] | None = None


class ActivityCreate(BaseModel):
    kind: ActivityKind = ActivityKind.NOTE
    summary: Note
    occurred_at: AwareDatetime | None = None


class ActivityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: str
    summary: str
    occurred_at: AwareDatetime
    created_by_id: UUID | None


class LeadWin(BaseModel):
    client_code: ClientCode
    client_name: Name | None = None
    timezone: ClientZone = ClientZone.NEW_YORK
    billing_email: Email | None = None


class LeadLose(BaseModel):
    reason: Reason


class LeadOut(BaseModel):
    id: UUID
    company_name: str
    location_note: str | None
    status: str
    owner_id: UUID | None
    expected_value: Money | None
    next_follow_up_on: date | None
    flagged: bool
    lost_reason: str | None
    won_at: AwareDatetime | None
    client_id: UUID | None
    last_activity_at: AwareDatetime
    days_idle: int
    staleness: Staleness
    needs_follow_up: bool
    main_contact: ContactOut | None
    created_at: AwareDatetime


class LeadDetail(LeadOut):
    notes: str | None
    contacts: list[ContactOut]
    activities: list[ActivityOut]


class LeadExportFilter(BaseModel):
    status: Status | None = None
    owner_id: UUID | None = None
    needs_follow_up: bool | None = None
    q: Annotated[Text, Field(min_length=2, max_length=100)] | None = None


class LeadFilter(LeadExportFilter, Page):
    pass


class DuplicateFilter(BaseModel):
    company_name: Name | None = None
    email: Annotated[Text, Field(min_length=3, max_length=254)] | None = None


class DuplicateClientOut(BaseModel):
    id: UUID
    code: str
    name: str
    active: bool


class DuplicatesOut(BaseModel):
    leads: list[LeadOut]
    clients: list[DuplicateClientOut]


class PipelineOut(BaseModel):
    status: Status
    count: int
    value: Money | None


class FollowUpCount(BaseModel):
    count: int


class LeadSettingsOut(BaseModel):
    stale_warn_days: int
    stale_bad_days: int


class LeadSettingsUpdate(BaseModel):
    stale_warn_days: Annotated[int, Field(ge=1, le=365), NotBool]
    stale_bad_days: Annotated[int, Field(ge=2, le=730), NotBool]

    @model_validator(mode="after")
    def ordered(self) -> LeadSettingsUpdate:
        if self.stale_bad_days <= self.stale_warn_days:
            raise ValueError("the red threshold must be later than the amber one")
        return self


class ImportRequest(BaseModel):
    csv: Csv
    dry_run: StrictBool = True


class ImportRowReport(BaseModel):
    row: int
    company_name: str | None
    errors: list[str]


class ImportReport(BaseModel):
    dry_run: bool
    rows: int
    valid: int
    created: int
    problems: list[ImportRowReport]
