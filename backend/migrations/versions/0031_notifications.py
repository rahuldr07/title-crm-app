from importlib import import_module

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

revision = "0031"
down_revision = "0030"
branch_labels = None
depends_on = None

EVERYONE = ("admin", "lead", "staff")
CAPABILITIES = (("notifications.own", "See and manage your own notifications", EVERYONE),)
KINDS = "'link_check_failed', 'order_breached', 'lead_follow_up'"
DEFAULTS_SIGNATURE = "install_notification_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_notification_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.schedules (id, tenant_id, job, local_time, days, time_zone, next_run_at)
    SELECT gen_random_uuid(), p_tenant, d.job, d.at, 127,
           coalesce((SELECT staff_tz FROM public.company_settings WHERE tenant_id = p_tenant),
                    'Asia/Kolkata'), now() + interval '1 day'
      FROM (VALUES
        ('notifications.announce_follow_ups', TIME '08:00'),
        ('notifications.announce_breaches', TIME '08:30')
      ) AS d(job, at)
  ON CONFLICT DO NOTHING;
END
$$
"""
BEFORE = (
    "  PERFORM public.install_workflow_defaults(p_id);\n"
    "  PERFORM public.install_sla_defaults(p_id);\n"
    "  PERFORM public.install_staff_defaults(p_id);\n"
)
AFTER = BEFORE + "  PERFORM public.install_notification_defaults(p_id);\n"


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def account_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "account_id"],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_account_id_accounts"),
    )


def kind_check(table: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f(f"ck_{table}_kind"))


def upgrade() -> None:
    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("title", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("link", sa.Text(), nullable=True),
        sa.Column("dedupe_key", sa.Text(), nullable=True),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("notifications", account=False),
        account_key("notifications"),
        sa.UniqueConstraint(
            "tenant_id",
            "account_id",
            "dedupe_key",
            name=op.f("uq_notifications_tenant_id_account_id_dedupe_key"),
        ),
        kind_check("notifications"),
    )
    op.create_index(
        "ix_notifications_tenant_id_account_id_created_at",
        "notifications",
        ["tenant_id", "account_id", "created_at"],
    )
    op.create_index(
        "ix_notifications_tenant_id_account_id_unread",
        "notifications",
        ["tenant_id", "account_id"],
        postgresql_where=sa.text("read_at IS NULL"),
    )
    enable_tenant_rls("notifications")
    grant_app("notifications", "crud")
    op.create_table(
        "notification_preferences",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("in_app", sa.Boolean(), nullable=False),
        sa.Column("email", sa.Boolean(), nullable=False),
        *stamps(),
        *company_keys("notification_preferences", account=False),
        account_key("notification_preferences"),
        sa.UniqueConstraint(
            "tenant_id",
            "account_id",
            "kind",
            name=op.f("uq_notification_preferences_tenant_id_account_id_kind"),
        ),
        kind_check("notification_preferences"),
    )
    company_table("notification_preferences")
    op.create_table(
        "outgoing_emails",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("to_address", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("dedupe_key", sa.Text(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("provider_id", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("outgoing_emails", account=False),
        account_key("outgoing_emails"),
        sa.UniqueConstraint(
            "tenant_id",
            "account_id",
            "dedupe_key",
            name=op.f("uq_outgoing_emails_tenant_id_account_id_dedupe_key"),
        ),
        kind_check("outgoing_emails"),
    )
    enable_tenant_rls("outgoing_emails")
    grant_app("outgoing_emails", "crud")
    add_capabilities(*CAPABILITIES)
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_notification_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(AFTER))


def downgrade() -> None:
    op.execute(legacy_provision(BEFORE))
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    op.execute("DELETE FROM schedules WHERE job LIKE 'notifications.%'")
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("outgoing_emails")
    op.drop_table("notification_preferences")
    op.drop_table("notifications")
