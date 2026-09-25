from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field

from titlecrm.core.schemas import Text


class PasswordSignInCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    password: Annotated[Text, Field(max_length=1024)]
    company: Annotated[Text, Field(max_length=100)] | None = None


class NextStepOut(BaseModel):
    next: str


class MeOut(BaseModel):
    account_id: UUID
    tenant_id: UUID


class CsrfOut(BaseModel):
    token: str
