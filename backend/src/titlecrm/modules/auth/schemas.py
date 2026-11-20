from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field, StrictBool, model_validator

from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.schemas import Instant, NotBool, Text

EMAIL = r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$"


class PasswordSignInCreate(BaseModel):
    email: Annotated[Text, Field(max_length=320)]
    password: Annotated[Text, Field(max_length=1024)]
    company: Annotated[Text, Field(max_length=100)] | None = None
    remember: StrictBool = False
    proof: Annotated[Text, Field(max_length=8192)] | None = None


class NextStepOut(BaseModel):
    next: str


class ImpersonationBannerOut(BaseModel):
    by_name: str
    reason: str
    ends_at: Instant


class MeRoleOut(BaseModel):
    id: UUID
    name: str
    primary: bool
    ends_at: Instant | None


class MeOut(BaseModel):
    account_id: UUID
    tenant_id: UUID
    email: str
    name: str
    company: str
    company_name: str
    session_id: UUID
    remember: bool
    expires_at: Instant
    idle_minutes: int
    capabilities: list[str]
    grants: dict[str, PermissionScope]
    withheld: list[str]
    impersonation: ImpersonationBannerOut | None
    roles: list[MeRoleOut] = []
    access_version: str | None = None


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
    next: Literal["signed_in", "enrol_second_factor"] = "signed_in"


class SessionOut(BaseModel):
    id: UUID
    method: str
    user_agent: str | None
    device: str
    ip_address: str | None
    remember: bool
    created_at: Instant
    last_seen_at: Instant
    expires_at: Instant
    current: bool
    locked: bool


class SecurityEventOut(BaseModel):
    id: UUID
    kind: str
    account_id: UUID | None
    account_email: str | None
    account_name: str | None
    detail: dict[str, Any]
    ip_address: str | None
    device: str | None
    session_id: UUID | None
    request_id: str | None
    at: Instant


class SecurityEventPage(BaseModel):
    events: list[SecurityEventOut]
    next_before_at: Instant | None
    next_before_id: UUID | None


class HistoryFilter(BaseModel):
    before_at: AwareDatetime | None = None
    before_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_at is None) != (self.before_id is None):
            raise ValueError("send before_at and before_id together, or neither")
        return self


class SecurityEventFilter(HistoryFilter):
    account_id: UUID | None = None
    kind: Annotated[Text, Field(max_length=64)] | None = None
    since: AwareDatetime | None = None
    until: AwareDatetime | None = None


class EmailCodeCreate(BaseModel):
    code: Annotated[Text, Field(max_length=20)]


class RevokedCountOut(BaseModel):
    revoked: int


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
    proof: Annotated[Text, Field(max_length=8192)] | None = None


class ProofChallengeOut(BaseModel):
    required: bool
    challenge: dict[str, Any] | None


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
    email_code_new_devices: bool = True


class SignInPolicyUpdate(BaseModel):
    second_factor_required: StrictBool
    email_code_new_devices: StrictBool | None = None


class SupportAccessCreate(BaseModel):
    hours: Annotated[int, Field(ge=1, le=168), NotBool] = 24
    note: Annotated[Text, Field(max_length=500)] | None = None


class SupportAccessOut(BaseModel):
    id: UUID
    granted_by: UUID
    note: str | None
    expires_at: Instant
    revoked_at: Instant | None
    created_at: Instant


class ImpersonationCreate(BaseModel):
    tenant_id: UUID
    account_id: UUID
    reason: Annotated[Text, Field(min_length=10, max_length=500)]
    minutes: Annotated[int, Field(ge=1, le=60), NotBool] = 30


class ImpersonationOut(BaseModel):
    tenant_id: UUID
    account_id: UUID
    expires_at: Instant
