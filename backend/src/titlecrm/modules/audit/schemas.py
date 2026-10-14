from typing import Annotated, Any, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

from titlecrm.core.schemas import Instant, Text


class AuditFilter(BaseModel):
    table: Annotated[Text, Field(max_length=63)] | None = None
    row_id: UUID | None = None
    actor_id: UUID | None = None
    before_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_at is None) != (self.before_id is None):
            raise ValueError("send before_at and before_id together, or neither")
        return self


class AuditEntryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    at: Instant
    tenant_id: UUID
    table_name: str
    row_id: UUID
    operation: str
    old_values: dict[str, Any] | None
    new_values: dict[str, Any] | None
    redacted_changes: list[str] | None
    actor_id: UUID | None
    request_id: str | None
    command: str | None
    reason: str | None
    impersonator_id: UUID | None
