from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, Field, StrictBool

from titlecrm.core.schemas import Text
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


class PermissionImpactPreview(BaseModel):
    gained: list[HeldOut]
    lost: list[HeldOut]


class PermissionChangeOut(BaseModel):
    event_id: UUID
    gained: list[HeldOut]
    lost: list[HeldOut]


class GrantSourceOut(BaseModel):
    capability: str
    via: SubjectKind
    subject_id: UUID
    effect: GrantEffect


class HolderOut(BaseModel):
    account_id: UUID
    holds: bool
    sources: list[GrantSourceOut]


class AccountPermissionsOut(BaseModel):
    account_id: UUID
    roles: list[UUID]
    departments: list[UUID]
    capabilities: list[str]
    sources: list[GrantSourceOut]
