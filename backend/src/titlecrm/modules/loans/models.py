from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.loans.rules import Action, Kind, Status

LIVE = "'requested', 'active', 'paused'"


def to_member(local: str = "staff_member_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["staff_members.tenant_id", "staff_members.id"]
    )


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_loan() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", "loan_id"], ["loans.tenant_id", "loans.id"])


class LoanSettings(CompanyRecord):
    __tablename__ = "loan_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("advance_bps_of_monthly BETWEEN 0 AND 100000", name="advance"),
        CheckConstraint("loan_bps_of_monthly BETWEEN 0 AND 1200000", name="loan"),
        CheckConstraint("max_months BETWEEN 1 AND 120", name="months"),
        CheckConstraint("benchmark_bps BETWEEN 0 AND 10000", name="benchmark"),
        CheckConstraint("perquisite_exempt_below >= 0", name="exempt"),
    )

    advance_bps_of_monthly: Mapped[int]
    loan_bps_of_monthly: Mapped[int]
    max_months: Mapped[int]
    benchmark_bps: Mapped[int]
    perquisite_exempt_below: Mapped[Decimal]
    benchmark_note: Mapped[str]


class Loan(CompanyRecord):
    __tablename__ = "loans"
    __table_args__ = company_table_args(
        Index("ix_loans_tenant_id_requested_at_id", "tenant_id", "requested_at", "id"),
        to_member(),
        to_account("requested_by_id"),
        to_account("decided_by_id"),
        one_of("kind", Kind),
        one_of("status", Status),
        CheckConstraint("amount > 0", name="amount"),
        CheckConstraint("emi > 0 AND emi <= amount", name="emi"),
        CheckConstraint(
            "(status IN ('active', 'paused', 'closed')) = (taken_on IS NOT NULL)", name="taken"
        ),
        CheckConstraint("(status = 'closed') = (closed_at IS NOT NULL)", name="closed"),
        CheckConstraint("last_run_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="last_run_period"),
        Index(
            "uq_loans_open_kind",
            "tenant_id",
            "staff_member_id",
            "kind",
            unique=True,
            postgresql_where=text(f"status IN ({LIVE})"),
        ),
        Index("ix_loans_tenant_id_status", "tenant_id", "status"),
    )

    staff_member_id: Mapped[UUID]
    kind: Mapped[Kind] = mapped_column(Choice(Kind))
    amount: Mapped[Decimal]
    emi: Mapped[Decimal]
    note: Mapped[str]
    status: Mapped[Status] = mapped_column(Choice(Status), server_default=text("'requested'"))
    requested_at: Mapped[datetime]
    requested_by_id: Mapped[UUID | None]
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]
    taken_on: Mapped[date | None]
    closed_at: Mapped[datetime | None]
    last_run_period: Mapped[str | None]


class LoanEvent(CompanyRecord):
    __tablename__ = "loan_events"
    __table_args__ = company_table_args(
        to_loan(),
        to_account("actor_id"),
        one_of("action", Action),
        Index("ix_loan_events_tenant_id_loan_id", "tenant_id", "loan_id"),
        access="append",
    )

    loan_id: Mapped[UUID]
    action: Mapped[Action] = mapped_column(Choice(Action))
    actor_id: Mapped[UUID | None]
    note: Mapped[str | None]
    occurred_at: Mapped[datetime]


class Recovery(CompanyRecord):
    __tablename__ = "loan_recoveries"
    __table_args__ = company_table_args(
        to_loan(),
        to_member(),
        UniqueConstraint("tenant_id", "loan_id", "period"),
        CheckConstraint("period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="period"),
        CheckConstraint("amount > 0", name="amount"),
        Index("ix_loan_recoveries_tenant_id_period", "tenant_id", "period"),
        access="append",
    )

    loan_id: Mapped[UUID]
    staff_member_id: Mapped[UUID]
    period: Mapped[str]
    amount: Mapped[Decimal]
    run_id: Mapped[UUID | None]
    recovered_at: Mapped[datetime]
