from datetime import date
from enum import StrEnum
from typing import Annotated, Any, Self
from uuid import UUID

from pydantic import (
    AwareDatetime,
    BaseModel,
    Field,
    StrictBool,
    StringConstraints,
    model_validator,
)

from titlecrm.core.catalogue import Level, PermissionScope
from titlecrm.core.schemas import Instant, Text
from titlecrm.modules.permissions.models import GrantEffect


class SubjectKind(StrEnum):
    ROLE = "role"
    DEPARTMENT = "department"
    PERSON = "person"


class MemberOf(StrEnum):
    ROLE = "role"
    DEPARTMENT = "department"


class GrantEdit(BaseModel):
    kind: SubjectKind
    subject_id: UUID
    capability: Annotated[Text, Field(max_length=100)]
    effect: GrantEffect | None


class MembershipEdit(BaseModel):
    account_id: UUID
    kind: MemberOf
    subject_id: UUID
    member: StrictBool


class PermissionChangeCreate(BaseModel):
    grants: Annotated[list[GrantEdit], Field(max_length=200)] = []
    memberships: Annotated[list[MembershipEdit], Field(max_length=200)] = []
    reason: Annotated[Text, Field(min_length=1, max_length=500)]


class HeldOut(BaseModel):
    account_id: UUID
    capability: str


class AccessChangeOut(BaseModel):
    account_id: UUID
    permission: str
    scope: PermissionScope | None
    was: PermissionScope | None
    sensitive: bool


class PermissionImpactPreview(BaseModel):
    gained: list[HeldOut]
    lost: list[HeldOut]
    gains: list[AccessChangeOut] = []
    losses: list[AccessChangeOut] = []
    narrowings: list[AccessChangeOut] = []


class PermissionChangeOut(BaseModel):
    event_id: UUID
    gained: list[HeldOut]
    lost: list[HeldOut]
    gains: list[AccessChangeOut] = []
    losses: list[AccessChangeOut] = []
    narrowings: list[AccessChangeOut] = []


class GrantSourceOut(BaseModel):
    capability: str
    via: SubjectKind
    subject_id: UUID
    effect: GrantEffect


class HolderOut(BaseModel):
    account_id: UUID
    holds: bool
    sources: list[GrantSourceOut]


class RoleSourceOut(BaseModel):
    role_id: UUID
    name: str
    scope: PermissionScope
    primary: bool
    ends_at: Instant | None


class EffectiveGrantOut(BaseModel):
    permission: str
    scope: PermissionScope
    sources: list[RoleSourceOut]


class MembershipOut(BaseModel):
    role_id: UUID
    name: str
    primary: bool
    ends_at: Instant | None


class AccountPermissionsOut(BaseModel):
    account_id: UUID
    roles: list[UUID]
    departments: list[UUID]
    capabilities: list[str]
    sources: list[GrantSourceOut]
    memberships: list[MembershipOut] = []
    grants: list[EffectiveGrantOut] = []


RoleName = Annotated[
    Text, StringConstraints(strip_whitespace=True), Field(min_length=1, max_length=80)
]
Reason = Annotated[Text, Field(min_length=1, max_length=500)]
GrantMap = Annotated[
    dict[Annotated[Text, Field(max_length=100)], PermissionScope], Field(max_length=200)
]


class RoleCreate(BaseModel):
    name: RoleName
    description: Annotated[Text, Field(max_length=300)] | None = None
    from_template: Annotated[Text, Field(max_length=40)] | None = None
    copy_of: UUID | None = None
    grants: GrantMap | None = None
    reason: Reason | None = None


class RoleUpdate(BaseModel):
    name: RoleName | None = None
    description: Annotated[Text, Field(max_length=300)] | None = None
    grants: GrantMap | None = None
    reason: Reason | None = None


class RoleRemove(BaseModel):
    move_to: UUID | None = None
    reason: Reason | None = None


class RolePreviewCreate(BaseModel):
    role_id: UUID | None = None
    grants: GrantMap


class AccessImpactPreview(BaseModel):
    holders: int
    gains: list[AccessChangeOut]
    losses: list[AccessChangeOut]
    narrowings: list[AccessChangeOut]


class AccessCreate(BaseModel):
    role_id: UUID
    second_role_id: UUID | None = None
    second_ends_at: AwareDatetime | None = None
    reason: Reason


class AccessOut(BaseModel):
    event_id: UUID
    memberships: list[MembershipOut]
    gains: list[AccessChangeOut]
    losses: list[AccessChangeOut]
    narrowings: list[AccessChangeOut]


class RoleHolderOut(BaseModel):
    account_id: UUID
    primary: bool
    ends_at: Instant | None


class RoleOut(BaseModel):
    id: UUID
    key: str | None
    name: str
    description: str | None
    built_in: bool
    members: int
    capabilities: list[str]
    is_owner: bool = False
    protected: bool = False
    grants: dict[str, PermissionScope] = {}
    template_key: str | None = None
    template_version: int | None = None
    reviewed_at: Instant | None = None
    holders: list[RoleHolderOut] = []
    new_permissions: list[str] = []


class TemplateOut(BaseModel):
    key: str
    version: int
    name: str
    description: str
    grants: dict[str, PermissionScope]


class CapabilityOut(BaseModel):
    key: str
    description: str
    default_roles: list[str]
    needs_passkey: bool


class ChangeFilter(BaseModel):
    before_at: AwareDatetime | None = None
    before_id: UUID | None = None
    role_id: UUID | None = None
    limit: Annotated[int, Field(ge=1, le=200)] = 50

    @model_validator(mode="after")
    def whole_cursor(self) -> Self:
        if (self.before_at is None) != (self.before_id is None):
            raise ValueError("send before_at and before_id together, or neither")
        return self


class ChangeEntryOut(BaseModel):
    id: UUID
    actor_id: UUID | None
    reason: str
    detail: dict[str, Any]
    at: Instant


class PermissionOut(BaseModel):
    key: str
    area: str
    label: str
    scopes: list[PermissionScope]
    level: Level
    sensitive: bool
    step_up: bool
    passkey: bool
    implies: str | None = None
    added_in: date


class AreaOut(BaseModel):
    key: str
    label: str
    sensitive: bool


class LegacyGrantOut(BaseModel):
    permission: str
    scope: PermissionScope


class LegacyOut(BaseModel):
    key: str
    grants: list[LegacyGrantOut]


class CatalogueOut(BaseModel):
    permissions: list[PermissionOut]
    areas: list[AreaOut]
    legacy: list[LegacyOut]
