from typing import Any

import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, create_definer, enable_tenant_rls, grant_app, stamps

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

CHALLENGE_SIGNATURE = "challenge_by_token(bytea)"
CHALLENGE = """
CREATE FUNCTION challenge_by_token(p_hash bytea)
RETURNS TABLE (
  challenge_id uuid, tenant_id uuid, account_id uuid, expires_at timestamptz,
  used_at timestamptz, failures bigint
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT c.id, c.tenant_id, c.account_id, c.expires_at, c.used_at, c.failures
    FROM public.login_challenges c
    JOIN public.accounts a ON a.tenant_id = c.tenant_id AND a.id = c.account_id
    JOIN public.tenants t ON t.id = c.tenant_id
    WHERE c.token_hash = p_hash AND a.status = 'active' AND t.status = 'active';
END
$$
"""


def account_table(name: str, *columns: sa.Column[Any], unique: str | None = None) -> None:
    extra = (
        []
        if unique is None
        else [sa.UniqueConstraint("tenant_id", unique, name=op.f(f"uq_{name}_tenant_id_{unique}"))]
    )
    op.create_table(
        name,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        *columns,
        *stamps(),
        *company_keys(name),
        *extra,
    )
    enable_tenant_rls(name)
    grant_app(name, "crud")


def upgrade() -> None:
    op.add_column(
        "login_challenges",
        sa.Column("failures", sa.BigInteger(), server_default="0", nullable=False),
    )
    op.add_column("login_challenges", sa.Column("passkey_challenge", sa.LargeBinary()))
    account_table(
        "totp_credentials",
        sa.Column("seed", sa.LargeBinary(), nullable=False),
        sa.Column("last_step", sa.BigInteger(), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        unique="account_id",
    )
    account_table(
        "recovery_codes",
        sa.Column("code_hash", sa.Text(), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_recovery_codes_account_id", "recovery_codes", ["account_id"])
    account_table(
        "passkeys",
        sa.Column("credential_id", sa.LargeBinary(), nullable=False),
        sa.Column("public_key", sa.LargeBinary(), nullable=False),
        sa.Column("sign_count", sa.BigInteger(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=True),
        unique="credential_id",
    )
    create_definer(CHALLENGE_SIGNATURE, CHALLENGE)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {CHALLENGE_SIGNATURE}")
    for table in ("passkeys", "recovery_codes", "totp_credentials"):
        op.drop_table(table)
    op.drop_column("login_challenges", "passkey_challenge")
    op.drop_column("login_challenges", "failures")
