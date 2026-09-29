import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    create_definer,
    remove_capabilities,
    stamps,
)

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None

MANAGE = "auth.sign_in_policy.manage"
SESSION_SIGNATURE = "session_by_token(bytea)"
SESSION = """
CREATE FUNCTION session_by_token(p_hash bytea)
RETURNS TABLE (
  session_id uuid, tenant_id uuid, account_id uuid, created_at timestamptz,
  last_seen_at timestamptz, expires_at timestamptz, step_up_at timestamptz, method text,
  second_factor_required boolean
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT s.id, s.tenant_id, s.account_id, s.created_at, s.last_seen_at,
      s.expires_at, s.step_up_at, s.method, coalesce(p.second_factor_required, false)
    FROM public.account_sessions s
    JOIN public.accounts a ON a.tenant_id = s.tenant_id AND a.id = s.account_id
    JOIN public.tenants t ON t.id = s.tenant_id
    LEFT JOIN public.sign_in_policies p ON p.tenant_id = s.tenant_id
    WHERE s.token_hash = p_hash AND s.revoked_at IS NULL
      AND a.status = 'active' AND t.status = 'active';
END
$$
"""
PREVIOUS_SESSION = """
CREATE FUNCTION session_by_token(p_hash bytea)
RETURNS TABLE (
  session_id uuid, tenant_id uuid, account_id uuid, created_at timestamptz,
  last_seen_at timestamptz, expires_at timestamptz, step_up_at timestamptz, method text
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT s.id, s.tenant_id, s.account_id, s.created_at, s.last_seen_at,
      s.expires_at, s.step_up_at, s.method
    FROM public.account_sessions s
    JOIN public.accounts a ON a.tenant_id = s.tenant_id AND a.id = s.account_id
    JOIN public.tenants t ON t.id = s.tenant_id
    WHERE s.token_hash = p_hash AND s.revoked_at IS NULL
      AND a.status = 'active' AND t.status = 'active';
END
$$
"""


def upgrade() -> None:
    op.create_table(
        "sign_in_policies",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column(
            "second_factor_required", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
        *stamps(),
        *company_keys("sign_in_policies", account=False),
        sa.UniqueConstraint("tenant_id", name=op.f("uq_sign_in_policies_tenant_id")),
    )
    company_table("sign_in_policies")
    add_capabilities(
        (MANAGE, "Choose whether everyone must use a second factor to sign in", ("admin",)),
        passkey=True,
    )
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, SESSION)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, PREVIOUS_SESSION)
    remove_capabilities(MANAGE)
    op.drop_table("sign_in_policies")
