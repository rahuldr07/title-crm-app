from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import CompanyRecord, company_table_args, words_index


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_lead() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", "lead_id"], ["leads.tenant_id", "leads.id"])


class Lead(CompanyRecord):
    __tablename__ = "leads"
    __table_args__ = company_table_args(
        Index("ix_leads_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        words_index(__tablename__, "company_name"),
        to_account("owner_id"),
        Index("ix_leads_tenant_id_status", "tenant_id", "status"),
        Index("ix_leads_open", "tenant_id", postgresql_where=text("status NOT IN ('won', 'lost')")),
        CheckConstraint(
            "status IN ('new', 'contacted', 'interested', 'not_now', 'won', 'lost')",
            name="status",
        ),
        CheckConstraint("expected_value IS NULL OR expected_value >= 0", name="expected_value"),
        CheckConstraint("(status = 'lost') = (lost_reason IS NOT NULL)", name="lost_has_reason"),
        CheckConstraint("(status = 'won') = (won_at IS NOT NULL)", name="won_at"),
    )

    company_name: Mapped[str]
    location_note: Mapped[str | None]
    status: Mapped[str] = mapped_column(server_default=text("'new'"))
    owner_id: Mapped[UUID | None]
    expected_value: Mapped[Decimal | None]
    next_follow_up_on: Mapped[date | None]
    flagged: Mapped[bool] = mapped_column(server_default=text("false"))
    lost_reason: Mapped[str | None]
    won_at: Mapped[datetime | None]
    notes: Mapped[str | None]


class LeadContact(CompanyRecord):
    __tablename__ = "lead_contacts"
    __table_args__ = company_table_args(
        to_lead(),
        Index("ix_lead_contacts_tenant_id_lead_id", "tenant_id", "lead_id"),
        words_index(__tablename__, "full_name"),
        CheckConstraint("full_name IS NOT NULL OR email IS NOT NULL", name="reachable"),
    )

    lead_id: Mapped[UUID]
    full_name: Mapped[str | None]
    email: Mapped[str | None]
    phone: Mapped[str | None]
    role: Mapped[str | None]
    is_main: Mapped[bool] = mapped_column(server_default=text("false"))
    removed_at: Mapped[datetime | None]


class LeadActivity(CompanyRecord):
    __tablename__ = "lead_activities"
    __table_args__ = company_table_args(
        to_lead(),
        to_account("created_by_id"),
        Index(
            "ix_lead_activities_tenant_id_lead_id_occurred_at",
            "tenant_id",
            "lead_id",
            "occurred_at",
        ),
        CheckConstraint("kind IN ('call', 'email', 'meeting', 'note')", name="kind"),
        access="append",
        audited=False,
    )

    lead_id: Mapped[UUID]
    kind: Mapped[str]
    summary: Mapped[str]
    occurred_at: Mapped[datetime]
    created_by_id: Mapped[UUID | None]


class LeadConversion(CompanyRecord):
    __tablename__ = "lead_conversions"
    __table_args__ = company_table_args(
        to_lead(),
        ForeignKeyConstraint(["tenant_id", "client_id"], ["clients.tenant_id", "clients.id"]),
        UniqueConstraint("tenant_id", "lead_id"),
        UniqueConstraint("tenant_id", "client_id"),
        access="append",
    )

    lead_id: Mapped[UUID]
    client_id: Mapped[UUID]


class LeadSettings(CompanyRecord):
    __tablename__ = "lead_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint(
            "stale_warn_days >= 1 AND stale_bad_days > stale_warn_days", name="thresholds"
        ),
    )

    stale_warn_days: Mapped[int] = mapped_column(server_default=text("14"))
    stale_bad_days: Mapped[int] = mapped_column(server_default=text("30"))
