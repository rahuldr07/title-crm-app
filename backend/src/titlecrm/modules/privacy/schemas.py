from typing import Annotated, Any
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field

from titlecrm.core.schemas import Page, Text
from titlecrm.modules.privacy.rules import (
    CorrectionField,
    Decision,
    Kind,
    RequestKind,
    RequestStatus,
)

Note = Annotated[Text, Field(min_length=1, max_length=1000)]
Value = Annotated[Text, Field(max_length=500)]
KeepDays = Annotated[int, Field(ge=1, le=3650, strict=True)]


class RetentionOut(BaseModel):
    kind: Kind
    keep_days: int
    minimum_days: int
    default_days: int
    customised: bool
    enforced: bool


class RetentionUpdate(BaseModel):
    kind: Kind
    keep_days: KeepDays


class RunOut(BaseModel):
    id: UUID
    started_at: AwareDatetime
    finished_at: AwareDatetime
    counts: dict[str, int]
    batches: int
    truncated: bool


class RequestCreate(BaseModel):
    kind: RequestKind
    subject_account_id: UUID | None = None
    subject_staff_member_id: UUID | None = None
    note: Note | None = None
    changes: Annotated[dict[CorrectionField, Value | None], Field(max_length=8)] | None = None


class RequestFilter(Page):
    status: RequestStatus | None = None


class RequestOut(BaseModel):
    id: UUID
    kind: RequestKind
    status: RequestStatus
    subject_account_id: UUID | None
    subject_staff_member_id: UUID | None
    subject_name: str | None
    requested_by_id: UUID
    filed_at: AwareDatetime
    note: str | None
    changes: dict[str, Any] | None
    decided_by_id: UUID | None
    decided_at: AwareDatetime | None
    decision_note: str | None
    result: dict[str, Any] | None


class ProcessCreate(BaseModel):
    decision: Decision = Decision.COMPLETE
    note: Note | None = None


class ExportOut(BaseModel):
    request_id: UUID
    generated_at: AwareDatetime
    sealed_values_included: bool
    truncated: list[str]
    sections: dict[str, Any]


class ProcessOut(BaseModel):
    request: RequestOut
    export: ExportOut | None
