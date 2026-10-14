from importlib import import_module

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    create_definer,
    remove_capabilities,
    stamps,
)

revision = "0035"
down_revision = "0036"
branch_labels = None
depends_on = None

CAPABILITIES = (
    (
        "auth.support_access.manage",
        "Let platform support sign in as someone in this company for a limited time",
        ("admin",),
    ),
    (
        "platform.impersonate",
        "Start a support session as a person in another company (platform staff only)",
        (),
    ),
)
OLD_KINDS = "'link_check_failed', 'order_breached', 'lead_follow_up'"
NEW_KINDS = f"{OLD_KINDS}, 'security_alert'"
KIND_TABLES = ("notifications", "notification_preferences", "outgoing_emails")
SESSION_SIGNATURE = "session_by_token(bytea)"
START_SIGNATURE = "start_impersonation(uuid, uuid, bytea, text, integer, inet, text, text)"
END_SIGNATURE = "end_impersonation(uuid)"
DEFAULTS_SIGNATURE = "install_notification_defaults(uuid)"
SESSION = """
CREATE FUNCTION session_by_token(p_hash bytea)
RETURNS TABLE (
  session_id uuid, tenant_id uuid, account_id uuid, created_at timestamptz,
  last_seen_at timestamptz, expires_at timestamptz, step_up_at timestamptz, method text,
  second_factor_required boolean, impersonation jsonb
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT s.id, s.tenant_id, s.account_id, s.created_at, s.last_seen_at,
      s.expires_at, s.step_up_at, s.method,
      coalesce(p.second_factor_required, false) OR t.is_platform, s.impersonation
    FROM public.account_sessions s
    JOIN public.accounts a ON a.tenant_id = s.tenant_id AND a.id = s.account_id
    JOIN public.tenants t ON t.id = s.tenant_id
    LEFT JOIN public.sign_in_policies p ON p.tenant_id = s.tenant_id
    WHERE s.token_hash = p_hash AND s.revoked_at IS NULL
      AND a.status = 'active' AND t.status = 'active'
      AND (s.impersonation IS NULL OR EXISTS (
        SELECT 1 FROM public.accounts staff
        WHERE staff.tenant_id = (s.impersonation ->> 'tenant')::uuid
          AND staff.id = (s.impersonation ->> 'by')::uuid AND staff.status = 'active'));
END
$$
"""
START = """
CREATE FUNCTION start_impersonation(
  p_tenant uuid, p_account uuid, p_hash bytea, p_reason text, p_minutes integer,
  p_ip inet, p_device text, p_agent text
) RETURNS TABLE (session_id uuid, expires_at timestamptz)
{header}
AS $$
DECLARE
  v_home uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  v_staff uuid := nullif(current_setting('app.user_id', true), '')::uuid;
  v_request text := nullif(current_setting('app.request_id', true), '');
  v_name text;
  v_grant timestamptz;
  v_until timestamptz;
  v_id uuid := gen_random_uuid();
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'tenant'
     OR NOT EXISTS (SELECT 1 FROM public.tenants WHERE id = v_home AND is_platform) THEN
    RAISE EXCEPTION 'only platform staff can start a support session' USING ERRCODE = '42501';
  END IF;
  SELECT a.name INTO v_name FROM public.accounts a
    WHERE a.tenant_id = v_home AND a.id = v_staff AND a.status = 'active';
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.effective_capabilities
    WHERE tenant_id = v_home AND account_id = v_staff AND capability = 'platform.impersonate'
  ) THEN
    RAISE EXCEPTION 'this person may not start a support session' USING ERRCODE = '42501';
  END IF;
  IF p_minutes IS NULL OR p_minutes NOT BETWEEN 1 AND 60 OR length(trim(p_reason)) < 10 THEN
    RAISE EXCEPTION 'a support session needs a reason and up to 60 minutes'
      USING ERRCODE = '22023';
  END IF;
  SELECT max(g.expires_at) INTO v_grant FROM public.support_access_grants g
    WHERE g.tenant_id = p_tenant AND g.revoked_at IS NULL AND g.expires_at > now();
  IF v_grant IS NULL OR p_tenant = v_home OR NOT EXISTS (
    SELECT 1 FROM public.accounts a JOIN public.tenants t ON t.id = a.tenant_id
    WHERE a.tenant_id = p_tenant AND a.id = p_account AND a.status = 'active'
      AND t.status = 'active' AND NOT t.is_platform
  ) THEN
    RETURN;
  END IF;
  v_until := least(now() + make_interval(mins => p_minutes), v_grant);
  UPDATE public.account_sessions SET revoked_at = now(), revoked_reason = 'replaced',
      updated_at = now()
    WHERE revoked_at IS NULL AND impersonation ->> 'by' = v_staff::text;
  INSERT INTO public.account_sessions
    (id, tenant_id, account_id, token_hash, method, last_seen_at, expires_at, user_agent,
     ip_address, device, impersonation)
  VALUES (v_id, p_tenant, p_account, p_hash, 'impersonation', now(), v_until, p_agent,
    p_ip, p_device, jsonb_build_object('by', v_staff, 'tenant', v_home, 'name', v_name,
      'reason', p_reason));
  INSERT INTO public.security_events
    (id, tenant_id, account_id, kind, detail, ip_address, device, session_id, request_id)
  VALUES
    (gen_random_uuid(), p_tenant, p_account, 'impersonation.started',
     jsonb_build_object('by', v_staff, 'by_tenant', v_home, 'by_name', v_name,
       'reason', p_reason, 'until', v_until), p_ip, p_device, v_id, v_request),
    (gen_random_uuid(), v_home, v_staff, 'impersonation.started',
     jsonb_build_object('tenant', p_tenant, 'account', p_account, 'reason', p_reason,
       'until', v_until), p_ip, p_device, v_id, v_request);
  RETURN QUERY SELECT v_id, v_until;
END
$$
"""
END = """
CREATE FUNCTION end_impersonation(p_session uuid) RETURNS boolean
{header}
AS $$
DECLARE
  v_tenant uuid := nullif(current_setting('app.tenant_id', true), '')::uuid;
  v_request text := nullif(current_setting('app.request_id', true), '');
  v_account uuid;
  v_by jsonb;
BEGIN
  IF current_setting('app.scope', true) IS DISTINCT FROM 'tenant' THEN
    RAISE EXCEPTION 'end_impersonation runs only in a company' USING ERRCODE = '42501';
  END IF;
  UPDATE public.account_sessions SET revoked_at = now(), revoked_reason = 'signed_out',
      updated_at = now()
    WHERE id = p_session AND tenant_id = v_tenant AND impersonation IS NOT NULL
      AND revoked_at IS NULL
    RETURNING account_id, impersonation INTO v_account, v_by;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  INSERT INTO public.security_events
    (id, tenant_id, account_id, kind, detail, session_id, request_id)
  VALUES
    (gen_random_uuid(), v_tenant, v_account, 'impersonation.ended',
     jsonb_build_object('by', v_by -> 'by', 'by_tenant', v_by -> 'tenant'), p_session, v_request),
    (gen_random_uuid(), (v_by ->> 'tenant')::uuid, (v_by ->> 'by')::uuid, 'impersonation.ended',
     jsonb_build_object('tenant', v_tenant, 'account', v_account), p_session, v_request);
  RETURN true;
END
$$
"""
DEFAULTS = """
CREATE OR REPLACE FUNCTION install_notification_defaults(p_tenant uuid) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  INSERT INTO public.schedules (id, tenant_id, job, local_time, days, time_zone, next_run_at)
    SELECT gen_random_uuid(), p_tenant, d.job, d.at, 127,
           coalesce((SELECT staff_tz FROM public.company_settings WHERE tenant_id = p_tenant),
                    'Asia/Kolkata'), now() + interval '1 day'
      FROM (VALUES
        ('notifications.announce_follow_ups', TIME '08:00'),
        ('notifications.announce_breaches', TIME '08:30'),
        ('notifications.sweep_security', TIME '02:30')
      ) AS d(job, at)
  ON CONFLICT DO NOTHING;
END
$$
"""
AUDIT_ROW = """
CREATE OR REPLACE FUNCTION audit_row() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  skip text[] := coalesce(tg_argv[1:], '{}');
  before jsonb := CASE WHEN tg_op <> 'INSERT' THEN to_jsonb(old) END;
  after jsonb := CASE WHEN tg_op <> 'DELETE' THEN to_jsonb(new) END;
  subject jsonb := coalesce(after, before);
  hidden text[];
BEGIN
  IF tg_op = 'UPDATE' AND before = after THEN
    RETURN NULL;
  END IF;
  SELECT array_agg(name ORDER BY name) INTO hidden
  FROM unnest(skip) AS name
  WHERE coalesce(before -> name, 'null') IS DISTINCT FROM coalesce(after -> name, 'null');
  INSERT INTO public.audit_log (
    tenant_id, table_name, row_id, operation, old_values, new_values, redacted_changes,
    actor_id, request_id, command, reason, impersonator_id
  ) VALUES (
    (subject ->> tg_argv[0])::uuid,
    tg_table_name,
    (subject ->> 'id')::uuid,
    tg_op,
    before - skip,
    after - skip,
    hidden,
    nullif(current_setting('app.user_id', true), '')::uuid,
    nullif(current_setting('app.request_id', true), ''),
    nullif(current_setting('app.command', true), ''),
    nullif(current_setting('app.reason', true), ''),
    nullif(current_setting('app.impersonator', true), '')::uuid
  );
  RETURN NULL;
END
$$
"""


def previous_session() -> str:
    return import_module("migrations.versions.0013_sign_in_policies").SESSION


def kinds(values: str) -> None:
    for table in KIND_TABLES:
        op.drop_constraint(op.f(f"ck_{table}_kind"), table, type_="check")
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_kind CHECK (kind IN ({values}))")


def upgrade() -> None:
    op.add_column(
        "tenants",
        sa.Column("is_platform", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.create_index(
        "uq_tenants_is_platform",
        "tenants",
        ["is_platform"],
        unique=True,
        postgresql_where=sa.text("is_platform"),
    )
    op.add_column(
        "account_sessions",
        sa.Column("impersonation", postgresql.JSONB(), nullable=True),
    )
    op.create_check_constraint(
        op.f("ck_account_sessions_impersonation"),
        "account_sessions",
        "impersonation IS NULL OR method = 'impersonation'",
    )
    op.add_column("audit_log", sa.Column("impersonator_id", sa.Uuid(), nullable=True))
    op.execute(AUDIT_ROW)
    op.create_table(
        "support_access_grants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("granted_by", sa.Uuid(), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_by", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("support_access_grants", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "granted_by"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_support_access_grants_tenant_id_granted_by_accounts"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "revoked_by"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_support_access_grants_tenant_id_revoked_by_accounts"),
        ),
        sa.CheckConstraint(
            "(revoked_at IS NULL) = (revoked_by IS NULL)",
            name=op.f("ck_support_access_grants_revocation"),
        ),
    )
    company_table("support_access_grants")
    add_capabilities(CAPABILITIES[0], passkey=True)
    add_capabilities(CAPABILITIES[1], passkey=True)
    kinds(NEW_KINDS)
    op.execute(DEFAULTS)
    op.execute("SELECT install_notification_defaults(t.id) FROM tenants t")
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, SESSION)
    create_definer(START_SIGNATURE, START, anonymous_only=False)
    create_definer(END_SIGNATURE, END, anonymous_only=False)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {END_SIGNATURE}")
    op.execute(f"DROP FUNCTION {START_SIGNATURE}")
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, previous_session())
    op.execute("DELETE FROM schedules WHERE job = 'notifications.sweep_security'")
    notifications = import_module("migrations.versions.0031_notifications")
    op.execute(notifications.DEFAULTS.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION"))
    for table in KIND_TABLES:
        found = sa.table(table, sa.column("kind"))
        op.execute(sa.delete(found).where(found.c.kind == "security_alert"))
    kinds(OLD_KINDS)
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("support_access_grants")
    baseline = import_module("migrations.versions.0001_baseline")
    op.execute(baseline.AUDIT_ROW.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION"))
    op.drop_column("audit_log", "impersonator_id")
    op.execute(sa.delete(sa.table("account_sessions")).where(sa.text("impersonation IS NOT NULL")))
    op.drop_constraint(op.f("ck_account_sessions_impersonation"), "account_sessions", type_="check")
    op.drop_column("account_sessions", "impersonation")
    op.drop_index("uq_tenants_is_platform", "tenants")
    op.drop_column("tenants", "is_platform")
