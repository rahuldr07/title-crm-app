from importlib import import_module
from uuid import UUID

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    create_definer,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0033"
down_revision = "0034"
branch_labels = None
depends_on = None

EVERYONE = ("staff", "lead", "admin")
CAPABILITIES = (
    ("privacy.request", "File data requests about yourself and follow them", EVERYONE),
    (
        "privacy.requests.manage",
        "Process data requests for everyone and set how long records are kept",
        ("admin",),
    ),
)
KINDS = (
    "'security_events', 'audit_log', 'auth_emails', 'login_challenges', 'account_links',"
    " 'notifications', 'inbound_email'"
)
REQUEST_KINDS = "'access', 'correction', 'erasure'"
STATUSES = "'open', 'completed', 'refused', 'cancelled'"
DEFAULTS_SIGNATURE = "install_privacy_defaults(uuid)"
DEFAULTS = """
CREATE FUNCTION install_privacy_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.schedules (id, tenant_id, job, local_time, days, time_zone, next_run_at)
  VALUES (gen_random_uuid(), p_tenant, 'privacy.run_retention', '02:30', 127, 'Asia/Kolkata',
    now() + interval '1 day')
  ON CONFLICT DO NOTHING;
END
$$
"""
PURGE_SIGNATURE = "purge_logs(text, timestamptz, integer)"
PURGE = """
CREATE FUNCTION purge_logs(p_kind text, p_before timestamptz, p_limit integer) RETURNS integer
{header}
AS $$
DECLARE
  tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  removed integer;
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'tenant' OR tenant IS NULL THEN
    RAISE EXCEPTION 'purge_logs runs only inside a company' USING ERRCODE = '42501';
  END IF;
  IF p_before > now() - interval '396 days' THEN
    RAISE EXCEPTION 'logs are kept for at least 13 months' USING ERRCODE = '42501';
  END IF;
  IF p_limit < 1 OR p_limit > 10000 THEN
    RAISE EXCEPTION 'a batch is 1 to 10000 rows' USING ERRCODE = '22023';
  END IF;
  IF p_kind = 'security_events' THEN
    WITH gone AS (
      DELETE FROM public.security_events WHERE id IN (
        SELECT id FROM public.security_events
         WHERE tenant_id = tenant AND created_at < p_before
         ORDER BY created_at, id LIMIT p_limit
      ) RETURNING 1
    ) SELECT count(*) INTO removed FROM gone;
  ELSIF p_kind = 'audit_log' THEN
    WITH gone AS (
      DELETE FROM public.audit_log WHERE (id, at) IN (
        SELECT id, at FROM public.audit_log
         WHERE tenant_id = tenant AND at < p_before
         ORDER BY at, id LIMIT p_limit
      ) RETURNING 1
    ) SELECT count(*) INTO removed FROM gone;
  ELSE
    RAISE EXCEPTION 'purge_logs does not keep %', p_kind USING ERRCODE = '22023';
  END IF;
  RETURN removed;
END
$$
"""
WORKFLOW = "  PERFORM public.install_workflow_defaults(p_id);\n"
SLA = "  PERFORM public.install_sla_defaults(p_id);\n"
STAFF = "  PERFORM public.install_staff_defaults(p_id);\n"
PRIVACY = "  PERFORM public.install_privacy_defaults(p_id);\n"
NOTIFY = "  PERFORM public.install_notification_defaults(p_id);\n"


def legacy_provision(extra: str) -> str:
    return import_module("migrations.versions.0016_clients_rates_and_sla").provision(extra)


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def base() -> list[sa.Column[UUID]]:
    return [
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
    ]


def upgrade() -> None:
    op.create_table(
        "retention_settings",
        *base(),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("keep_days", sa.BigInteger(), nullable=False),
        *stamps(),
        *company_keys("retention_settings", account=False),
        sa.UniqueConstraint("tenant_id", "kind", name=op.f("uq_retention_settings_tenant_id_kind")),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_retention_settings_kind")),
        sa.CheckConstraint(
            "keep_days BETWEEN 1 AND 3650", name=op.f("ck_retention_settings_keep_days")
        ),
        sa.CheckConstraint(
            "kind NOT IN ('security_events', 'audit_log') OR keep_days >= 397",
            name=op.f("ck_retention_settings_log_floor"),
        ),
    )
    company_table("retention_settings")
    op.create_table(
        "retention_runs",
        *base(),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("counts", postgresql.JSONB(), nullable=False),
        sa.Column("batches", sa.BigInteger(), nullable=False),
        sa.Column("truncated", sa.Boolean(), nullable=False),
        *stamps(),
        *company_keys("retention_runs", account=False),
    )
    op.create_index(
        "ix_retention_runs_tenant_id_started_at", "retention_runs", ["tenant_id", "started_at"]
    )
    enable_tenant_rls("retention_runs")
    grant_app("retention_runs", "append")
    op.create_table(
        "data_requests",
        *base(),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("subject_account_id", sa.Uuid(), nullable=True),
        sa.Column("subject_staff_member_id", sa.Uuid(), nullable=True),
        sa.Column("requested_by_id", sa.Uuid(), nullable=False),
        sa.Column("filed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("changes", postgresql.JSONB(), nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
        sa.Column("result", postgresql.JSONB(), nullable=True),
        *stamps(),
        *company_keys("data_requests", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "subject_staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
            name=op.f("fk_data_requests_tenant_id_subject_staff_member_id_staff_members"),
        ),
        account_key("data_requests", "subject_account_id"),
        account_key("data_requests", "requested_by_id"),
        account_key("data_requests", "decided_by_id"),
        sa.CheckConstraint(f"kind IN ({REQUEST_KINDS})", name=op.f("ck_data_requests_kind")),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_data_requests_status")),
        sa.CheckConstraint(
            "subject_account_id IS NOT NULL OR subject_staff_member_id IS NOT NULL",
            name=op.f("ck_data_requests_subject"),
        ),
        sa.CheckConstraint(
            "(kind = 'correction') = (changes IS NOT NULL)", name=op.f("ck_data_requests_changes")
        ),
        sa.CheckConstraint(
            "(status IN ('completed', 'refused')) = (decided_at IS NOT NULL)",
            name=op.f("ck_data_requests_decided_at"),
        ),
    )
    op.create_index(
        "ix_data_requests_tenant_id_status_filed_at",
        "data_requests",
        ["tenant_id", "status", "filed_at"],
    )
    op.create_index(
        "ix_data_requests_tenant_id_requested_by_id",
        "data_requests",
        ["tenant_id", "requested_by_id"],
    )
    company_table("data_requests")
    create_definer(PURGE_SIGNATURE, PURGE, anonymous_only=False)
    op.execute(DEFAULTS)
    op.execute(f"REVOKE ALL ON FUNCTION {DEFAULTS_SIGNATURE} FROM PUBLIC")
    op.execute("SELECT install_privacy_defaults(t.id) FROM tenants t")
    op.execute(legacy_provision(WORKFLOW + SLA + STAFF + NOTIFY + PRIVACY))
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.execute(legacy_provision(WORKFLOW + SLA + STAFF + NOTIFY))
    op.execute("DELETE FROM schedules WHERE job = 'privacy.run_retention'")
    op.execute(f"DROP FUNCTION {DEFAULTS_SIGNATURE}")
    op.execute(f"DROP FUNCTION {PURGE_SIGNATURE}")
    for table in ("data_requests", "retention_runs", "retention_settings"):
        op.drop_table(table)
