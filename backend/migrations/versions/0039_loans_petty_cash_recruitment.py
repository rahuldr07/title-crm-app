from datetime import datetime
from decimal import Decimal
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

revision = "0039"
down_revision = "0038"
branch_labels = None
depends_on = None

CAPABILITIES = (
    (
        "loans.request",
        "Ask for a loan or salary advance and see your own",
        ("staff", "lead", "admin"),
    ),
    ("loans.view", "See every loan and advance and the recovery schedule", ("admin",)),
    ("loans.manage", "Change the loan and advance policy", ("admin",)),
    ("petty_cash.view", "See the petty-cash boxes, ledger and counts", ("admin",)),
    ("petty_cash.record", "Record petty-cash vouchers and top-ups", ("admin",)),
    ("petty_cash.count", "Count a petty-cash box blind", ("admin",)),
    ("petty_cash.manage", "Open, change and retire petty-cash boxes", ("admin",)),
    ("recruitment.view", "See openings and the candidate pipeline", ("admin",)),
    ("recruitment.manage", "Manage openings and move candidates through the pipeline", ("admin",)),
)
TABLES = (
    "recruit_events",
    "recruit_candidates",
    "recruit_openings",
    "petty_counts",
    "petty_entries",
    "petty_boxes",
    "loan_recoveries",
    "loan_events",
    "loans",
    "loan_settings",
)
LIVE = "'requested', 'active', 'paused'"
STAGES = "'applied', 'screened', 'interview', 'offer', 'verification', 'joined', 'rejected'"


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


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def own_key(table: str, column: str, target: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        [f"{target}.tenant_id", f"{target}.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_{target}"),
    )


def money(name: str, *, nullable: bool = False) -> sa.Column[Decimal]:
    return sa.Column(name, sa.Numeric(14, 2), nullable=nullable)


def at(name: str, *, nullable: bool = False) -> sa.Column[datetime]:
    return sa.Column(name, sa.DateTime(timezone=True), nullable=nullable)


def check(table: str, name: str, expression: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(expression, name=op.f(f"ck_{table}_{name}"))


def loans() -> None:
    op.create_table(
        "loan_settings",
        *base(),
        sa.Column("advance_bps_of_monthly", sa.BigInteger(), nullable=False),
        sa.Column("loan_bps_of_monthly", sa.BigInteger(), nullable=False),
        sa.Column("max_months", sa.BigInteger(), nullable=False),
        sa.Column("benchmark_bps", sa.BigInteger(), nullable=False),
        money("perquisite_exempt_below"),
        sa.Column("benchmark_note", sa.Text(), nullable=False),
        *stamps(),
        *company_keys("loan_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_loan_settings_tenant_id")),
        check("loan_settings", "advance", "advance_bps_of_monthly BETWEEN 0 AND 100000"),
        check("loan_settings", "loan", "loan_bps_of_monthly BETWEEN 0 AND 1200000"),
        check("loan_settings", "months", "max_months BETWEEN 1 AND 120"),
        check("loan_settings", "benchmark", "benchmark_bps BETWEEN 0 AND 10000"),
        check("loan_settings", "exempt", "perquisite_exempt_below >= 0"),
    )
    company_table("loan_settings")
    op.create_table(
        "loans",
        *base(),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        money("amount"),
        money("emi"),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'requested'"), nullable=False),
        at("requested_at"),
        sa.Column("requested_by_id", sa.Uuid(), nullable=True),
        at("decided_at", nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
        sa.Column("taken_on", sa.Date(), nullable=True),
        at("closed_at", nullable=True),
        *stamps(),
        *company_keys("loans", account=False),
        member_key("loans"),
        account_key("loans", "requested_by_id"),
        account_key("loans", "decided_by_id"),
        check("loans", "kind", "kind IN ('loan', 'advance')"),
        check(
            "loans",
            "status",
            "status IN ('requested', 'active', 'paused', 'rejected', 'cancelled', 'closed')",
        ),
        check("loans", "amount", "amount > 0"),
        check("loans", "emi", "emi > 0 AND emi <= amount"),
        check(
            "loans",
            "taken",
            "(status IN ('active', 'paused', 'closed')) = (taken_on IS NOT NULL)",
        ),
        check("loans", "closed", "(status = 'closed') = (closed_at IS NOT NULL)"),
    )
    op.create_index(
        "uq_loans_open_kind",
        "loans",
        ["tenant_id", "staff_member_id", "kind"],
        unique=True,
        postgresql_where=sa.text(f"status IN ({LIVE})"),
    )
    op.create_index("ix_loans_tenant_id_status", "loans", ["tenant_id", "status"])
    company_table("loans")
    op.create_table(
        "loan_events",
        *base(),
        sa.Column("loan_id", sa.Uuid(), nullable=False),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        at("occurred_at"),
        *stamps(),
        *company_keys("loan_events", account=False),
        own_key("loan_events", "loan_id", "loans"),
        account_key("loan_events", "actor_id"),
        check(
            "loan_events",
            "action",
            "action IN ('requested', 'approved', 'rejected', 'paused', 'resumed',"
            " 'cancelled', 'closed')",
        ),
    )
    op.create_index("ix_loan_events_tenant_id_loan_id", "loan_events", ["tenant_id", "loan_id"])
    company_table("loan_events", access="append")
    op.create_table(
        "loan_recoveries",
        *base(),
        sa.Column("loan_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("period", sa.Text(), nullable=False),
        money("amount"),
        sa.Column("run_id", sa.Uuid(), nullable=True),
        at("recovered_at"),
        *stamps(),
        *company_keys("loan_recoveries", account=False),
        own_key("loan_recoveries", "loan_id", "loans"),
        member_key("loan_recoveries"),
        sa.UniqueConstraint(
            "tenant_id",
            "loan_id",
            "period",
            name=op.f("uq_loan_recoveries_tenant_id_loan_id_period"),
        ),
        check("loan_recoveries", "period", "period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'"),
        check("loan_recoveries", "amount", "amount > 0"),
    )
    op.create_index(
        "ix_loan_recoveries_tenant_id_period", "loan_recoveries", ["tenant_id", "period"]
    )
    company_table("loan_recoveries", access="append")


def petty_cash() -> None:
    op.create_table(
        "petty_boxes",
        *base(),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("custodian_staff_id", sa.Uuid(), nullable=False),
        money("float_amount"),
        money("entry_limit"),
        sa.Column("count_every_days", sa.BigInteger(), nullable=False),
        sa.Column("next_voucher", sa.BigInteger(), server_default=sa.text("1"), nullable=False),
        at("retired_at", nullable=True),
        *stamps(),
        *company_keys("petty_boxes", account=False),
        member_key("petty_boxes", "custodian_staff_id"),
        check("petty_boxes", "name", "length(name) BETWEEN 1 AND 80"),
        check("petty_boxes", "float", "float_amount >= 0"),
        check("petty_boxes", "limit", "entry_limit > 0"),
        check("petty_boxes", "count_every", "count_every_days BETWEEN 1 AND 90"),
    )
    op.create_index(
        "uq_petty_boxes_tenant_id_lower_name",
        "petty_boxes",
        ["tenant_id", sa.text("lower(name)")],
        unique=True,
        postgresql_where=sa.text("retired_at IS NULL"),
    )
    company_table("petty_boxes")
    op.create_table(
        "petty_entries",
        *base(),
        sa.Column("box_id", sa.Uuid(), nullable=False),
        sa.Column("voucher", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("what", sa.Text(), nullable=False),
        sa.Column("party", sa.Text(), nullable=True),
        money("amount"),
        sa.Column("occurred_on", sa.Date(), nullable=False),
        sa.Column("receipt", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("recorded_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("petty_entries", account=False),
        own_key("petty_entries", "box_id", "petty_boxes"),
        account_key("petty_entries", "recorded_by_id"),
        sa.UniqueConstraint(
            "tenant_id", "box_id", "voucher", name=op.f("uq_petty_entries_tenant_id_box_id_voucher")
        ),
        check("petty_entries", "kind", "kind IN ('credit', 'debit')"),
        check("petty_entries", "amount", "amount > 0"),
        check("petty_entries", "what", "length(what) BETWEEN 1 AND 200"),
    )
    company_table("petty_entries", access="append")
    op.create_table(
        "petty_counts",
        *base(),
        sa.Column("box_id", sa.Uuid(), nullable=False),
        money("counted"),
        money("expected"),
        money("variance"),
        sa.Column("counted_by_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        at("counted_at"),
        *stamps(),
        *company_keys("petty_counts", account=False),
        own_key("petty_counts", "box_id", "petty_boxes"),
        account_key("petty_counts", "counted_by_id"),
        check("petty_counts", "counted", "counted >= 0"),
        check("petty_counts", "variance", "variance = counted - expected"),
    )
    op.create_index(
        "ix_petty_counts_tenant_id_box_id_counted_at",
        "petty_counts",
        ["tenant_id", "box_id", "counted_at"],
    )
    company_table("petty_counts", access="append")


def recruitment() -> None:
    op.create_table(
        "recruit_openings",
        *base(),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("department_id", sa.Uuid(), nullable=True),
        sa.Column("seats", sa.BigInteger(), nullable=False),
        sa.Column("employment_type", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("requested_by_id", sa.Uuid(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'open'"), nullable=False),
        at("opened_at"),
        at("closed_at", nullable=True),
        *stamps(),
        *company_keys("recruit_openings", account=False),
        own_key("recruit_openings", "department_id", "departments"),
        account_key("recruit_openings", "requested_by_id"),
        check("recruit_openings", "title", "length(title) BETWEEN 1 AND 120"),
        check("recruit_openings", "seats", "seats BETWEEN 1 AND 50"),
        check(
            "recruit_openings",
            "type",
            "employment_type IN ('full_time', 'part_time', 'contract', 'intern')",
        ),
        check("recruit_openings", "status", "status IN ('open', 'closed')"),
        check("recruit_openings", "closed", "(status = 'closed') = (closed_at IS NOT NULL)"),
    )
    company_table("recruit_openings")
    op.create_table(
        "recruit_candidates",
        *base(),
        sa.Column("opening_id", sa.Uuid(), nullable=False),
        sa.Column("full_name", sa.Text(), nullable=False),
        sa.Column("experience_years", sa.Numeric(4, 1), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("stage", sa.Text(), server_default=sa.text("'applied'"), nullable=False),
        sa.Column("rejected_reason", sa.Text(), nullable=True),
        sa.Column("staff_member_id", sa.Uuid(), nullable=True),
        at("applied_at"),
        at("joined_at", nullable=True),
        *stamps(),
        *company_keys("recruit_candidates", account=False),
        own_key("recruit_candidates", "opening_id", "recruit_openings"),
        member_key("recruit_candidates"),
        check("recruit_candidates", "stage", f"stage IN ({STAGES})"),
        check("recruit_candidates", "name", "length(full_name) BETWEEN 1 AND 120"),
        check("recruit_candidates", "experience", "experience_years BETWEEN 0 AND 60"),
        check("recruit_candidates", "joined", "(stage = 'joined') = (staff_member_id IS NOT NULL)"),
        check(
            "recruit_candidates", "rejected", "(stage = 'rejected') = (rejected_reason IS NOT NULL)"
        ),
    )
    op.create_index(
        "uq_recruit_candidates_staff_member_id",
        "recruit_candidates",
        ["tenant_id", "staff_member_id"],
        unique=True,
        postgresql_where=sa.text("staff_member_id IS NOT NULL"),
    )
    op.create_index(
        "ix_recruit_candidates_tenant_id_opening_id",
        "recruit_candidates",
        ["tenant_id", "opening_id"],
    )
    company_table("recruit_candidates")
    op.create_table(
        "recruit_events",
        *base(),
        sa.Column("candidate_id", sa.Uuid(), nullable=False),
        sa.Column("from_stage", sa.Text(), nullable=True),
        sa.Column("to_stage", sa.Text(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        at("occurred_at"),
        *stamps(),
        *company_keys("recruit_events", account=False),
        own_key("recruit_events", "candidate_id", "recruit_candidates"),
        account_key("recruit_events", "actor_id"),
        check("recruit_events", "to_stage", f"to_stage IN ({STAGES})"),
    )
    op.create_index(
        "ix_recruit_events_tenant_id_candidate_id", "recruit_events", ["tenant_id", "candidate_id"]
    )
    company_table("recruit_events", access="append")


def upgrade() -> None:
    loans()
    petty_cash()
    recruitment()
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in TABLES:
        op.drop_table(table)
