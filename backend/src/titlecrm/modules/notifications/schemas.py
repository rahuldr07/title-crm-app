from datetime import datetime
from typing import Annotated, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StrictBool, model_validator

from titlecrm.core.schemas import Instant
from titlecrm.modules.notifications.rules import Kind


class NotificationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    kind: Kind
    title: str
    body: str
    link: str | None
    read_at: datetime | None
    created_at: datetime


class NotificationPage(BaseModel):
    items: list[NotificationOut]
    unread_count: int
    next_before_at: Instant | None
    next_before_id: UUID | None


class NotificationFilter(BaseModel):
    unread_only: bool = False
    before_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_at is None) != (self.before_id is None):
            raise ValueError("send before_at and before_id together, or neither")
        return self


class UnreadCount(BaseModel):
    count: int


class MarkedRead(BaseModel):
    updated: int


class PreferenceOut(BaseModel):
    kind: Kind
    label: str
    in_app: bool
    email: bool


class PreferenceChange(BaseModel):
    kind: Kind
    in_app: StrictBool
    email: StrictBool


class PreferencesChange(BaseModel):
    items: Annotated[list[PreferenceChange], Field(min_length=1, max_length=20)]
