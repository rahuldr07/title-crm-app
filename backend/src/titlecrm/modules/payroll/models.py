from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    ForeignKeyConstraint,
    Index,
    Numeric,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.payroll.rules.claims import ClaimStatus
from titlecrm.modules.payroll.rules.runs import RunStatus

KINDS = (
    "pf",
    "esi",
    "professional_tax",
    "tds_new",
    "tds_old",
    "gratuity",
    "labour_code",
    "overtime",
)
KIND_LIST = ", ".join(f"'{kind}'" for kind in KINDS)
EMPTY = text("'{}'::jsonb")


class SettlementStatus(StrEnum):
    DRAFT = "draft"
    APPROVED = "approved"
    PAID = "paid"


class AdjustmentKind(StrEnum):
    ARREARS = "arrears"
    REIMBURSEMENT = "reimbursement"
    DEDUCTION = "deduction"


class ExportKind(StrEnum):
    BANK_FILE = "bank_file"
    ECR = "ecr"
    ESI = "esi"
    FORM_138 = "form_138"


def to_member(local: str = "staff_member_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["staff_members.tenant_id", "staff_members.id"]
    )


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


def to_run(local: str = "run_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["payroll_runs.tenant_id", "payroll_runs.id"])


class Rate(CompanyRecord):
    __tablename__ = "payroll_rates"
    __table_args__ = company_table_args(
        to_account("confirmed_by_id"),
        to_account("edited_by_id"),
        CheckConstraint(f"kind IN ({KIND_LIST})", name="kind"),
        CheckConstraint("(kind = 'professional_tax') = (state_name IS NOT NULL)", name="state"),
        CheckConstraint("jsonb_typeof(settings) = 'object'", name="settings"),
        CheckConstraint("confirm_with_ca = (confirmed_at IS NULL)", name="confirmed"),
        Index(
            "uq_payroll_rates_tenant_id_kind_state_name_effective_on",
            "tenant_id",
            "kind",
            "state_name",
            "effective_on",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    kind: Mapped[str]
    state_name: Mapped[str | None]
    effective_on: Mapped[date]
    settings: Mapped[dict[str, Any]]
    source_note: Mapped[str]
    confirm_with_ca: Mapped[bool] = mapped_column(server_default=text("true"))
    confirmed_at: Mapped[datetime | None]
    confirmed_by_id: Mapped[UUID | None]
    edited_by_id: Mapped[UUID | None]


class Structure(CompanyRecord):
    __tablename__ = "payroll_structures"
    __table_args__ = company_table_args(
        to_member(),
        CheckConstraint("basic_bps BETWEEN 0 AND 10000", name="basic"),
        CheckConstraint("hra_bps_of_basic BETWEEN 0 AND 10000", name="hra"),
        CheckConstraint("gratuity_bps_of_basic BETWEEN 0 AND 10000", name="gratuity"),
        CheckConstraint("salary_credit_day BETWEEN 1 AND 28", name="credit_day"),
        Index(
            "uq_payroll_structures_scope",
            "tenant_id",
            "staff_member_id",
            "effective_on",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    staff_member_id: Mapped[UUID | None]
    effective_on: Mapped[date]
    basic_bps: Mapped[int] = mapped_column(server_default=text("5000"))
    hra_bps_of_basic: Mapped[int] = mapped_column(server_default=text("4000"))
    gratuity_bps_of_basic: Mapped[int] = mapped_column(server_default=text("481"))
    pf_on_full_basic: Mapped[bool] = mapped_column(server_default=text("false"))
    salary_credit_day: Mapped[int] = mapped_column(server_default=text("7"))


class Settings(CompanyRecord):
    __tablename__ = "payroll_settings"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("days_basis IN ('calendar', 'fixed')", name="days_basis"),
        CheckConstraint("fixed_days BETWEEN 20 AND 31", name="fixed_days"),
        CheckConstraint("overtime_base IN ('gross', 'basic')", name="overtime_base"),
        CheckConstraint("standard_day_minutes BETWEEN 240 AND 720", name="day"),
        CheckConstraint("encashment_divisor BETWEEN 20 AND 31", name="divisor"),
        CheckConstraint("length(state) BETWEEN 1 AND 64", name="state"),
    )

    version: Mapped[int] = mapped_column(server_default=text("1"))
    state: Mapped[str]
    days_basis: Mapped[str] = mapped_column(server_default=text("'calendar'"))
    fixed_days: Mapped[int] = mapped_column(server_default=text("26"))
    overtime_base: Mapped[str] = mapped_column(server_default=text("'gross'"))
    standard_day_minutes: Mapped[int] = mapped_column(server_default=text("480"))
    encash_leave: Mapped[bool] = mapped_column(server_default=text("true"))
    encashment_divisor: Mapped[int] = mapped_column(server_default=text("26"))


class Declaration(CompanyRecord):
    __tablename__ = "payroll_declarations"
    __table_args__ = company_table_args(
        to_member(),
        UniqueConstraint("tenant_id", "staff_member_id", "financial_year"),
        CheckConstraint("amount >= 0", name="amount"),
        CheckConstraint("financial_year BETWEEN 2000 AND 2200", name="year"),
    )

    staff_member_id: Mapped[UUID]
    financial_year: Mapped[int]
    amount: Mapped[Decimal]


class Run(CompanyRecord):
    __tablename__ = "payroll_runs"
    __table_args__ = company_table_args(
        to_account("approved_by_id"),
        to_account("published_by_id"),
        to_account("created_by_id"),
        UniqueConstraint("tenant_id", "period_month"),
        one_of("status", RunStatus),
        CheckConstraint("period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="period"),
        CheckConstraint(
            "(status = 'draft') = (approved_at IS NULL AND approved_by_id IS NULL)",
            name="approved",
        ),
        CheckConstraint(
            "(status = 'published') = (published_at IS NOT NULL AND published_by_id IS NOT NULL)",
            name="published",
        ),
        CheckConstraint("(status = 'draft') = (totals IS NULL)", name="totals"),
    )

    period_month: Mapped[str]
    status: Mapped[RunStatus] = mapped_column(Choice(RunStatus), server_default=text("'draft'"))
    approved_at: Mapped[datetime | None]
    approved_by_id: Mapped[UUID | None]
    published_at: Mapped[datetime | None]
    published_by_id: Mapped[UUID | None]
    rate_sources: Mapped[dict[str, Any] | None]
    settings_used: Mapped[dict[str, Any] | None]
    totals: Mapped[dict[str, Any] | None]
    payslip_count: Mapped[int] = mapped_column(server_default=text("0"))
    created_by_id: Mapped[UUID | None]


class Adjustment(CompanyRecord):
    __tablename__ = "payroll_adjustments"
    __table_args__ = company_table_args(
        to_run(),
        to_member(),
        to_account("created_by_id"),
        one_of("kind", AdjustmentKind),
        CheckConstraint("amount > 0", name="amount"),
        CheckConstraint("length(label) BETWEEN 1 AND 80", name="label"),
        Index("ix_payroll_adjustments_tenant_id_run_id", "tenant_id", "run_id"),
    )

    run_id: Mapped[UUID]
    staff_member_id: Mapped[UUID]
    kind: Mapped[AdjustmentKind] = mapped_column(Choice(AdjustmentKind))
    label: Mapped[str]
    amount: Mapped[Decimal]
    created_by_id: Mapped[UUID | None]


class Claim(CompanyRecord):
    __tablename__ = "payroll_claims"
    __table_args__ = company_table_args(
        to_member(),
        to_account("filed_by_id"),
        to_account("decided_by_id"),
        one_of("status", ClaimStatus),
        CheckConstraint("period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="period"),
        CheckConstraint("length(label) BETWEEN 1 AND 80", name="label"),
        CheckConstraint("amount > 0", name="amount"),
        CheckConstraint("(status = 'waiting') = (decided_at IS NULL)", name="decided"),
        CheckConstraint("length(decision_note) BETWEEN 1 AND 300", name="note"),
        Index(
            "ix_payroll_claims_tenant_id_period_month_status",
            "tenant_id",
            "period_month",
            "status",
        ),
        Index("ix_payroll_claims_tenant_id_staff_member_id", "tenant_id", "staff_member_id"),
    )

    staff_member_id: Mapped[UUID]
    period_month: Mapped[str]
    label: Mapped[str]
    amount: Mapped[Decimal]
    status: Mapped[ClaimStatus] = mapped_column(
        Choice(ClaimStatus), server_default=text("'waiting'")
    )
    filed_at: Mapped[datetime]
    filed_by_id: Mapped[UUID | None]
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]


class Payslip(CompanyRecord):
    __tablename__ = "payroll_payslips"
    __table_args__ = company_table_args(
        to_run(),
        to_member(),
        to_account("created_by_id"),
        UniqueConstraint("tenant_id", "run_id", "staff_member_id", "revision"),
        CheckConstraint("period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'", name="period"),
        Index(
            "ix_payroll_payslips_tenant_id_staff_member_id_period_month",
            "tenant_id",
            "staff_member_id",
            "period_month",
        ),
        access="append",
    )

    run_id: Mapped[UUID]
    staff_member_id: Mapped[UUID]
    revision: Mapped[int] = mapped_column(server_default=text("1"))
    period_month: Mapped[str]
    lop_days: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    gross: Mapped[Decimal]
    total_deductions: Mapped[Decimal]
    reimbursed: Mapped[Decimal]
    net_pay: Mapped[Decimal]
    tds: Mapped[Decimal]
    employer_cost: Mapped[Decimal]
    esi_covered: Mapped[bool]
    esi_period_start: Mapped[date]
    inputs: Mapped[dict[str, Any]]
    outputs: Mapped[dict[str, Any]]
    statutory: Mapped[dict[str, Any]]
    created_by_id: Mapped[UUID | None]
    occurred_at: Mapped[datetime]


class Document(CompanyRecord):
    __tablename__ = "payroll_documents"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "payslip_id"], ["payroll_payslips.tenant_id", "payroll_payslips.id"]
        ),
        UniqueConstraint("tenant_id", "payslip_id"),
        CheckConstraint("format IN ('structured')", name="format"),
        CheckConstraint("pdf_state IN ('deferred')", name="pdf_state"),
        access="append",
    )

    payslip_id: Mapped[UUID]
    format: Mapped[str] = mapped_column(server_default=text("'structured'"))
    pdf_state: Mapped[str] = mapped_column(server_default=text("'deferred'"))
    document: Mapped[dict[str, Any]]


class Settlement(CompanyRecord):
    __tablename__ = "payroll_settlements"
    __table_args__ = company_table_args(
        Index("ix_payroll_settlements_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        to_member(),
        to_account("approved_by_id"),
        to_account("paid_by_id"),
        to_account("created_by_id"),
        UniqueConstraint("tenant_id", "staff_member_id"),
        one_of("status", SettlementStatus),
        CheckConstraint(
            "(status = 'draft') = (approved_at IS NULL AND approved_by_id IS NULL)",
            name="approved",
        ),
        CheckConstraint(
            "(status = 'paid') = (paid_on IS NOT NULL AND paid_by_id IS NOT NULL)", name="paid"
        ),
    )

    staff_member_id: Mapped[UUID]
    last_working_on: Mapped[date]
    status: Mapped[SettlementStatus] = mapped_column(
        Choice(SettlementStatus), server_default=text("'draft'")
    )
    inputs: Mapped[dict[str, Any]]
    lines: Mapped[dict[str, Any]]
    outputs: Mapped[dict[str, Any]]
    net_amount: Mapped[Decimal]
    approved_at: Mapped[datetime | None]
    approved_by_id: Mapped[UUID | None]
    paid_on: Mapped[date | None]
    paid_by_id: Mapped[UUID | None]
    created_by_id: Mapped[UUID | None]


class Export(CompanyRecord):
    __tablename__ = "payroll_exports"
    __table_args__ = company_table_args(
        to_run(),
        to_account("generated_by_id"),
        one_of("kind", ExportKind),
        access="append",
    )

    run_id: Mapped[UUID | None]
    kind: Mapped[ExportKind] = mapped_column(Choice(ExportKind))
    period: Mapped[str]
    row_count: Mapped[int]
    total: Mapped[Decimal | None]
    checksum: Mapped[str]
    generated_by_id: Mapped[UUID | None]
    generated_at: Mapped[datetime]
