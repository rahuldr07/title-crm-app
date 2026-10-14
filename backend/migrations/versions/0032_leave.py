from typing import Any
from uuid import UUID

import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0032"
down_revision = "0031"
branch_labels = None
depends_on = None

CAPABILITIES = (
    ("leave.request", "Ask for leave and see your own balances", ("staff", "lead", "admin")),
    ("leave.view", "See the team's leave, calendar and absence patterns", ("lead", "admin")),
    (
        "leave.manage",
        "Manage leave types, the policy and cover rules, and decide for every department",
        ("admin",),
    ),
)
STATUSES = "'waiting', 'approved', 'declined', 'cancelled'"
COMP_STATUSES = "'waiting', 'approved', 'declined'"


def base() -> list[sa.Column[UUID]]:
    return [
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
    ]


def member_key(table: str, column: str = "staff_member_id") -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["staff_members.tenant_id", "staff_members.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_staff_members"),
    )


def type_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "leave_type_id"],
        ["leave_types.tenant_id", "leave_types.id"],
        name=op.f(f"fk_{table}_tenant_id_leave_type_id_leave_types"),
    )


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def decision_columns() -> list[sa.Column[Any]]:
    return [
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
    ]


def upgrade() -> None:
    op.create_table(
        "leave_types",
        *base(),
        sa.Column("code", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("description", sa.Text(), nullable=True),
        sa.Column("paid", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("half_day_allowed", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column(
            "requires_document", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        sa.Column(
            "document_after_days", sa.BigInteger(), server_default=sa.text("0"), nullable=False
        ),
        sa.Column("days_per_year", sa.Numeric(5, 2), server_default=sa.text("0"), nullable=False),
        sa.Column("accrual", sa.Text(), server_default=sa.text("'none'"), nullable=False),
        sa.Column(
            "carry_forward_cap", sa.Numeric(5, 2), server_default=sa.text("0"), nullable=False
        ),
        sa.Column("is_comp_off", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("expires_after_days", sa.BigInteger(), nullable=True),
        sa.Column("encashable", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("retired_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("leave_types", account=False),
        sa.UniqueConstraint("tenant_id", "code", name=op.f("uq_leave_types_tenant_id_code")),
        sa.CheckConstraint(
            "code ~ '^[a-z][a-z0-9_]{1,39}$'", name=op.f("ck_leave_types_code_format")
        ),
        sa.CheckConstraint(
            "accrual IN ('monthly', 'annual', 'none')", name=op.f("ck_leave_types_accrual")
        ),
        sa.CheckConstraint(
            "days_per_year BETWEEN 0 AND 366", name=op.f("ck_leave_types_days_per_year")
        ),
        sa.CheckConstraint(
            "carry_forward_cap BETWEEN 0 AND 366", name=op.f("ck_leave_types_carry")
        ),
        sa.CheckConstraint("document_after_days >= 0", name=op.f("ck_leave_types_document_after")),
        sa.CheckConstraint(
            "NOT is_comp_off OR (accrual = 'none' AND days_per_year = 0)",
            name=op.f("ck_leave_types_comp_off_earned"),
        ),
        sa.CheckConstraint(
            "expires_after_days IS NULL OR expires_after_days > 0",
            name=op.f("ck_leave_types_expiry"),
        ),
    )
    op.create_index(
        "uq_leave_types_comp_off",
        "leave_types",
        ["tenant_id"],
        unique=True,
        postgresql_where=sa.text("is_comp_off AND retired_at IS NULL"),
    )
    company_table("leave_types")
    op.create_table(
        "leave_policy",
        *base(),
        sa.Column("version", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("year_start_month", sa.BigInteger(), server_default=sa.text("4"), nullable=False),
        sa.Column("notice_days", sa.BigInteger(), server_default=sa.text("3"), nullable=False),
        sa.Column(
            "longest_request_days", sa.BigInteger(), server_default=sa.text("10"), nullable=False
        ),
        sa.Column("allows_half_days", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("minimum_cover", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        sa.Column("cover_mode", sa.Text(), server_default=sa.text("'ask_reason'"), nullable=False),
        sa.Column("weekly_off_mask", sa.BigInteger(), server_default=sa.text("64"), nullable=False),
        sa.Column(
            "exclude_weekly_offs", sa.Boolean(), server_default=sa.text("true"), nullable=False
        ),
        sa.Column("exclude_holidays", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("backdate_days", sa.BigInteger(), server_default=sa.text("31"), nullable=False),
        sa.Column(
            "pattern_threshold", sa.BigInteger(), server_default=sa.text("3"), nullable=False
        ),
        sa.Column(
            "pattern_window_days", sa.BigInteger(), server_default=sa.text("180"), nullable=False
        ),
        sa.Column("pattern_max_days", sa.BigInteger(), server_default=sa.text("2"), nullable=False),
        sa.Column(
            "comp_half_minutes", sa.BigInteger(), server_default=sa.text("240"), nullable=False
        ),
        sa.Column(
            "comp_full_minutes", sa.BigInteger(), server_default=sa.text("480"), nullable=False
        ),
        *stamps(),
        *company_keys("leave_policy", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_leave_policy_tenant_id")),
        sa.CheckConstraint(
            "year_start_month BETWEEN 1 AND 12", name=op.f("ck_leave_policy_year_start")
        ),
        sa.CheckConstraint("notice_days BETWEEN 0 AND 90", name=op.f("ck_leave_policy_notice")),
        sa.CheckConstraint(
            "longest_request_days BETWEEN 1 AND 366", name=op.f("ck_leave_policy_longest")
        ),
        sa.CheckConstraint("minimum_cover BETWEEN 0 AND 1000", name=op.f("ck_leave_policy_cover")),
        sa.CheckConstraint(
            "cover_mode IN ('warn', 'ask_reason', 'block')", name=op.f("ck_leave_policy_cover_mode")
        ),
        sa.CheckConstraint(
            "weekly_off_mask BETWEEN 0 AND 127", name=op.f("ck_leave_policy_weekly_off")
        ),
        sa.CheckConstraint(
            "backdate_days BETWEEN 0 AND 366", name=op.f("ck_leave_policy_backdate")
        ),
        sa.CheckConstraint(
            "pattern_threshold >= 1", name=op.f("ck_leave_policy_pattern_threshold")
        ),
        sa.CheckConstraint(
            "pattern_window_days BETWEEN 7 AND 732", name=op.f("ck_leave_policy_pattern_window")
        ),
        sa.CheckConstraint(
            "pattern_max_days BETWEEN 1 AND 10", name=op.f("ck_leave_policy_pattern_max")
        ),
        sa.CheckConstraint(
            "comp_half_minutes BETWEEN 30 AND 960"
            " AND comp_full_minutes BETWEEN comp_half_minutes AND 1440",
            name=op.f("ck_leave_policy_comp_minutes"),
        ),
    )
    company_table("leave_policy")
    op.create_table(
        "leave_cover_rules",
        *base(),
        sa.Column("department_id", sa.Uuid(), nullable=False),
        sa.Column("minimum_cover", sa.BigInteger(), nullable=True),
        sa.Column("cover_mode", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("leave_cover_rules", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "department_id"],
            ["departments.tenant_id", "departments.id"],
            name=op.f("fk_leave_cover_rules_tenant_id_department_id_departments"),
        ),
        sa.UniqueConstraint(
            "tenant_id", "department_id", name=op.f("uq_leave_cover_rules_tenant_id_department_id")
        ),
        sa.CheckConstraint(
            "minimum_cover IS NULL OR minimum_cover BETWEEN 0 AND 1000",
            name=op.f("ck_leave_cover_rules_cover"),
        ),
        sa.CheckConstraint(
            "cover_mode IS NULL OR cover_mode IN ('warn', 'ask_reason', 'block')",
            name=op.f("ck_leave_cover_rules_cover_mode"),
        ),
    )
    company_table("leave_cover_rules")
    op.create_table(
        "leave_requests",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("leave_type_id", sa.Uuid(), nullable=False),
        sa.Column("starts_on", sa.Date(), nullable=False),
        sa.Column("ends_on", sa.Date(), nullable=False),
        sa.Column("half_day", sa.Text(), nullable=True),
        sa.Column("days", sa.Numeric(5, 2), nullable=False),
        sa.Column("unpaid_days", sa.Numeric(5, 2), nullable=True),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("cover_reason", sa.Text(), nullable=True),
        sa.Column("document_ref", sa.Text(), nullable=True),
        sa.Column("short_notice", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'waiting'"), nullable=False),
        *decision_columns(),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("leave_requests", account=False),
        member_key("leave_requests"),
        type_key("leave_requests"),
        account_key("leave_requests", "decided_by_id"),
        account_key("leave_requests", "cancelled_by_id"),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_leave_requests_status")),
        sa.CheckConstraint("starts_on <= ends_on", name=op.f("ck_leave_requests_dates")),
        sa.CheckConstraint(
            "half_day IS NULL OR half_day IN ('first', 'second')",
            name=op.f("ck_leave_requests_half_day"),
        ),
        sa.CheckConstraint(
            "half_day IS NULL OR starts_on = ends_on",
            name=op.f("ck_leave_requests_half_day_one_day"),
        ),
        sa.CheckConstraint("days > 0", name=op.f("ck_leave_requests_days")),
        sa.CheckConstraint(
            "unpaid_days IS NULL OR unpaid_days BETWEEN 0 AND days",
            name=op.f("ck_leave_requests_unpaid"),
        ),
        sa.CheckConstraint(
            "(status IN ('approved', 'declined')) <= (decided_at IS NOT NULL)",
            name=op.f("ck_leave_requests_decided_at"),
        ),
        sa.CheckConstraint(
            "(status = 'cancelled') = (cancelled_at IS NOT NULL)",
            name=op.f("ck_leave_requests_cancelled_at"),
        ),
        sa.CheckConstraint(
            "(status = 'approved') <= (unpaid_days IS NOT NULL)",
            name=op.f("ck_leave_requests_approved_unpaid"),
        ),
    )
    op.create_index(
        "ix_leave_requests_tenant_id_staff_member_id_starts_on",
        "leave_requests",
        ["tenant_id", "staff_member_id", "starts_on"],
    )
    op.create_index(
        "ix_leave_requests_live",
        "leave_requests",
        ["tenant_id", "starts_on", "ends_on"],
        postgresql_where=sa.text("status IN ('waiting', 'approved')"),
    )
    company_table("leave_requests")
    op.create_table(
        "leave_comp_offs",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("work_on", sa.Date(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("worked_minutes", sa.BigInteger(), nullable=False),
        sa.Column("days", sa.Numeric(5, 2), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'waiting'"), nullable=False),
        sa.Column("expires_on", sa.Date(), nullable=True),
        *decision_columns(),
        *stamps(),
        *company_keys("leave_comp_offs", account=False),
        member_key("leave_comp_offs"),
        account_key("leave_comp_offs", "decided_by_id"),
        sa.CheckConstraint(f"status IN ({COMP_STATUSES})", name=op.f("ck_leave_comp_offs_status")),
        sa.CheckConstraint(
            "kind IN ('rest_day', 'holiday', 'overtime')", name=op.f("ck_leave_comp_offs_kind")
        ),
        sa.CheckConstraint("days > 0", name=op.f("ck_leave_comp_offs_days")),
        sa.CheckConstraint("worked_minutes > 0", name=op.f("ck_leave_comp_offs_minutes")),
        sa.CheckConstraint(
            "(status = 'waiting') = (decided_at IS NULL)",
            name=op.f("ck_leave_comp_offs_decided_at"),
        ),
    )
    op.create_index(
        "uq_leave_comp_offs_live",
        "leave_comp_offs",
        ["tenant_id", "staff_member_id", "work_on"],
        unique=True,
        postgresql_where=sa.text("status <> 'declined'"),
    )
    company_table("leave_comp_offs")
    op.create_table(
        "leave_adjustments",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("leave_type_id", sa.Uuid(), nullable=False),
        sa.Column("effective_on", sa.Date(), nullable=False),
        sa.Column("days", sa.Numeric(5, 2), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("leave_adjustments", account=False),
        member_key("leave_adjustments"),
        type_key("leave_adjustments"),
        account_key("leave_adjustments", "created_by_id"),
        sa.CheckConstraint("days <> 0", name=op.f("ck_leave_adjustments_days")),
    )
    op.create_index(
        "ix_leave_adjustments_tenant_id_staff_member_id",
        "leave_adjustments",
        ["tenant_id", "staff_member_id"],
    )
    company_table("leave_adjustments", access="append")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in (
        "leave_adjustments",
        "leave_comp_offs",
        "leave_requests",
        "leave_cover_rules",
        "leave_policy",
        "leave_types",
    ):
        op.drop_table(table)
