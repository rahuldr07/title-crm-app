import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0026"
down_revision = "0025"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    ("leads.view", "See leads, their contacts and activity", ADMIN),
    ("leads.manage", "Create, change, import, win and lose leads", ADMIN),
)
STATUSES = "'new', 'contacted', 'interested', 'not_now', 'won', 'lost'"
KINDS = "'call', 'email', 'meeting', 'note'"


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def lead_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "lead_id"],
        ["leads.tenant_id", "leads.id"],
        name=op.f(f"fk_{table}_tenant_id_lead_id_leads"),
    )


def upgrade() -> None:
    op.create_table(
        "leads",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("company_name", sa.Text(), nullable=False),
        sa.Column("location_note", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'new'"), nullable=False),
        sa.Column("owner_id", sa.Uuid(), nullable=True),
        sa.Column("expected_value", sa.Numeric(14, 2), nullable=True),
        sa.Column("next_follow_up_on", sa.Date(), nullable=True),
        sa.Column("flagged", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("lost_reason", sa.Text(), nullable=True),
        sa.Column("won_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("leads", account=False),
        account_key("leads", "owner_id"),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_leads_status")),
        sa.CheckConstraint(
            "expected_value IS NULL OR expected_value >= 0", name=op.f("ck_leads_expected_value")
        ),
        sa.CheckConstraint(
            "(status = 'lost') = (lost_reason IS NOT NULL)", name=op.f("ck_leads_lost_has_reason")
        ),
        sa.CheckConstraint("(status = 'won') = (won_at IS NOT NULL)", name=op.f("ck_leads_won_at")),
    )
    op.create_index("ix_leads_tenant_id_status", "leads", ["tenant_id", "status"])
    company_table("leads")
    op.create_table(
        "lead_contacts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("lead_id", sa.Uuid(), nullable=False),
        sa.Column("full_name", sa.Text(), nullable=True),
        sa.Column("email", sa.Text(), nullable=True),
        sa.Column("phone", sa.Text(), nullable=True),
        sa.Column("role", sa.Text(), nullable=True),
        sa.Column("is_main", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("lead_contacts", account=False),
        lead_key("lead_contacts"),
        sa.CheckConstraint(
            "full_name IS NOT NULL OR email IS NOT NULL", name=op.f("ck_lead_contacts_reachable")
        ),
    )
    op.create_index("ix_lead_contacts_tenant_id_lead_id", "lead_contacts", ["tenant_id", "lead_id"])
    company_table("lead_contacts")
    op.create_table(
        "lead_activities",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("lead_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("lead_activities", account=False),
        lead_key("lead_activities"),
        account_key("lead_activities", "created_by_id"),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_lead_activities_kind")),
    )
    op.create_index(
        "ix_lead_activities_tenant_id_lead_id_occurred_at",
        "lead_activities",
        ["tenant_id", "lead_id", "occurred_at"],
    )
    enable_tenant_rls("lead_activities")
    grant_app("lead_activities", "append")
    op.create_table(
        "lead_conversions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("lead_id", sa.Uuid(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        *stamps(),
        *company_keys("lead_conversions", account=False),
        lead_key("lead_conversions"),
        sa.ForeignKeyConstraint(
            ["tenant_id", "client_id"],
            ["clients.tenant_id", "clients.id"],
            name=op.f("fk_lead_conversions_tenant_id_client_id_clients"),
        ),
        sa.UniqueConstraint(
            "tenant_id", "lead_id", name=op.f("uq_lead_conversions_tenant_id_lead_id")
        ),
        sa.UniqueConstraint(
            "tenant_id", "client_id", name=op.f("uq_lead_conversions_tenant_id_client_id")
        ),
    )
    company_table("lead_conversions", access="append")
    op.create_table(
        "lead_settings",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("stale_warn_days", sa.BigInteger(), server_default=sa.text("14"), nullable=False),
        sa.Column("stale_bad_days", sa.BigInteger(), server_default=sa.text("30"), nullable=False),
        *stamps(),
        *company_keys("lead_settings", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_lead_settings_tenant_id")),
        sa.CheckConstraint(
            "stale_warn_days >= 1 AND stale_bad_days > stale_warn_days",
            name=op.f("ck_lead_settings_thresholds"),
        ),
    )
    company_table("lead_settings")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("lead_settings")
    op.drop_table("lead_conversions")
    op.drop_table("lead_activities")
    op.drop_table("lead_contacts")
    op.drop_table("leads")
