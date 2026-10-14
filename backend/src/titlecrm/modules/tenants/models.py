from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKey, Index, LargeBinary, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, Record, one_of, table_args


class TenantStatus(StrEnum):
    ACTIVE = "active"
    SUSPENDED = "suspended"


class Tenant(Record):
    __tablename__ = "tenants"
    __table_args__ = table_args(
        one_of("status", TenantStatus),
        CheckConstraint("seats >= 1", name="seats"),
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
