from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field


class PromiseRuleCreate(BaseModel):
    client_id: UUID | None = None
    product_id: UUID | None = None
    promise_hours: Annotated[int, Field(ge=1, le=720)]


class PromiseRuleUpdate(BaseModel):
    promise_hours: Annotated[int, Field(ge=1, le=720)]


class PromiseRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    client_id: UUID | None
    product_id: UUID | None
    promise_hours: int


class PromiseRuleFilter(BaseModel):
    client_id: UUID | None = None
    product_id: UUID | None = None


class PromiseLookup(BaseModel):
    client_id: UUID
    product_id: UUID
