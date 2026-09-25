from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, Field

from titlecrm.core.schemas import Instant, Text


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


class ChallengeOut(BaseModel):
    next: str
    methods: list[str]


class AuthenticatorCodeCreate(BaseModel):
    code: Annotated[Text, Field(pattern=r"^[0-9]{6}$")]


class RecoveryCodeCreate(BaseModel):
    code: Annotated[Text, Field(max_length=32)]


class PasskeyCreate(BaseModel):
    credential: dict[str, Any]
    name: Annotated[Text, Field(min_length=1, max_length=100)] = "Passkey"


class PasskeyAssertionCreate(BaseModel):
    credential: dict[str, Any]


class AuthenticatorSetupOut(BaseModel):
    secret: str
    uri: str
    qr_svg: str


class PasskeyOptionsOut(BaseModel):
    options: dict[str, Any]


class SignedInOut(BaseModel):
    recovery_codes: list[str]


class SessionOut(BaseModel):
    id: UUID
    method: str
    user_agent: str | None
    created_at: Instant
    last_seen_at: Instant
    current: bool
    locked: bool


class StepUpOut(BaseModel):
    until: Instant


class UnlockCreate(BaseModel):
    password: Annotated[Text, Field(max_length=1024)]
