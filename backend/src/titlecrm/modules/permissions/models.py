from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Text,
    UniqueConstraint,
    Uuid,
    column,
    false,
    func,
    table,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Base, Choice, CompanyRecord, company_table_args, one_of, table_args


class GrantEffect(StrEnum):
    ALLOW = "allow"
    DENY = "deny"


class BuiltinRole(StrEnum):
    ADMIN = "admin"
    LEAD = "lead"
    STAFF = "staff"


def to_account(local: str = "account_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_department() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "department_id"], ["departments.tenant_id", "departments.id"]
    )


def to_role() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "role_id"], ["roles.tenant_id", "roles.id"], ondelete="CASCADE"
    )


class Capability(Base):
    __tablename__ = "capabilities"
    __table_args__ = table_args(access="read", audited=False)

    key: Mapped[str] = mapped_column(primary_key=True)
    description: Mapped[str]
    default_roles: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default="{}")
    needs_passkey: Mapped[bool] = mapped_column(server_default=false())
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(server_default=func.now(), onupdate=func.now())


class Role(CompanyRecord):
    __tablename__ = "roles"
    __table_args__ = company_table_args(
        one_of("key", BuiltinRole),
        UniqueConstraint("tenant_id", "key"),
        UniqueConstraint("tenant_id", "name"),
    )

    key: Mapped[BuiltinRole | None] = mapped_column(Choice(BuiltinRole))
    name: Mapped[str]
    description: Mapped[str | None]


class RoleMember(CompanyRecord):
    __tablename__ = "role_members"
    __table_args__ = company_table_args(
        to_role(),
        to_account(),
        UniqueConstraint("tenant_id", "role_id", "account_id"),
        Index("ix_role_members_account_id", "account_id"),
    )

    role_id: Mapped[UUID]
    account_id: Mapped[UUID]


class DepartmentMember(CompanyRecord):
    __tablename__ = "department_members"
    __table_args__ = company_table_args(
        to_account(),
        to_department(),
        UniqueConstraint("tenant_id", "department_id", "account_id"),
        Index("ix_department_members_account_id", "account_id"),
    )

    department_id: Mapped[UUID]
    account_id: Mapped[UUID]


class Grant(CompanyRecord):
    __tablename__ = "grants"
    __table_args__ = company_table_args(
        to_role(),
        to_account(),
        to_department(),
        one_of("effect", GrantEffect),
        CheckConstraint("num_nonnulls(role_id, department_id, account_id) = 1", name="one_subject"),
        UniqueConstraint(
            "tenant_id",
            "capability",
            "role_id",
            "department_id",
            "account_id",
            name="uq_grants_subject",
            postgresql_nulls_not_distinct=True,
        ),
        Index("ix_grants_role_id", "role_id"),
        Index("ix_grants_department_id", "department_id"),
        Index("ix_grants_account_id", "account_id"),
    )

    capability: Mapped[str] = mapped_column(ForeignKey("capabilities.key"))
    effect: Mapped[GrantEffect] = mapped_column(Choice(GrantEffect))
    role_id: Mapped[UUID | None]
    department_id: Mapped[UUID | None]
    account_id: Mapped[UUID | None]


class PermissionEvent(CompanyRecord):
    __tablename__ = "permission_events"
    __table_args__ = company_table_args(to_account("actor_id"), access="append", audited=False)

    actor_id: Mapped[UUID | None]
    reason: Mapped[str]
    detail: Mapped[dict[str, Any]]


SOURCES = table(
    "capability_sources",
    column("account_id", Uuid()),
    column("capability", Text()),
    column("effect", Text()),
    column("via", Text()),
    column("subject_id", Uuid()),
)
EFFECTIVE = table(
    "effective_capabilities", column("account_id", Uuid()), column("capability", Text())
)
