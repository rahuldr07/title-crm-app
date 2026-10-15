from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, ForeignKeyConstraint, Index, LargeBinary, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, Record, company_table_args, one_of, table_args
from titlecrm.modules.tenants.rules import EXPORT_BYTES, ExportStatus


class TenantStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class Tenant(Record):
    __tablename__ = "tenants"
    __table_args__ = table_args(
        one_of("status", TenantStatus),
        CheckConstraint("seats >= 1", name="seats"),
        CheckConstraint("retention_days BETWEEN 30 AND 3650", name="retention_days"),
        CheckConstraint("(status = 'suspended') = (suspended_at IS NOT NULL)", name="suspended_at"),
        CheckConstraint(
            "(deletion_marked_at IS NULL) = (deletion_marked_by IS NULL)", name="deletion_marked"
        ),
        CheckConstraint(
            "(deletion_confirmed_at IS NULL) = (deletion_confirmed_by IS NULL)"
            " AND (deletion_confirmed_at IS NULL OR"
            " (deletion_marked_at IS NOT NULL AND deletion_export_id IS NOT NULL))",
            name="deletion_confirmed",
        ),
        CheckConstraint(
            "deletion_marked_at IS NULL OR status = 'suspended'", name="deletion_suspended"
        ),
        Index(
            "uq_tenants_is_platform",
            "is_platform",
            unique=True,
            postgresql_where=text("is_platform"),
        ),
        access="read",
    )

    slug: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    status: Mapped[TenantStatus] = mapped_column(Choice(TenantStatus), default=TenantStatus.ACTIVE)
    plan: Mapped[str] = mapped_column(server_default=text("'standard'"))
    seats: Mapped[int] = mapped_column(server_default=text("50"))
    is_platform: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    retention_days: Mapped[int] = mapped_column(server_default=text("90"))
    suspended_at: Mapped[datetime | None]
    deletion_due_at: Mapped[datetime | None]
    deletion_marked_at: Mapped[datetime | None]
    deletion_marked_by: Mapped[UUID | None]
    deletion_confirmed_at: Mapped[datetime | None]
    deletion_confirmed_by: Mapped[UUID | None]
    deletion_export_id: Mapped[UUID | None]


class PlatformStatus(StrEnum):
    INVITED = "invited"
    ACTIVE = "active"
    DISABLED = "disabled"


class PlatformAccount(Record):
    __tablename__ = "platform_accounts"
    __table_args__ = table_args(one_of("status", PlatformStatus), audited=False)

    email: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    status: Mapped[PlatformStatus] = mapped_column(
        Choice(PlatformStatus), default=PlatformStatus.INVITED
    )
    enrol_token_hash: Mapped[bytes | None] = mapped_column(LargeBinary())
    enrol_expires_at: Mapped[datetime | None]
    challenge: Mapped[bytes | None] = mapped_column(LargeBinary())
    challenge_expires_at: Mapped[datetime | None]


class PlatformPasskey(Record):
    __tablename__ = "platform_passkeys"
    __table_args__ = table_args(audited=False)

    account_id: Mapped[UUID] = mapped_column(ForeignKey("platform_accounts.id"))
    credential_id: Mapped[bytes] = mapped_column(LargeBinary(), unique=True)
    public_key: Mapped[bytes] = mapped_column(LargeBinary())
    sign_count: Mapped[int]
    name: Mapped[str]
    last_used_at: Mapped[datetime | None]


class PlatformSession(Record):
    __tablename__ = "platform_sessions"
    __table_args__ = table_args(
        Index("ix_platform_sessions_token_hash", "token_hash"), audited=False
    )

    account_id: Mapped[UUID] = mapped_column(ForeignKey("platform_accounts.id"))
    token_hash: Mapped[bytes] = mapped_column(LargeBinary())
    last_seen_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]


class PlatformEvent(Record):
    __tablename__ = "platform_events"
    __table_args__ = table_args(
        Index("ix_platform_events_created_at_id", "created_at", "id"),
        access="append",
        audited=False,
    )

    actor_id: Mapped[UUID | None]
    kind: Mapped[str]
    subject_tenant: Mapped[UUID | None]
    detail: Mapped[dict[str, Any]]
    request_id: Mapped[str | None]


class CompanyExport(CompanyRecord):
    __tablename__ = "company_exports"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "requested_by_id"], ["accounts.tenant_id", "accounts.id"]
        ),
        Index(
            "ix_company_exports_tenant_id_requested_by_id_created_at",
            "tenant_id",
            "requested_by_id",
            "created_at",
        ),
        Index(
            "ix_company_exports_platform_requester",
            "tenant_id",
            "requested_by_platform_id",
            "created_at",
        ),
        Index("ix_company_exports_tenant_id_expires_at", "tenant_id", "expires_at"),
        one_of("status", ExportStatus),
        CheckConstraint(
            "(requested_by_id IS NULL) <> (requested_by_platform_id IS NULL)", name="requester"
        ),
        CheckConstraint(f"size_bytes BETWEEN 0 AND {EXPORT_BYTES}", name="size"),
        CheckConstraint(
            "(status = 'done') = (content IS NOT NULL AND size_bytes IS NOT NULL"
            " AND filename IS NOT NULL AND sha256 IS NOT NULL AND completed_at IS NOT NULL)",
            name="done_has_file",
        ),
        audited=False,
    )

    status: Mapped[ExportStatus] = mapped_column(Choice(ExportStatus))
    requested_by_id: Mapped[UUID | None]
    requested_by_platform_id: Mapped[UUID | None]
    note: Mapped[str | None]
    error: Mapped[str | None]
    filename: Mapped[str | None]
    content: Mapped[bytes | None] = mapped_column(LargeBinary())
    size_bytes: Mapped[int | None]
    sha256: Mapped[str | None]
    table_count: Mapped[int | None]
    row_count: Mapped[int | None]
    completed_at: Mapped[datetime | None]
    downloaded_at: Mapped[datetime | None]
    expires_at: Mapped[datetime]
