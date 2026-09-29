from typing import Annotated, Any, Self
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool, model_validator

from titlecrm.core.schemas import Instant, Text

EMAIL = r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$"


class PasswordSignInCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    password: Annotated[Text, Field(max_length=1024)]
    company: Annotated[Text, Field(max_length=100)] | None = None


class NextStepOut(BaseModel):
    next: str


class MeOut(BaseModel):
    account_id: UUID
    tenant_id: UUID
    capabilities: list[str]
    withheld: list[str]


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


class InviteCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320, pattern=EMAIL)]
    name: Annotated[Text, Field(min_length=1, max_length=200)]


class SessionsRevokedOut(BaseModel):
    revoked: int


class InvitedOut(BaseModel):
    account_id: UUID
    email: str
    expires_at: Instant


class LinkCreate(BaseModel):
    token: Annotated[Text, Field(min_length=20, max_length=64)]


class LinkOut(BaseModel):
    purpose: str
    renewable: bool = False
    methods: list[str] = []
    factor_needed: bool = False


class LinkPasswordCreate(LinkCreate):
    password: Annotated[Text, Field(max_length=1024)]


class RecoveryCompleteCreate(LinkPasswordCreate):
    current_password: Annotated[Text, Field(max_length=1024)]


class LinkRequestCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    company: Annotated[Text, Field(max_length=100)] | None = None


class PasswordResetCreate(LinkPasswordCreate):
    code: Annotated[Text, Field(pattern=r"^[0-9]{6}$")] | None = None
    recovery_code: Annotated[Text, Field(max_length=32)] | None = None
    credential: dict[str, Any] | None = None

    @model_validator(mode="after")
    def one_factor(self) -> Self:
        if sum(given is not None for given in (self.code, self.recovery_code, self.credential)) > 1:
            raise ValueError("give one second factor, not several")
        return self


class PasswordChangeCreate(BaseModel):
    current_password: Annotated[Text, Field(max_length=1024)]
    password: Annotated[Text, Field(max_length=1024)]


class EmailChangeCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320, pattern=EMAIL)]


class PasskeyOut(BaseModel):
    id: UUID
    name: str
    created_at: Instant
    last_used_at: Instant | None


class SecondFactorsOut(BaseModel):
    authenticator: bool
    passkeys: list[PasskeyOut]
    recovery_codes_left: int


class PasskeyUpdate(BaseModel):
    name: Annotated[Text, Field(min_length=1, max_length=100)]


class RecoveryCodesOut(BaseModel):
    recovery_codes: list[str]


class SecondFactorResetCreate(BaseModel):
    identity_check: Annotated[
        Text,
        Field(
            min_length=10,
            max_length=500,
            description="How you confirmed who they are (for example, a video call with someone"
            " you know); never ID or account numbers.",
        ),
    ]


class SecondFactorResetOut(BaseModel):
    id: UUID
    account_id: UUID
    requested_by: UUID
    identity_check: str
    needs_approval: bool
    approved_by: UUID | None
    approved_at: Instant | None
    expires_at: Instant
    created_at: Instant
    reset_code: str | None = None


class SecondFactorResetCompleteCreate(LinkPasswordCreate):
    reset_code: Annotated[Text, Field(pattern=r"^[0-9]{4}[- ]?[0-9]{4}$")]


class SignInPolicyOut(BaseModel):
    second_factor_required: bool


class SignInPolicyUpdate(BaseModel):
    second_factor_required: StrictBool
