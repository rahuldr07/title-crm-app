import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import audit, enable_tenant_rls, grant_app
from titlecrm.core.orm import APP_ROLE

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

AUDIT_ROW = """
CREATE FUNCTION audit_row() RETURNS trigger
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
    actor_id, request_id, command, reason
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
    nullif(current_setting('app.reason', true), '')
  );
  RETURN NULL;
END
$$
"""

AUDIT_PARTITIONS = """
DO $$
DECLARE
  month date;
BEGIN
  FOR month IN
    SELECT generate_series(
      date_trunc('month', now()), date_trunc('month', now()) + interval '15 months',
      interval '1 month'
    )::date
  LOOP
    EXECUTE format(
      'CREATE TABLE %I PARTITION OF audit_log FOR VALUES FROM (%L) TO (%L)',
      'audit_log_' || to_char(month, 'YYYY_MM'),
      month::timestamp AT TIME ZONE 'UTC',
      (month + interval '1 month')::timestamp AT TIME ZONE 'UTC'
    );
  END LOOP;
END
$$
"""


def upgrade() -> None:
    op.execute(
        f"""
        DO $$
        BEGIN
          IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{APP_ROLE}') THEN
            CREATE ROLE {APP_ROLE} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
          END IF;
        END
        $$
        """
    )
    op.execute(f"GRANT USAGE ON SCHEMA public TO {APP_ROLE}")

    op.create_table(
        "audit_log",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column(
            "at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False
        ),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("table_name", sa.Text(), nullable=False),
        sa.Column("row_id", sa.Uuid(), nullable=False),
        sa.Column("operation", sa.Text(), nullable=False),
        sa.Column("old_values", postgresql.JSONB(), nullable=True),
        sa.Column("new_values", postgresql.JSONB(), nullable=True),
        sa.Column("redacted_changes", postgresql.ARRAY(sa.Text()), nullable=True),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("request_id", sa.Text(), nullable=True),
        sa.Column("command", sa.Text(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.PrimaryKeyConstraint("id", "at", name=op.f("pk_audit_log")),
        postgresql_partition_by="RANGE (at)",
    )
    op.execute("CREATE TABLE audit_log_default PARTITION OF audit_log DEFAULT")
    op.execute(AUDIT_PARTITIONS)
    enable_tenant_rls("audit_log")
    grant_app("audit_log", "append")
    op.execute(AUDIT_ROW)

    op.create_table(
        "tenants",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_tenants")),
        sa.UniqueConstraint("slug", name=op.f("uq_tenants_slug")),
        sa.CheckConstraint("status IN ('active', 'suspended')", name=op.f("ck_tenants_status")),
    )
    enable_tenant_rls("tenants", column="id")
    grant_app("tenants", "read")
    audit("tenants", tenant_column="id")


def downgrade() -> None:
    op.drop_table("tenants")
    op.execute("DROP FUNCTION audit_row()")
    op.drop_table("audit_log")
    op.execute(f"REVOKE USAGE ON SCHEMA public FROM {APP_ROLE}")
