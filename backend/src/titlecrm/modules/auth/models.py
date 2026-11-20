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
    text,
)
from sqlalchemy.dialects.postgresql import INET
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import (
    Choice,
    CompanyRecord,
    Record,
    company_table_args,
    one_of,
    table_args,
)
from titlecrm.modules.auth.rules import ChallengeKind, LinkPurpose, RevokedBecause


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
        CheckConstraint("impersonation IS NULL OR method = 'impersonation'", name="impersonation"),
        CheckConstraint(
            "revoked_reason IS NULL OR revoked_reason IN ("
            + ", ".join(f"'{reason.value}'" for reason in RevokedBecause)
            + ")",
            name="revoked_reason",
        ),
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
    ip_address: Mapped[str | None] = mapped_column(INET())
    device: Mapped[str | None]
    remember: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    revoked_reason: Mapped[str | None]
    impersonation: Mapped[dict[str, Any] | None]


class LoginChallenge(CompanyRecord):
    __tablename__ = "login_challenges"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "account_id"], ["accounts.tenant_id", "accounts.id"]),
        Index("ix_login_challenges_token_hash", "token_hash"),
        CheckConstraint(
            "kind IN (" + ", ".join(f"'{kind.value}'" for kind in ChallengeKind) + ")",
            name="kind",
        ),
        audited=False,
    )

    account_id: Mapped[UUID]
    token_hash: Mapped[bytes] = mapped_column(LargeBinary())
    expires_at: Mapped[datetime]
    used_at: Mapped[datetime | None]
    failures: Mapped[int] = mapped_column(default=0, server_default="0")
    passkey_challenge: Mapped[bytes | None] = mapped_column(LargeBinary())
    remember: Mapped[bool] = mapped_column(default=False, server_default=text("false"))
    email_code_hash: Mapped[str | None]
    email_code_sent_at: Mapped[datetime | None]
    kind: Mapped[str]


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
        owned_by_account(),
        Index(
            "ix_totp_credentials_confirmed",
            "tenant_id",
            "account_id",
            unique=True,
            postgresql_where=text("confirmed_at IS NOT NULL"),
        ),
        Index(
            "ix_totp_credentials_pending",
            "tenant_id",
            "account_id",
            unique=True,
            postgresql_where=text("confirmed_at IS NULL"),
        ),
        audited=False,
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


class SignInPolicy(CompanyRecord):
    __tablename__ = "sign_in_policies"
    __table_args__ = company_table_args(UniqueConstraint("tenant_id"))

    second_factor_required: Mapped[bool] = mapped_column(
        default=False, server_default=text("false")
    )
    email_code_new_devices: Mapped[bool] = mapped_column(default=True, server_default=text("true"))


class SecurityEvent(Record):
    __tablename__ = "security_events"
    __table_args__ = company_table_args(
        Index("ix_security_events_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        Index(
            "ix_security_events_tenant_id_account_id_created_at",
            "tenant_id",
            "account_id",
            "created_at",
        ),
        access="read",
        audited=False,
    )

    tenant_id: Mapped[UUID | None] = mapped_column(ForeignKey("tenants.id"), sort_order=-1)
    account_id: Mapped[UUID | None]
    kind: Mapped[str]
    detail: Mapped[dict[str, Any]]
    ip_address: Mapped[str | None] = mapped_column(INET())
    device: Mapped[str | None]
    session_id: Mapped[UUID | None]
    request_id: Mapped[str | None]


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
    SECOND_FACTOR_RESET = "second_factor_reset"
    RESET_STARTED = "second_factor_reset_started"
    FACTORS_CHANGED = "second_factors_changed"
    RECOVERY_REFUSED = "recovery_refused"
    SIGN_IN_CODE = "sign_in_code"
    NEW_DEVICE = "new_device"
    BREACHED = "password_breached"
    LOCKED_OUT = "password_disabled"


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


class SecondFactorReset(CompanyRecord):
    __tablename__ = "second_factor_resets"
    __table_args__ = company_table_args(
        owned_by_account(),
        ForeignKeyConstraint(["tenant_id", "requested_by"], ["accounts.tenant_id", "accounts.id"]),
        ForeignKeyConstraint(["tenant_id", "approved_by"], ["accounts.tenant_id", "accounts.id"]),
        CheckConstraint("(approved_by IS NULL) = (approved_at IS NULL)", name="approval"),
        CheckConstraint("needs_approval OR approved_by IS NULL", name="approval_needed"),
        CheckConstraint(
            "requested_by <> account_id AND approved_by <> requested_by"
            " AND approved_by <> account_id",
            name="parties",
        ),
        CheckConstraint("completed_at IS NULL OR cancelled_at IS NULL", name="one_end"),
        Index(
            "ix_second_factor_resets_open",
            "tenant_id",
            "account_id",
            unique=True,
            postgresql_where=text("completed_at IS NULL AND cancelled_at IS NULL"),
        ),
    )

    account_id: Mapped[UUID]
    requested_by: Mapped[UUID]
    identity_check: Mapped[str]
    code_hash: Mapped[str]
    needs_approval: Mapped[bool]
    approved_by: Mapped[UUID | None]
    approved_at: Mapped[datetime | None]
    expires_at: Mapped[datetime]
    completed_at: Mapped[datetime | None]
    cancelled_at: Mapped[datetime | None]


class SupportAccessGrant(CompanyRecord):
    __tablename__ = "support_access_grants"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(["tenant_id", "granted_by"], ["accounts.tenant_id", "accounts.id"]),
        ForeignKeyConstraint(["tenant_id", "revoked_by"], ["accounts.tenant_id", "accounts.id"]),
        CheckConstraint("(revoked_at IS NULL) = (revoked_by IS NULL)", name="revocation"),
    )

    granted_by: Mapped[UUID]
    note: Mapped[str | None]
    expires_at: Mapped[datetime]
    revoked_at: Mapped[datetime | None]
    revoked_by: Mapped[UUID | None]


class RateHit(Record):
    __tablename__ = "rate_hits"
    __table_args__ = table_args(
        Index("ix_rate_hits_key_created_at", "key", "created_at"),
        Index("ix_rate_hits_created_at", "created_at"),
        audited=False,
    )

    key: Mapped[str]


class SpentProof(Record):
    __tablename__ = "spent_proofs"
    __table_args__ = table_args(Index("ix_spent_proofs_expires_at", "expires_at"), audited=False)

    nonce: Mapped[str] = mapped_column(unique=True)
    expires_at: Mapped[datetime]
