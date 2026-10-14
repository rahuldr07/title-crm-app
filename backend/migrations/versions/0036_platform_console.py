import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import create_definer, enable_platform_rls, grant_app, stamps

revision = "0036"
down_revision = "0033"
branch_labels = None
depends_on = None

TENANTS_SIGNATURE = "platform_tenants(uuid)"
TENANTS = """
CREATE FUNCTION platform_tenants(p_id uuid DEFAULT NULL)
RETURNS TABLE (
  id uuid, slug text, name text, status text, plan text, seats bigint, seats_used bigint,
  created_at timestamptz, last_activity_at timestamptz
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT t.id, t.slug, t.name, t.status, t.plan, t.seats,
      (SELECT count(*) FROM public.accounts a
        WHERE a.tenant_id = t.id AND a.status IN ('active', 'invited')),
      t.created_at,
      (SELECT max(s.last_seen_at) FROM public.account_sessions s WHERE s.tenant_id = t.id)
    FROM public.tenants t
    WHERE p_id IS NULL OR t.id = p_id
    ORDER BY t.created_at, t.id;
END
$$
"""
CHANGE_SIGNATURE = "platform_change_plan(uuid, text, bigint)"
CHANGE = """
CREATE FUNCTION platform_change_plan(p_tenant uuid, p_plan text, p_seats bigint)
RETURNS TABLE (changed boolean, seats_used bigint)
{header}
AS $$
DECLARE
  used bigint;
BEGIN
{guard}
  PERFORM pg_advisory_xact_lock(hashtextextended('seats:' || p_tenant::text, 0));
  PERFORM 1 FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  SELECT count(*) INTO used FROM public.accounts a
    WHERE a.tenant_id = p_tenant AND a.status IN ('active', 'invited');
  IF p_seats < used THEN
    RETURN QUERY SELECT false, used;
    RETURN;
  END IF;
  UPDATE public.tenants
    SET plan = coalesce(p_plan, plan), seats = coalesce(p_seats, seats), updated_at = now()
    WHERE id = p_tenant;
  RETURN QUERY SELECT true, used;
END
$$
"""
STATUS_SIGNATURE = "platform_set_status(uuid, text)"
STATUS = """
CREATE FUNCTION platform_set_status(p_tenant uuid, p_status text)
RETURNS TABLE (previous text, revoked bigint)
{header}
AS $$
DECLARE
  was text;
  ended bigint := 0;
BEGIN
{guard}
  IF p_status NOT IN ('active', 'suspended') THEN
    RAISE EXCEPTION 'a company is active or suspended' USING ERRCODE = '22023';
  END IF;
  SELECT t.status INTO was FROM public.tenants t WHERE t.id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN
    RETURN;
  END IF;
  IF was <> p_status THEN
    UPDATE public.tenants SET status = p_status, updated_at = now() WHERE id = p_tenant;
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
USAGE_SIGNATURE = "platform_usage(uuid, timestamptz, timestamptz)"
USAGE = """
CREATE FUNCTION platform_usage(p_tenant uuid, p_from timestamptz, p_to timestamptz)
RETURNS TABLE (orders_placed bigint, active_accounts bigint, storage_bytes bigint)
{header}
AS $$
BEGIN
{guard}
  IF NOT EXISTS (SELECT 1 FROM public.tenants t WHERE t.id = p_tenant) THEN
    RETURN;
  END IF;
  RETURN QUERY SELECT
      (SELECT count(*) FROM public.orders o
        WHERE o.tenant_id = p_tenant AND o.received_at >= p_from AND o.received_at < p_to),
      (SELECT count(*) FROM public.accounts a
        WHERE a.tenant_id = p_tenant AND a.status = 'active'),
      0::bigint;
END
$$
"""
FUNCTIONS = {
    TENANTS_SIGNATURE: TENANTS,
    CHANGE_SIGNATURE: CHANGE,
    STATUS_SIGNATURE: STATUS,
    USAGE_SIGNATURE: USAGE,
}
STATUSES = "'invited', 'active', 'disabled'"


def keys(table: str) -> sa.PrimaryKeyConstraint:
    return sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}"))


def owned_by_platform_account(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["account_id"],
        ["platform_accounts.id"],
        name=op.f(f"fk_{table}_account_id_platform_accounts"),
    )


def upgrade() -> None:
    op.create_table(
        "platform_accounts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("enrol_token_hash", sa.LargeBinary(), nullable=True),
        sa.Column("enrol_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("challenge", sa.LargeBinary(), nullable=True),
        sa.Column("challenge_expires_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        keys("platform_accounts"),
        sa.UniqueConstraint("email", name=op.f("uq_platform_accounts_email")),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_platform_accounts_status")),
    )
    op.create_table(
        "platform_passkeys",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("credential_id", sa.LargeBinary(), nullable=False),
        sa.Column("public_key", sa.LargeBinary(), nullable=False),
        sa.Column("sign_count", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        keys("platform_passkeys"),
        owned_by_platform_account("platform_passkeys"),
        sa.UniqueConstraint("credential_id", name=op.f("uq_platform_passkeys_credential_id")),
    )
    op.create_table(
        "platform_sessions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        keys("platform_sessions"),
        owned_by_platform_account("platform_sessions"),
    )
    op.create_index("ix_platform_sessions_token_hash", "platform_sessions", ["token_hash"])
    op.create_table(
        "platform_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("subject_tenant", sa.Uuid(), nullable=True),
        sa.Column("detail", postgresql.JSONB(), nullable=False),
        sa.Column("request_id", sa.Text(), nullable=True),
        *stamps(),
        keys("platform_events"),
    )
    op.create_index("ix_platform_events_created_at_id", "platform_events", ["created_at", "id"])
    op.create_table(
        "job_failures",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("job_id", sa.BigInteger(), nullable=False),
        sa.Column("task_name", sa.Text(), nullable=False),
        sa.Column("attempt", sa.BigInteger(), nullable=False),
        sa.Column("gave_up", sa.Boolean(), nullable=False),
        sa.Column("error", sa.Text(), nullable=False),
        *stamps(),
        keys("job_failures"),
    )
    op.create_index("ix_job_failures_job_id", "job_failures", ["job_id"])
    for table, access in (
        ("platform_accounts", "crud"),
        ("platform_passkeys", "crud"),
        ("platform_sessions", "crud"),
        ("platform_events", "append"),
        ("job_failures", "append"),
    ):
        enable_platform_rls(table)
        grant_app(table, access)
    for signature, body in FUNCTIONS.items():
        create_definer(signature, body, platform_only=True)


def downgrade() -> None:
    for signature in FUNCTIONS:
        op.execute(f"DROP FUNCTION {signature}")
    for table in (
        "job_failures",
        "platform_events",
        "platform_sessions",
        "platform_passkeys",
        "platform_accounts",
    ):
        op.drop_table(table)
