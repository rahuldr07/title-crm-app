from importlib import import_module

import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    create_definer,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0040"
down_revision = "0039"
branch_labels = None
depends_on = None

CAPABILITIES = (("company.export", "Export all of the company's data as a ZIP file", ("admin",)),)
STATUSES = "'queued', 'done', 'failed'"
LIMIT = 50 * 1024 * 1024
BYPASS = """BEGIN
  IF TG_OP = 'DELETE' THEN
    IF current_user IS DISTINCT FROM session_user
      AND current_setting('app.offboarding', true) IS NOT DISTINCT FROM OLD.tenant_id::text THEN
      RETURN OLD;
    END IF;
  END IF;
"""

SKIP_AUDIT = """BEGIN
  IF tg_op = 'DELETE' AND tg_table_name <> 'tenants'
    AND current_user IS DISTINCT FROM session_user
    AND current_setting('app.offboarding', true) IS NOT DISTINCT FROM (before ->> tg_argv[0]) THEN
    RETURN NULL;
  END IF;
"""

TENANTS_SIGNATURE = "platform_tenants(uuid)"
TENANTS = """
CREATE FUNCTION platform_tenants(p_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid, slug text, name text, status text, plan text, seats bigint, seats_used bigint,
  created_at timestamptz, last_activity_at timestamptz, retention_days bigint,
  suspended_at timestamptz, retention_ends_at timestamptz, deletion_state text,
  deletion_due_at timestamptz, deletion_marked_at timestamptz, deletion_confirmed_at timestamptz
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT t.id, t.slug, t.name, t.status, t.plan, t.seats,
      (SELECT count(*) FROM public.accounts a
        WHERE a.tenant_id = t.id AND a.status IN ('active', 'invited')),
      t.created_at,
      (SELECT max(s.last_seen_at) FROM public.account_sessions s WHERE s.tenant_id = t.id),
      t.retention_days,
      t.suspended_at,
      t.suspended_at + make_interval(days => t.retention_days::int),
      CASE
        WHEN t.deletion_confirmed_at IS NOT NULL THEN 'confirmed'
        WHEN t.deletion_marked_at IS NOT NULL THEN 'marked'
        WHEN t.deletion_due_at IS NOT NULL THEN 'due'
        ELSE 'none'
      END,
      t.deletion_due_at, t.deletion_marked_at, t.deletion_confirmed_at
    FROM public.tenants t
    WHERE p_id IS NULL OR t.id = p_id
    ORDER BY t.created_at, t.id;
END
$$
"""
STATUS_SIGNATURE = "platform_set_status(uuid, text)"
STATUS = """
CREATE OR REPLACE FUNCTION platform_set_status(p_tenant uuid, p_status text)
RETURNS TABLE (previous text, revoked bigint)
{header}
AS $$
DECLARE
  was text;
  confirmed timestamptz;
  ended bigint := 0;
BEGIN
{guard}
  IF p_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'a company is active or suspended' USING ERRCODE = '22023';
  END IF;
  SELECT t.status, t.deletion_confirmed_at INTO was, confirmed
    FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF was <> p_status THEN
    IF p_status = 'active' AND confirmed IS NOT NULL THEN
      RAISE EXCEPTION 'a company confirmed for deletion cannot be reactivated'
        USING ERRCODE = '23514';
    END IF;
    UPDATE public.tenants
      SET status = p_status,
          suspended_at = CASE WHEN p_status = 'suspended' THEN now() ELSE NULL END,
          deletion_due_at = NULL, deletion_marked_at = NULL, deletion_marked_by = NULL,
          deletion_export_id = NULL, updated_at = now()
      WHERE id = p_tenant;
    IF p_status = 'suspended' THEN
      WITH ended_sessions AS (
        UPDATE public.account_sessions s
          SET revoked_at = now(), revoked_reason = 'admin_revoked', updated_at = now()
          WHERE s.tenant_id = p_tenant AND s.revoked_at IS NULL
          RETURNING 1
      )
      SELECT count(*) INTO ended FROM ended_sessions;
    END IF;
  END IF;
  RETURN QUERY SELECT was, ended;
END
$$
"""
RETENTION_SIGNATURE = "platform_set_retention(uuid, bigint)"
RETENTION = """
CREATE FUNCTION platform_set_retention(p_tenant uuid, p_days bigint)
RETURNS TABLE (updated boolean)
{header}
AS $$
BEGIN
{guard}
  UPDATE public.tenants
    SET retention_days = p_days,
        deletion_due_at = CASE WHEN deletion_marked_at IS NULL THEN NULL ELSE deletion_due_at END,
        updated_at = now()
    WHERE id = p_tenant;
  RETURN QUERY SELECT FOUND;
END
$$
"""
MARK_SIGNATURE = "platform_mark_deletion(uuid, uuid)"
MARK = """
CREATE FUNCTION platform_mark_deletion(p_tenant uuid, p_by uuid)
RETURNS TABLE (outcome text)
{header}
AS $$
DECLARE
  cur public.tenants%ROWTYPE;
BEGIN
{guard}
  SELECT * INTO cur FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'missing'::text;
  ELSIF cur.is_platform THEN
    RETURN QUERY SELECT 'platform'::text;
  ELSIF cur.status <> 'suspended' THEN
    RETURN QUERY SELECT 'not_suspended'::text;
  ELSIF cur.deletion_marked_at IS NOT NULL THEN
    RETURN QUERY SELECT 'already'::text;
  ELSIF cur.suspended_at + make_interval(days => cur.retention_days::int) > now() THEN
    RETURN QUERY SELECT 'too_soon'::text;
  ELSE
    UPDATE public.tenants
      SET deletion_marked_at = now(), deletion_marked_by = p_by, updated_at = now()
      WHERE id = p_tenant;
    RETURN QUERY SELECT 'marked'::text;
  END IF;
END
$$
"""
UNMARK_SIGNATURE = "platform_unmark_deletion(uuid)"
UNMARK = """
CREATE FUNCTION platform_unmark_deletion(p_tenant uuid)
RETURNS TABLE (outcome text)
{header}
AS $$
DECLARE
  cur public.tenants%ROWTYPE;
BEGIN
{guard}
  SELECT * INTO cur FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'missing'::text;
  ELSIF cur.deletion_marked_at IS NULL THEN
    RETURN QUERY SELECT 'not_marked'::text;
  ELSIF cur.deletion_confirmed_at IS NOT NULL THEN
    RETURN QUERY SELECT 'confirmed'::text;
  ELSE
    UPDATE public.tenants
      SET deletion_marked_at = NULL, deletion_marked_by = NULL, updated_at = now()
      WHERE id = p_tenant;
    RETURN QUERY SELECT 'unmarked'::text;
  END IF;
END
$$
"""
CONFIRM_SIGNATURE = "platform_confirm_deletion(uuid, uuid, uuid)"
CONFIRM = """
CREATE FUNCTION platform_confirm_deletion(p_tenant uuid, p_by uuid, p_export uuid)
RETURNS TABLE (outcome text, export_sha256 text, export_bytes bigint)
{header}
AS $$
DECLARE
  cur public.tenants%ROWTYPE;
  export_hash text;
  export_size bigint;
  export_seen timestamptz;
BEGIN
{guard}
  SELECT * INTO cur FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'missing'::text, NULL::text, NULL::bigint;
    RETURN;
  END IF;
  IF cur.deletion_marked_at IS NULL OR cur.status <> 'suspended' THEN
    RETURN QUERY SELECT 'not_marked'::text, NULL::text, NULL::bigint;
    RETURN;
  END IF;
  IF cur.deletion_confirmed_at IS NOT NULL THEN
    RETURN QUERY SELECT 'already'::text, NULL::text, NULL::bigint;
    RETURN;
  END IF;
  IF cur.suspended_at + make_interval(days => cur.retention_days::int) > now() THEN
    RETURN QUERY SELECT 'too_soon'::text, NULL::text, NULL::bigint;
    RETURN;
  END IF;
  SELECT e.sha256, e.size_bytes, e.downloaded_at INTO export_hash, export_size, export_seen
    FROM public.company_exports e
    WHERE e.id = p_export AND e.tenant_id = p_tenant AND e.status = 'done'
      AND e.requested_by_platform_id IS NOT NULL
      AND e.expires_at > now() AND e.completed_at >= cur.suspended_at;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'no_export'::text, NULL::text, NULL::bigint;
    RETURN;
  END IF;
  IF export_seen IS NULL THEN
    RETURN QUERY SELECT 'not_downloaded'::text, NULL::text, NULL::bigint;
    RETURN;
  END IF;
  UPDATE public.tenants
    SET deletion_confirmed_at = now(), deletion_confirmed_by = p_by,
        deletion_export_id = p_export, updated_at = now()
    WHERE id = p_tenant;
  RETURN QUERY SELECT 'confirmed'::text, export_hash, export_size;
END
$$
"""
ERASE_SIGNATURE = "platform_erase_batch(uuid, text[], bigint)"
ERASE = """
CREATE FUNCTION platform_erase_batch(p_tenant uuid, p_order text[], p_limit bigint)
RETURNS TABLE (outcome text, deleted bigint, remaining boolean)
{header}
AS $$
DECLARE
  cur public.tenants%ROWTYPE;
  started timestamptz := clock_timestamp();
  listed record;
  removed bigint := 0;
  step bigint;
  left_over boolean := false;
  present boolean;
BEGIN
{guard}
  SELECT * INTO cur FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'missing'::text, 0::bigint, false;
    RETURN;
  END IF;
  IF cur.is_platform OR cur.status <> 'suspended' OR cur.deletion_marked_at IS NULL
    OR cur.deletion_confirmed_at IS NULL
    OR cur.suspended_at + make_interval(days => cur.retention_days::int) > now() THEN
    RETURN QUERY SELECT 'refused'::text, 0::bigint, true;
    RETURN;
  END IF;
  PERFORM set_config('app.offboarding', p_tenant::text, true);
  DELETE FROM procrastinate.procrastinate_jobs j
    WHERE j.status = 'todo' AND j.task_name <> 'tenants.delete_company'
      AND (j.args ->> 'tenant_id' = p_tenant::text OR j.args ->> 'company' = p_tenant::text);
  FOR listed IN
    SELECT c.relname::text AS name
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'public'
    JOIN pg_catalog.pg_attribute a
      ON a.attrelid = c.oid AND a.attname = 'tenant_id' AND NOT a.attisdropped
    LEFT JOIN unnest(p_order) WITH ORDINALITY AS o(name, ord) ON o.name = c.relname
    WHERE c.relkind = 'r' AND NOT c.relispartition AND c.relname NOT IN ('tenants', 'audit_log')
    ORDER BY o.ord NULLS LAST, c.relname
  LOOP
    IF clock_timestamp() - started > interval '15 seconds' THEN
      left_over := true;
      EXIT;
    END IF;
    BEGIN
      EXECUTE format(
        'DELETE FROM public.%I WHERE ctid = ANY (ARRAY('
        'SELECT ctid FROM public.%I WHERE tenant_id = $1 LIMIT $2))',
        listed.name, listed.name
      ) USING p_tenant, p_limit;
      GET DIAGNOSTICS step = ROW_COUNT;
      removed := removed + step;
    EXCEPTION WHEN foreign_key_violation THEN
      BEGIN
        EXECUTE format('DELETE FROM public.%I WHERE tenant_id = $1', listed.name) USING p_tenant;
        GET DIAGNOSTICS step = ROW_COUNT;
        removed := removed + step;
      EXCEPTION WHEN foreign_key_violation THEN
        NULL;
      END;
    END;
    EXECUTE format('SELECT EXISTS (SELECT FROM public.%I WHERE tenant_id = $1)', listed.name)
      INTO present USING p_tenant;
    left_over := left_over OR present;
  END LOOP;
  IF left_over THEN
    RETURN QUERY SELECT 'working'::text, removed, true;
    RETURN;
  END IF;
  DELETE FROM public.audit_log a
    WHERE (a.id, a.at) IN (
      SELECT x.id, x.at FROM public.audit_log x WHERE x.tenant_id = p_tenant LIMIT p_limit
    );
  GET DIAGNOSTICS step = ROW_COUNT;
  removed := removed + step;
  IF EXISTS (SELECT FROM public.audit_log x WHERE x.tenant_id = p_tenant) THEN
    RETURN QUERY SELECT 'working'::text, removed, true;
    RETURN;
  END IF;
  DELETE FROM public.tenants WHERE id = p_tenant;
  RETURN QUERY SELECT 'done'::text, removed + 1, false;
END
$$
"""
SWEEP_SIGNATURE = "platform_offboarding_sweep()"
SWEEP = """
CREATE FUNCTION platform_offboarding_sweep()
RETURNS TABLE (company uuid, state text)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY
    WITH flagged AS (
      UPDATE public.tenants t
        SET deletion_due_at = now(), updated_at = now()
        WHERE t.status = 'suspended' AND NOT t.is_platform AND t.deletion_due_at IS NULL
          AND t.deletion_marked_at IS NULL
          AND t.suspended_at + make_interval(days => t.retention_days::int) <= now()
        RETURNING t.id
    )
    SELECT f.id, 'due'::text FROM flagged f
    UNION ALL
    SELECT t.id, 'confirmed'::text FROM public.tenants t
      WHERE t.deletion_confirmed_at IS NOT NULL;
END
$$
"""
EXPIRE_SIGNATURE = "platform_expire_exports()"
EXPIRE = """
CREATE FUNCTION platform_expire_exports()
RETURNS TABLE (expired bigint)
{header}
AS $$
DECLARE
  gone bigint;
BEGIN
{guard}
  DELETE FROM public.company_exports e WHERE e.expires_at <= now();
  GET DIAGNOSTICS gone = ROW_COUNT;
  RETURN QUERY SELECT gone;
END
$$
"""
REQUEST_SIGNATURE = "platform_request_export(uuid, uuid, uuid, timestamptz, bigint)"
REQUEST = """
CREATE FUNCTION platform_request_export(
  p_id uuid, p_tenant uuid, p_by uuid, p_expires timestamptz, p_most bigint
)
RETURNS TABLE (outcome text)
{header}
AS $$
BEGIN
{guard}
  PERFORM 1 FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'missing'::text;
    RETURN;
  END IF;
  DELETE FROM public.company_exports e WHERE e.tenant_id = p_tenant AND e.expires_at <= now();
  IF (SELECT count(*) FROM public.company_exports e
        WHERE e.tenant_id = p_tenant AND e.requested_by_platform_id = p_by
          AND e.status = 'queued') >= p_most THEN
    RETURN QUERY SELECT 'busy'::text;
    RETURN;
  END IF;
  INSERT INTO public.company_exports
    (id, tenant_id, status, requested_by_platform_id, expires_at)
    VALUES (p_id, p_tenant, 'queued', p_by, p_expires);
  RETURN QUERY SELECT 'queued'::text;
END
$$
"""
LIST_SIGNATURE = "platform_exports(uuid, uuid, uuid)"
LIST = """
CREATE FUNCTION platform_exports(p_tenant uuid, p_by uuid, p_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid, status text, note text, error text, filename text, size_bytes bigint, sha256 text,
  table_count bigint, row_count bigint, requested_at timestamptz, completed_at timestamptz,
  expires_at timestamptz, downloaded_at timestamptz
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT e.id, e.status, e.note, e.error, e.filename, e.size_bytes, e.sha256,
      e.table_count, e.row_count, e.created_at, e.completed_at, e.expires_at,
      e.downloaded_at
    FROM public.company_exports e
    WHERE e.tenant_id = p_tenant AND e.requested_by_platform_id = p_by
      AND (p_id IS NULL OR e.id = p_id)
      AND (p_id IS NOT NULL OR e.expires_at > now())
    ORDER BY e.created_at DESC, e.id DESC
    LIMIT 50;
END
$$
"""
FILE_SIGNATURE = "platform_export_file(uuid, uuid, uuid)"
FILE = """
CREATE FUNCTION platform_export_file(p_tenant uuid, p_by uuid, p_id uuid)
RETURNS TABLE (filename text, content bytea, expired boolean, ready boolean, sha256 text)
{header}
AS $$
BEGIN
{guard}
  UPDATE public.company_exports e
    SET downloaded_at = coalesce(e.downloaded_at, now()), updated_at = now()
    WHERE e.id = p_id AND e.tenant_id = p_tenant AND e.requested_by_platform_id = p_by
      AND e.status = 'done' AND e.expires_at > now();
  RETURN QUERY SELECT e.filename, e.content, e.expires_at <= now(),
      (e.status = 'done' AND e.content IS NOT NULL), e.sha256
    FROM public.company_exports e
    WHERE e.id = p_id AND e.tenant_id = p_tenant AND e.requested_by_platform_id = p_by;
END
$$
"""
NEW_FUNCTIONS = {
    RETENTION_SIGNATURE: RETENTION,
    MARK_SIGNATURE: MARK,
    UNMARK_SIGNATURE: UNMARK,
    CONFIRM_SIGNATURE: CONFIRM,
    ERASE_SIGNATURE: ERASE,
    SWEEP_SIGNATURE: SWEEP,
    EXPIRE_SIGNATURE: EXPIRE,
    REQUEST_SIGNATURE: REQUEST,
    LIST_SIGNATURE: LIST,
    FILE_SIGNATURE: FILE,
}
TENANT_COLUMNS = (
    "retention_days",
    "suspended_at",
    "deletion_due_at",
    "deletion_marked_at",
    "deletion_marked_by",
    "deletion_confirmed_at",
    "deletion_confirmed_by",
    "deletion_export_id",
)
TENANT_CHECKS = {
    "ck_tenants_retention_days": "retention_days BETWEEN 30 AND 3650",
    "ck_tenants_suspended_at": "(status = 'suspended') = (suspended_at IS NOT NULL)",
    "ck_tenants_deletion_marked": "(deletion_marked_at IS NULL) = (deletion_marked_by IS NULL)",
    "ck_tenants_deletion_confirmed": (
        "(deletion_confirmed_at IS NULL) = (deletion_confirmed_by IS NULL)"
        " AND (deletion_confirmed_at IS NULL OR"
        " (deletion_marked_at IS NOT NULL AND deletion_export_id IS NOT NULL))"
    ),
    "ck_tenants_deletion_suspended": "deletion_marked_at IS NULL OR status = 'suspended'",
}


def audit_bodies(restore: bool) -> str:
    security = import_module("migrations.versions.0035_security")
    body = security.AUDIT_ROW.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION")
    return body if restore else body.replace("BEGIN\n", SKIP_AUDIT, 1)


def guard_bodies(restore: bool) -> dict[str, str]:
    invoices = import_module("migrations.versions.0034_review_fixes")
    payroll = import_module("migrations.versions.0037_payroll")
    found = {
        "guard_issued_invoice": invoices.GUARD_BODY.replace(
            "{frozen}", invoices.MORE_FROZEN
        ).replace("{lines}", invoices.LINES_AFTER),
        "guard_pay_run": payroll.GUARD_RUN,
        "guard_payslip": payroll.GUARD_SLIPS,
        "guard_payslip_document": payroll.GUARD_DOCUMENTS,
        "guard_pay_adjustment": payroll.GUARD_ADJUSTMENT,
        "guard_settlement": payroll.GUARD_SETTLEMENT,
    }
    return {
        name: body.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION")
        if restore
        else body.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION").replace(
            "BEGIN\n", BYPASS, 1
        )
        for name, body in found.items()
    }


def upgrade() -> None:
    op.add_column(
        "tenants",
        sa.Column("retention_days", sa.BigInteger(), server_default=sa.text("90"), nullable=False),
    )
    op.add_column("tenants", sa.Column("suspended_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "tenants", sa.Column("deletion_due_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "tenants", sa.Column("deletion_marked_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("tenants", sa.Column("deletion_marked_by", sa.Uuid(), nullable=True))
    op.add_column(
        "tenants", sa.Column("deletion_confirmed_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("tenants", sa.Column("deletion_confirmed_by", sa.Uuid(), nullable=True))
    op.add_column("tenants", sa.Column("deletion_export_id", sa.Uuid(), nullable=True))
    op.execute("UPDATE tenants SET suspended_at = updated_at WHERE status = 'suspended'")
    for name, expression in TENANT_CHECKS.items():
        op.create_check_constraint(op.f(name), "tenants", expression)
    op.create_table(
        "company_exports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("requested_by_id", sa.Uuid(), nullable=True),
        sa.Column("requested_by_platform_id", sa.Uuid(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("filename", sa.Text(), nullable=True),
        sa.Column("content", sa.LargeBinary(), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("sha256", sa.Text(), nullable=True),
        sa.Column("table_count", sa.BigInteger(), nullable=True),
        sa.Column("row_count", sa.BigInteger(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("downloaded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("company_exports", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "requested_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_company_exports_tenant_id_requested_by_id_accounts"),
        ),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_company_exports_status")),
        sa.CheckConstraint(
            "(requested_by_id IS NULL) <> (requested_by_platform_id IS NULL)",
            name=op.f("ck_company_exports_requester"),
        ),
        sa.CheckConstraint(
            f"size_bytes BETWEEN 0 AND {LIMIT}", name=op.f("ck_company_exports_size")
        ),
        sa.CheckConstraint(
            "(status = 'done') = (content IS NOT NULL AND size_bytes IS NOT NULL"
            " AND filename IS NOT NULL AND sha256 IS NOT NULL AND completed_at IS NOT NULL)",
            name=op.f("ck_company_exports_done_has_file"),
        ),
    )
    op.create_index(
        "ix_company_exports_tenant_id_requested_by_id_created_at",
        "company_exports",
        ["tenant_id", "requested_by_id", "created_at"],
    )
    op.create_index(
        "ix_company_exports_platform_requester",
        "company_exports",
        ["tenant_id", "requested_by_platform_id", "created_at"],
    )
    op.create_index(
        "ix_company_exports_tenant_id_expires_at", "company_exports", ["tenant_id", "expires_at"]
    )
    enable_tenant_rls("company_exports")
    grant_app("company_exports", "crud")
    add_capabilities(*CAPABILITIES, passkey=True)
    for body in guard_bodies(restore=False).values():
        op.execute(body)
    op.execute(audit_bodies(restore=False))
    op.execute(f"DROP FUNCTION {TENANTS_SIGNATURE}")
    create_definer(TENANTS_SIGNATURE, TENANTS, platform_only=True)
    create_definer(STATUS_SIGNATURE, STATUS, platform_only=True)
    for signature, body in NEW_FUNCTIONS.items():
        create_definer(signature, body, platform_only=True)


def downgrade() -> None:
    for signature in NEW_FUNCTIONS:
        op.execute(f"DROP FUNCTION {signature}")
    console = import_module("migrations.versions.0036_platform_console")
    op.execute(f"DROP FUNCTION {TENANTS_SIGNATURE}")
    create_definer(TENANTS_SIGNATURE, console.TENANTS, platform_only=True)
    create_definer(
        STATUS_SIGNATURE,
        console.STATUS.replace("CREATE FUNCTION", "CREATE OR REPLACE FUNCTION"),
        platform_only=True,
    )
    for body in guard_bodies(restore=True).values():
        op.execute(body)
    op.execute(audit_bodies(restore=True))
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("company_exports")
    for name in TENANT_CHECKS:
        op.drop_constraint(op.f(name), "tenants", type_="check")
    for column in reversed(TENANT_COLUMNS):
        op.drop_column("tenants", column)
