from enum import StrEnum
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, Field, model_validator

from titlecrm.core.schemas import Instant, MonthKey, NotBool, Text
from titlecrm.modules.tenants.rules import ExportStatus

EMAIL = r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$"
SLUG = r"^[a-z0-9][a-z0-9-]{1,40}$"
PLAN = r"^[a-z][a-z0-9_-]{1,31}$"

Plan = Annotated[Text, Field(pattern=PLAN)]
Seats = Annotated[int, Field(ge=1, le=100000), NotBool]
Email = Annotated[Text, Field(max_length=320, pattern=EMAIL)]


class TenantState(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class TenantOut(BaseModel):
    id: UUID
    slug: str
    name: str
    status: TenantState
    plan: str
    seats: int
    seats_used: int
    created_at: Instant
    last_activity_at: Instant | None
    retention_days: int
    suspended_at: Instant | None
    retention_ends_at: Instant | None
    deletion_state: DeletionState
    deletion_due_at: Instant | None
    deletion_marked_at: Instant | None
    deletion_confirmed_at: Instant | None


class TenantCreate(BaseModel):
    slug: Annotated[Text, Field(pattern=SLUG)]
    name: Annotated[Text, Field(min_length=1, max_length=200)]
    admin_email: Email
    admin_name: Annotated[Text, Field(min_length=1, max_length=200)]
    plan: Plan = "standard"
    seats: Seats = 50


class TenantChange(BaseModel):
    plan: Plan | None = None
    seats: Seats | None = None

    @model_validator(mode="after")
    def names_a_change(self) -> TenantChange:
        if self.plan is None and self.seats is None:
            raise ValueError("name a plan or a seat limit to change")
        return self


class ReasonCreate(BaseModel):
    reason: Annotated[Text, Field(min_length=1, max_length=500)]


class StatusChangedOut(BaseModel):
    tenant: TenantOut
    sessions_revoked: int


class UsageFilter(BaseModel):
    month: MonthKey | None = None


class UsageOut(BaseModel):
    tenant_id: UUID
    month: str
    orders_placed: int
    active_accounts: int
    storage_bytes: int
    storage_measured: bool


class JobCounts(BaseModel):
    queued: int
    running: int
    failed: int
    succeeded: int
    other: int


class JobFailureOut(BaseModel):
    job_id: int
    task: str
    queue: str
    tenant_id: UUID | None
    attempts: int
    failed_at: Instant | None
    error: str | None


class JobsOut(BaseModel):
    counts: JobCounts
    failures: list[JobFailureOut]


class JobsFilter(BaseModel):
    limit: Annotated[int, Field(ge=1, le=100), NotBool] = 25


class PlatformEventOut(BaseModel):
    id: UUID
    kind: str
    actor_id: UUID | None
    tenant_id: UUID | None
    detail: dict[str, Any]
    at: Instant


class EventsFilter(BaseModel):
    limit: Annotated[int, Field(ge=1, le=200), NotBool] = 50


class PlatformMeOut(BaseModel):
    account_id: UUID
    email: str
    name: str
    session_id: UUID
    expires_at: Instant
    idle_minutes: int


class CsrfOut(BaseModel):
    token: str


class SignedOutOut(BaseModel):
    next: str


class EnrolOptionsCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    token: Annotated[Text, Field(min_length=1, max_length=200)]


class EnrolCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    token: Annotated[Text, Field(min_length=1, max_length=200)]
    credential: dict[str, Any]
    name: Annotated[Text, Field(min_length=1, max_length=100)] = "Passkey"


class SignInOptionsCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]


class SignInCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    credential: dict[str, Any]


class PasskeyOptionsOut(BaseModel):
    options: dict[str, Any]


class DeletionState(StrEnum):
    NONE = "none"
    DUE = "due"
    MARKED = "marked"
    CONFIRMED = "confirmed"


class RetentionChange(BaseModel):
    days: Annotated[int, Field(ge=30, le=3650), NotBool]


class DeletionConfirm(BaseModel):
    reason: Annotated[Text, Field(min_length=1, max_length=500)]
    export_id: UUID
    slug: Annotated[Text, Field(min_length=1, max_length=100)]


class ExportOut(BaseModel):
    id: UUID
    status: ExportStatus
    note: str | None
    error: str | None
    filename: str | None
    size_bytes: int | None
    sha256: str | None
    tables: int | None
    rows: int | None
    requested_at: Instant
    completed_at: Instant | None
    downloaded_at: Instant | None
    expires_at: Instant


class DeletionOut(BaseModel):
    tenant: TenantOut
    export_id: UUID | None
    export_sha256: str | None
    export_bytes: int | None
