from datetime import date, datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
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
    text,
    true,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.catalogue import PermissionScope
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


class PermissionEntry(Base):
    __tablename__ = "permission_catalogue"
    __table_args__ = table_args(access="read", audited=False)

    key: Mapped[str] = mapped_column(primary_key=True)
    area: Mapped[str]
    level: Mapped[str]
    sensitive: Mapped[bool]
    needs_passkey: Mapped[bool]
    added_in: Mapped[date]


class PermissionScopeEntry(Base):
    __tablename__ = "permission_scopes"
    __table_args__ = table_args(one_of("scope", PermissionScope), access="read", audited=False)

    permission: Mapped[str] = mapped_column(
        ForeignKey("permission_catalogue.key"), primary_key=True
    )
    scope: Mapped[PermissionScope] = mapped_column(Choice(PermissionScope), primary_key=True)


class RoleTemplate(Base):
    __tablename__ = "role_templates"
    __table_args__ = table_args(access="read", audited=False)

    key: Mapped[str] = mapped_column(primary_key=True)
    version: Mapped[int]
    name: Mapped[str]
    description: Mapped[str]
    grants: Mapped[dict[str, Any]]


class Role(CompanyRecord):
    __tablename__ = "roles"
    __table_args__ = company_table_args(
        one_of("key", BuiltinRole),
        UniqueConstraint("tenant_id", "key"),
        UniqueConstraint("tenant_id", "name"),
        Index("uq_roles_owner", "tenant_id", unique=True, postgresql_where=text("is_owner")),
    )

    key: Mapped[BuiltinRole | None] = mapped_column(Choice(BuiltinRole))
    name: Mapped[str]
    description: Mapped[str | None]
    is_owner: Mapped[bool] = mapped_column(server_default=false())
    template_key: Mapped[str | None]
    template_version: Mapped[int | None]
    reviewed_at: Mapped[datetime | None]


class RoleMember(CompanyRecord):
    __tablename__ = "role_members"
    __table_args__ = company_table_args(
        to_role(),
        to_account(),
        to_account("given_by"),
        UniqueConstraint("tenant_id", "role_id", "account_id"),
        Index("ix_role_members_account_id", "account_id"),
        Index(
            "uq_role_members_primary",
            "tenant_id",
            "account_id",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
        Index(
            "uq_role_members_second",
            "tenant_id",
            "account_id",
            unique=True,
            postgresql_where=text("NOT is_primary"),
        ),
        Index("ix_role_members_ends_at", "ends_at", postgresql_where=text("ends_at IS NOT NULL")),
        CheckConstraint("NOT (is_primary AND ends_at IS NOT NULL)", name="primary_undated"),
    )

    role_id: Mapped[UUID]
    account_id: Mapped[UUID]
    is_primary: Mapped[bool] = mapped_column(server_default=true())
    ends_at: Mapped[datetime | None]
    given_by: Mapped[UUID | None]


class RoleGrant(CompanyRecord):
    __tablename__ = "role_grants"
    __table_args__ = company_table_args(
        to_role(),
        ForeignKeyConstraint(
            ["permission", "scope"], ["permission_scopes.permission", "permission_scopes.scope"]
        ),
        UniqueConstraint("tenant_id", "role_id", "permission"),
    )

    role_id: Mapped[UUID]
    permission: Mapped[str]
    scope: Mapped[PermissionScope] = mapped_column(Choice(PermissionScope))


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
GRANT_SOURCES = table(
    "grant_sources",
    column("account_id", Uuid()),
    column("role_id", Uuid()),
    column("is_primary", Boolean()),
    column("ends_at", DateTime(timezone=True)),
    column("is_owner", Boolean()),
    column("permission", Text()),
    column("scope", Text()),
)
EFFECTIVE_GRANTS = table(
    "effective_grants",
    column("account_id", Uuid()),
    column("permission", Text()),
    column("scope", Text()),
)
