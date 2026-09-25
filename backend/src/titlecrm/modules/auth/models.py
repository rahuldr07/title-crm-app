from datetime import datetime
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    LargeBinary,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, Record, company_table_args, one_of
from titlecrm.modules.auth.rules import LinkPurpose


class AccountStatus(StrEnum):
    ACTIVE = "active"
    DISABLED = "disabled"
    INVITED = "invited"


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
    invited_at: Mapped[datetime | None]
    password_checked_at: Mapped[datetime | None]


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
    passkey_challenge: Mapped[bytes | None] = mapped_column(LargeBinary())
    reauth_failures: Mapped[int] = mapped_column(default=0, server_default="0")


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
    failures: Mapped[int] = mapped_column(default=0, server_default="0")
    passkey_challenge: Mapped[bytes | None] = mapped_column(LargeBinary())


def owned_by_account() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", "account_id"], ["accounts.tenant_id", "accounts.id"])


class SignInGuard(CompanyRecord):
    __tablename__ = "sign_in_guards"
    __table_args__ = company_table_args(
        owned_by_account(), UniqueConstraint("tenant_id", "account_id"), audited=False
    )

    account_id: Mapped[UUID]
    failures: Mapped[int] = mapped_column(default=0, server_default="0")
    wait_until: Mapped[datetime | None]


class KnownDevice(CompanyRecord):
    __tablename__ = "known_devices"
    __table_args__ = company_table_args(
        owned_by_account(),
        UniqueConstraint("tenant_id", "account_id", "token_hash"),
        audited=False,
    )

    account_id: Mapped[UUID]
    token_hash: Mapped[bytes] = mapped_column(LargeBinary())
    failures: Mapped[int] = mapped_column(default=0, server_default="0")
    last_used_at: Mapped[datetime]


class TotpCredential(CompanyRecord):
    __tablename__ = "totp_credentials"
    __table_args__ = company_table_args(
        owned_by_account(), UniqueConstraint("tenant_id", "account_id"), audited=False
    )

    account_id: Mapped[UUID]
    seed: Mapped[bytes] = mapped_column(LargeBinary())
    last_step: Mapped[int | None]
    confirmed_at: Mapped[datetime | None]


class RecoveryCode(CompanyRecord):
    __tablename__ = "recovery_codes"
    __table_args__ = company_table_args(
        owned_by_account(), Index("ix_recovery_codes_account_id", "account_id"), audited=False
    )

    account_id: Mapped[UUID]
    code_hash: Mapped[str]
    used_at: Mapped[datetime | None]


class Passkey(CompanyRecord):
    __tablename__ = "passkeys"
    __table_args__ = company_table_args(
        owned_by_account(), UniqueConstraint("tenant_id", "credential_id"), audited=False
    )

    account_id: Mapped[UUID]
    credential_id: Mapped[bytes] = mapped_column(LargeBinary())
    public_key: Mapped[bytes] = mapped_column(LargeBinary())
    sign_count: Mapped[int]
    name: Mapped[str]
    last_used_at: Mapped[datetime | None]


class SecurityEvent(Record):
    __tablename__ = "security_events"
    __table_args__ = company_table_args(access="read", audited=False)

    tenant_id: Mapped[UUID | None] = mapped_column(ForeignKey("tenants.id"), sort_order=-1)
    account_id: Mapped[UUID | None]
    kind: Mapped[str]
    detail: Mapped[dict[str, Any]]


class AccountLink(CompanyRecord):
    __tablename__ = "account_links"
    __table_args__ = company_table_args(
        owned_by_account(),
        one_of("purpose", LinkPurpose),
        CheckConstraint("(purpose = 'email_change') = (new_email IS NOT NULL)", name="new_email"),
        Index("ix_account_links_token_hash", "token_hash"),
        Index("ix_account_links_account_id", "account_id"),
        audited=False,
    )

    account_id: Mapped[UUID]
    purpose: Mapped[LinkPurpose] = mapped_column(Choice(LinkPurpose))
    token_hash: Mapped[bytes] = mapped_column(LargeBinary())
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]
    revoked_at: Mapped[datetime | None]
    failures: Mapped[int] = mapped_column(default=0, server_default="0")
    passkey_challenge: Mapped[bytes | None] = mapped_column(LargeBinary())
    new_email: Mapped[str | None]


class EmailKind(StrEnum):
    INVITE = "invite"
    RESET = "password_reset"
    CHANGED = "password_changed"
    EMAIL_CHANGE = "email_change"
    EMAIL_CHANGED = "email_changed"
    RECOVERY = "recovery"
    SECOND_FACTORS_REMOVED = "second_factors_removed"


class AuthEmail(CompanyRecord):
    __tablename__ = "auth_emails"
    __table_args__ = company_table_args(
        owned_by_account(), one_of("kind", EmailKind), audited=False
    )

    account_id: Mapped[UUID]
    kind: Mapped[EmailKind] = mapped_column(Choice(EmailKind))
    to_address: Mapped[str]
    subject: Mapped[str]
    body: Mapped[str]
    sealed_token: Mapped[bytes | None] = mapped_column(LargeBinary())
    sent_at: Mapped[datetime | None]
    provider_id: Mapped[str | None]
