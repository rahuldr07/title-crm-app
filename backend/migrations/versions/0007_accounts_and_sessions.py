from datetime import datetime

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_table, enable_tenant_rls, grant_app
from titlecrm.core.orm import APP_ROLE

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None

ANONYMOUS_ONLY = """
  IF current_setting('app.scope', true) IS DISTINCT FROM 'anonymous' THEN
    RAISE EXCEPTION '% runs only in the anonymous scope', '{name}' USING ERRCODE = '42501';
  END IF;
"""
HEADER = "LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public, pg_temp"

FUNCTIONS = {
    "find_accounts(text)": """
CREATE FUNCTION find_accounts(p_email text)
RETURNS TABLE (tenant_id uuid, account_id uuid, company text, password_hash text)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT a.tenant_id, a.id, t.slug, a.password_hash
    FROM public.accounts a JOIN public.tenants t ON t.id = a.tenant_id
    WHERE a.email = p_email AND a.status = 'active' AND t.status = 'active'
    ORDER BY t.slug;
END
$$
""",
    "session_by_token(bytea)": """
CREATE FUNCTION session_by_token(p_hash bytea)
RETURNS TABLE (
  session_id uuid, tenant_id uuid, account_id uuid, created_at timestamptz,
  last_seen_at timestamptz, expires_at timestamptz, step_up_at timestamptz
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT s.id, s.tenant_id, s.account_id, s.created_at, s.last_seen_at,
      s.expires_at, s.step_up_at
    FROM public.account_sessions s
    JOIN public.accounts a ON a.tenant_id = s.tenant_id AND a.id = s.account_id
    JOIN public.tenants t ON t.id = s.tenant_id
    WHERE s.token_hash = p_hash AND s.revoked_at IS NULL
      AND a.status = 'active' AND t.status = 'active';
END
$$
""",
    "touch_session(uuid)": """
CREATE FUNCTION touch_session(p_id uuid) RETURNS void
{header}
AS $$
BEGIN
{guard}
  UPDATE public.account_sessions SET last_seen_at = now(), updated_at = now() WHERE id = p_id;
END
$$
""",
}

RECORD = """
CREATE FUNCTION record_security_event(
  p_tenant uuid, p_account uuid, p_kind text, p_detail jsonb
) RETURNS void
{header}
AS $$
BEGIN
  IF p_tenant IS NULL AND current_setting('app.scope', true) IS DISTINCT FROM 'anonymous' THEN
    RAISE EXCEPTION 'an event without a company is written only in the anonymous scope'
      USING ERRCODE = '42501';
  END IF;
  IF p_tenant IS DISTINCT FROM nullif(current_setting('app.tenant_id', true), '')::uuid
     AND p_tenant IS NOT NULL THEN
    RAISE EXCEPTION 'an event cannot be written into another company' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.security_events (id, tenant_id, account_id, kind, detail)
  VALUES (gen_random_uuid(), p_tenant, p_account, p_kind, p_detail);
END
$$
"""


def stamps() -> list[sa.Column[datetime]]:
    return [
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
    ]


def keys(table: str, *, account: bool = True) -> list[sa.Constraint]:
    found: list[sa.Constraint] = [
        sa.ForeignKeyConstraint(
            ["tenant_id"], ["tenants.id"], name=op.f(f"fk_{table}_tenant_id_tenants")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f(f"pk_{table}")),
        sa.UniqueConstraint("tenant_id", "id", name=op.f(f"uq_{table}_tenant_id_id")),
    ]
    if account:
        found.append(
            sa.ForeignKeyConstraint(
                ["tenant_id", "account_id"],
                ["accounts.tenant_id", "accounts.id"],
                name=op.f(f"fk_{table}_tenant_id_account_id_accounts"),
            )
        )
    return found


def upgrade() -> None:
    op.create_table(
        "accounts",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=True),
        *stamps(),
        sa.CheckConstraint("status IN ('active', 'disabled')", name=op.f("ck_accounts_status")),
        sa.UniqueConstraint("tenant_id", "email", name=op.f("uq_accounts_tenant_id_email")),
        *keys("accounts", account=False),
    )
    company_table("accounts", exclude=("password_hash",))
    for table, extra in (
        (
            "account_sessions",
            [
                sa.Column("method", sa.Text(), nullable=False),
                sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=False),
                sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
                sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
                sa.Column("step_up_at", sa.DateTime(timezone=True), nullable=True),
                sa.Column("user_agent", sa.Text(), nullable=True),
            ],
        ),
        (
            "login_challenges",
            [
                sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
                sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
            ],
        ),
    ):
        op.create_table(
            table,
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("tenant_id", sa.Uuid(), nullable=False),
            sa.Column("account_id", sa.Uuid(), nullable=False),
            sa.Column("token_hash", sa.LargeBinary(), nullable=False),
            *extra,
            *stamps(),
            *keys(table),
        )
        op.create_index(f"ix_{table}_token_hash", table, ["token_hash"])
        enable_tenant_rls(table)
        grant_app(table, "crud")
    op.create_table(
        "security_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=True),
        sa.Column("account_id", sa.Uuid(), nullable=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("detail", postgresql.JSONB(), nullable=False),
        *stamps(),
        *keys("security_events", account=False),
    )
    enable_tenant_rls("security_events")
    grant_app("security_events", "read")
    for signature, body in FUNCTIONS.items():
        name = signature.split("(")[0]
        guard = ANONYMOUS_ONLY.format(name=name)
        op.execute(body.replace("{header}", HEADER).replace("{guard}", guard))
        op.execute(f"REVOKE ALL ON FUNCTION {signature} FROM PUBLIC")
        op.execute(f"GRANT EXECUTE ON FUNCTION {signature} TO {APP_ROLE}")
    op.execute(RECORD.replace("{header}", HEADER))
    op.execute("REVOKE ALL ON FUNCTION record_security_event(uuid, uuid, text, jsonb) FROM PUBLIC")
    op.execute(
        f"GRANT EXECUTE ON FUNCTION record_security_event(uuid, uuid, text, jsonb) TO {APP_ROLE}"
    )


def downgrade() -> None:
    op.execute("DROP FUNCTION record_security_event(uuid, uuid, text, jsonb)")
    for signature in FUNCTIONS:
        op.execute(f"DROP FUNCTION {signature}")
    for table in ("security_events", "login_challenges", "account_sessions", "accounts"):
        op.drop_table(table)
