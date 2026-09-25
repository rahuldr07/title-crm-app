from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import ForeignKey, ForeignKeyConstraint, Index, LargeBinary, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, Record, company_table_args, one_of


class AccountStatus(StrEnum):
    ACTIVE = "active"
    DISABLED = "disabled"


class Account(CompanyRecord):
    __tablename__ = "accounts"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "email"), one_of("status", AccountStatus)
    )

    email: Mapped[str]
    name: Mapped[str]
    status: Mapped[AccountStatus] = mapped_column(
        Choice(AccountStatus), default=AccountStatus.ACTIVE
    )
    password_hash: Mapped[str | None]


class AccountSession(CompanyRecord):
    __tablename__ = "account_sessions"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "account_id"], ["accounts.tenant_id", "accounts.id"]),
        Index("ix_account_sessions_token_hash", "token_hash"),
        audited=False,
    )

    account_id: Mapped[UUID]
    token_hash: Mapped[bytes] = mapped_column(LargeBinary())
    method: Mapped[str]
    last_seen_at: Mapped[datetime]
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    step_up_at: Mapped[datetime | None]
    user_agent: Mapped[str | None]


class LoginChallenge(CompanyRecord):
    __tablename__ = "login_challenges"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "account_id"], ["accounts.tenant_id", "accounts.id"]),
        Index("ix_login_challenges_token_hash", "token_hash"),
        audited=False,
    )

    account_id: Mapped[UUID]
    token_hash: Mapped[bytes] = mapped_column(LargeBinary())
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]


class SecurityEvent(Record):
    __tablename__ = "security_events"
    __table_args__ = company_table_args(access="read", audited=False)

    tenant_id: Mapped[UUID | None] = mapped_column(ForeignKey("tenants.id"), sort_order=-1)
    account_id: Mapped[UUID | None]
    kind: Mapped[str]
    detail: Mapped[dict[str, Any]]
