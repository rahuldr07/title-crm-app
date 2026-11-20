from datetime import date, datetime
from decimal import Decimal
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
from titlecrm.modules.leave.rules import Accrual, CoverMode, ExtraKind, HalfDay, Status

DAYS = Numeric(5, 2)
PER_MONTH = Numeric(4, 1)
HALF_STEPS = "days_per_month BETWEEN 0 AND 30 AND days_per_month * 2 = floor(days_per_month * 2)"


def to_member(local: str = "staff_member_id") -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["staff_members.tenant_id", "staff_members.id"]
    )


def to_type() -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", "leave_type_id"], ["leave_types.tenant_id", "leave_types.id"]
    )


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(["tenant_id", local], ["accounts.tenant_id", "accounts.id"])


class LeaveType(CompanyRecord):
    __tablename__ = "leave_types"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id", "code"),
        CheckConstraint("code ~ '^[a-z][a-z0-9_]{1,39}$'", name="code_format"),
        one_of("accrual", Accrual),
        CheckConstraint("days_per_year BETWEEN 0 AND 366", name="days_per_year"),
        CheckConstraint("carry_forward_cap BETWEEN 0 AND 366", name="carry"),
        CheckConstraint("document_after_days >= 0", name="document_after"),
        CheckConstraint(
            "NOT is_comp_off OR (accrual = 'none' AND days_per_year = 0)", name="comp_off_earned"
        ),
        CheckConstraint("expires_after_days IS NULL OR expires_after_days > 0", name="expiry"),
        Index(
            "uq_leave_types_monthly_days",
            "tenant_id",
            unique=True,
            postgresql_where=text("earns_monthly_days AND retired_at IS NULL"),
        ),
        Index(
            "uq_leave_types_comp_off",
            "tenant_id",
            unique=True,
            postgresql_where=text("is_comp_off AND retired_at IS NULL"),
        ),
    )

    code: Mapped[str]
    name: Mapped[str]
    description: Mapped[str | None]
    paid: Mapped[bool] = mapped_column(server_default=text("true"))
    half_day_allowed: Mapped[bool] = mapped_column(server_default=text("true"))
    requires_document: Mapped[bool] = mapped_column(server_default=text("false"))
    document_after_days: Mapped[int] = mapped_column(server_default=text("0"))
    days_per_year: Mapped[Decimal] = mapped_column(DAYS, server_default=text("0"))
    accrual: Mapped[Accrual] = mapped_column(Choice(Accrual), server_default=text("'none'"))
    carry_forward_cap: Mapped[Decimal] = mapped_column(DAYS, server_default=text("0"))
    is_comp_off: Mapped[bool] = mapped_column(server_default=text("false"))
    expires_after_days: Mapped[int | None]
    encashable: Mapped[bool] = mapped_column(server_default=text("false"))
    earns_monthly_days: Mapped[bool] = mapped_column(server_default=text("false"))
    retired_at: Mapped[datetime | None]


class Policy(CompanyRecord):
    __tablename__ = "leave_policy"
    __table_args__ = company_table_args(
        UniqueConstraint("tenant_id"),
        CheckConstraint("year_start_month BETWEEN 1 AND 12", name="year_start"),
        CheckConstraint("notice_days BETWEEN 0 AND 90", name="notice"),
        CheckConstraint("longest_request_days BETWEEN 1 AND 366", name="longest"),
        CheckConstraint("minimum_cover BETWEEN 0 AND 1000", name="cover"),
        one_of("cover_mode", CoverMode),
        CheckConstraint("weekly_off_mask BETWEEN 0 AND 127", name="weekly_off"),
        CheckConstraint("backdate_days BETWEEN 0 AND 366", name="backdate"),
        CheckConstraint(HALF_STEPS, name="days_per_month"),
        CheckConstraint("pattern_threshold >= 1", name="pattern_threshold"),
        CheckConstraint("pattern_window_days BETWEEN 7 AND 732", name="pattern_window"),
        CheckConstraint("pattern_max_days BETWEEN 1 AND 10", name="pattern_max"),
        CheckConstraint(
            "comp_half_minutes BETWEEN 30 AND 960"
            " AND comp_full_minutes BETWEEN comp_half_minutes AND 1440",
            name="comp_minutes",
        ),
    )

    version: Mapped[int] = mapped_column(server_default=text("1"))
    year_start_month: Mapped[int] = mapped_column(server_default=text("4"))
    notice_days: Mapped[int] = mapped_column(server_default=text("3"))
    longest_request_days: Mapped[int] = mapped_column(server_default=text("10"))
    allows_half_days: Mapped[bool] = mapped_column(server_default=text("true"))
    minimum_cover: Mapped[int] = mapped_column(server_default=text("1"))
    cover_mode: Mapped[CoverMode] = mapped_column(
        Choice(CoverMode), server_default=text("'ask_reason'")
    )
    weekly_off_mask: Mapped[int] = mapped_column(server_default=text("64"))
    exclude_weekly_offs: Mapped[bool] = mapped_column(server_default=text("true"))
    exclude_holidays: Mapped[bool] = mapped_column(server_default=text("true"))
    backdate_days: Mapped[int] = mapped_column(server_default=text("31"))
    pattern_threshold: Mapped[int] = mapped_column(server_default=text("3"))
    pattern_window_days: Mapped[int] = mapped_column(server_default=text("180"))
    pattern_max_days: Mapped[int] = mapped_column(server_default=text("2"))
    comp_half_minutes: Mapped[int] = mapped_column(server_default=text("240"))
    comp_full_minutes: Mapped[int] = mapped_column(server_default=text("480"))
    days_per_month: Mapped[Decimal] = mapped_column(PER_MONTH, server_default=text("1"))


class CoverRule(CompanyRecord):
    __tablename__ = "leave_cover_rules"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "department_id"], ["departments.tenant_id", "departments.id"]
        ),
        UniqueConstraint("tenant_id", "department_id"),
        CheckConstraint("minimum_cover IS NULL OR minimum_cover BETWEEN 0 AND 1000", name="cover"),
        CheckConstraint(
            "cover_mode IS NULL OR cover_mode IN ('warn', 'ask_reason', 'block')", name="cover_mode"
        ),
    )

    department_id: Mapped[UUID]
    minimum_cover: Mapped[int | None]
    cover_mode: Mapped[CoverMode | None] = mapped_column(Choice(CoverMode))


class LeaveRequest(CompanyRecord):
    __tablename__ = "leave_requests"
    __table_args__ = company_table_args(
        Index("ix_leave_requests_tenant_id_created_at_id", "tenant_id", "created_at", "id"),
        to_member(),
        to_type(),
        to_account("decided_by_id"),
        to_account("cancelled_by_id"),
        one_of("status", Status),
        CheckConstraint("starts_on <= ends_on", name="dates"),
        CheckConstraint("half_day IS NULL OR half_day IN ('first', 'second')", name="half_day"),
        CheckConstraint("half_day IS NULL OR starts_on = ends_on", name="half_day_one_day"),
        CheckConstraint("days > 0", name="days"),
        CheckConstraint("unpaid_days IS NULL OR unpaid_days BETWEEN 0 AND days", name="unpaid"),
        CheckConstraint(
            "(status IN ('approved', 'declined')) <= (decided_at IS NOT NULL)", name="decided_at"
        ),
        CheckConstraint("(status = 'cancelled') = (cancelled_at IS NOT NULL)", name="cancelled_at"),
        CheckConstraint(
            "(status = 'approved') <= (unpaid_days IS NOT NULL)", name="approved_unpaid"
        ),
        Index(
            "ix_leave_requests_tenant_id_staff_member_id_starts_on",
            "tenant_id",
            "staff_member_id",
            "starts_on",
        ),
        Index(
            "ix_leave_requests_live",
            "tenant_id",
            "starts_on",
            "ends_on",
            postgresql_where=text("status IN ('waiting', 'approved')"),
        ),
    )

    staff_member_id: Mapped[UUID]
    leave_type_id: Mapped[UUID]
    starts_on: Mapped[date]
    ends_on: Mapped[date]
    half_day: Mapped[HalfDay | None] = mapped_column(Choice(HalfDay))
    days: Mapped[Decimal] = mapped_column(DAYS)
    unpaid_days: Mapped[Decimal | None] = mapped_column(DAYS)
    reason: Mapped[str]
    cover_reason: Mapped[str | None]
    document_ref: Mapped[str | None]
    short_notice: Mapped[bool] = mapped_column(server_default=text("false"))
    status: Mapped[Status] = mapped_column(Choice(Status), server_default=text("'waiting'"))
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]
    cancelled_at: Mapped[datetime | None]
    cancelled_by_id: Mapped[UUID | None]


class CompOff(CompanyRecord):
    __tablename__ = "leave_comp_offs"
    __table_args__ = company_table_args(
        Index("ix_leave_comp_offs_tenant_id_work_on_id", "tenant_id", "work_on", "id"),
        to_member(),
        to_account("decided_by_id"),
        one_of("kind", ExtraKind),
        CheckConstraint("status IN ('waiting', 'approved', 'declined')", name="status"),
        CheckConstraint("days > 0", name="days"),
        CheckConstraint("worked_minutes > 0", name="minutes"),
        CheckConstraint("(status = 'waiting') = (decided_at IS NULL)", name="decided_at"),
        Index(
            "uq_leave_comp_offs_live",
            "tenant_id",
            "staff_member_id",
            "work_on",
            unique=True,
            postgresql_where=text("status <> 'declined'"),
        ),
    )

    staff_member_id: Mapped[UUID]
    work_on: Mapped[date]
    kind: Mapped[ExtraKind] = mapped_column(Choice(ExtraKind))
    worked_minutes: Mapped[int]
    days: Mapped[Decimal] = mapped_column(DAYS)
    reason: Mapped[str | None]
    status: Mapped[str] = mapped_column(server_default=text("'waiting'"))
    expires_on: Mapped[date | None]
    decided_at: Mapped[datetime | None]
    decided_by_id: Mapped[UUID | None]
    decision_note: Mapped[str | None]


class Adjustment(CompanyRecord):
    __tablename__ = "leave_adjustments"
    __table_args__ = company_table_args(
        to_member(),
        to_type(),
        to_account("created_by_id"),
        CheckConstraint("days <> 0", name="days"),
        Index("ix_leave_adjustments_tenant_id_staff_member_id", "tenant_id", "staff_member_id"),
        access="append",
    )

    staff_member_id: Mapped[UUID]
    leave_type_id: Mapped[UUID]
    effective_on: Mapped[date]
    days: Mapped[Decimal] = mapped_column(DAYS)
    reason: Mapped[str]
    created_by_id: Mapped[UUID | None]


class RateChange(CompanyRecord):
    __tablename__ = "leave_rate_changes"
    __table_args__ = company_table_args(
        to_member(),
        Index(
            "uq_leave_rate_changes_company",
            "tenant_id",
            "effective_from",
            unique=True,
            postgresql_where=text("staff_member_id IS NULL"),
        ),
        Index(
            "uq_leave_rate_changes_person",
            "tenant_id",
            "staff_member_id",
            "effective_from",
            unique=True,
            postgresql_where=text("staff_member_id IS NOT NULL"),
        ),
        CheckConstraint("days_per_month IS NULL OR (" + HALF_STEPS + ")", name="days_per_month"),
        CheckConstraint(
            "staff_member_id IS NOT NULL OR days_per_month IS NOT NULL", name="company_rate"
        ),
    )

    staff_member_id: Mapped[UUID | None]
    effective_from: Mapped[date]
    days_per_month: Mapped[Decimal | None] = mapped_column(PER_MONTH)
