import sqlalchemy as sa
from alembic import op

from migrations.helpers import account_table, create_definer

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None

LINK_SIGNATURE = "link_by_token(bytea)"
LINK = """
CREATE FUNCTION link_by_token(p_hash bytea)
RETURNS TABLE (
  link_id uuid, tenant_id uuid, account_id uuid, purpose text, expires_at timestamptz,
  used_at timestamptz, revoked_at timestamptz, failures bigint,
  account_status text, invited_at timestamptz
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT l.id, l.tenant_id, l.account_id, l.purpose, l.expires_at, l.used_at,
      l.revoked_at, l.failures, a.status, a.invited_at
    FROM public.account_links l
    JOIN public.accounts a ON a.tenant_id = l.tenant_id AND a.id = l.account_id
    JOIN public.tenants t ON t.id = l.tenant_id
    WHERE l.token_hash = p_hash AND t.status = 'active'
    LIMIT 1;
END
$$
"""
FIND_SIGNATURE = "find_accounts(text)"
FIND = """
CREATE FUNCTION find_accounts(p_email text)
RETURNS TABLE (
  tenant_id uuid, account_id uuid, company text, password_hash text, password_checked boolean
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT a.tenant_id, a.id, t.slug, a.password_hash,
      a.password_checked_at IS NOT NULL
    FROM public.accounts a JOIN public.tenants t ON t.id = a.tenant_id
    WHERE a.email = p_email AND a.status = 'active' AND t.status = 'active'
    ORDER BY t.slug;
END
$$
"""
PREVIOUS_FIND = """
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
"""
PURPOSES = "'invite', 'reset', 'email_change', 'recovery'"
KINDS = (
    "'invite', 'password_reset', 'password_changed', 'email_change', 'email_changed',"
    " 'recovery', 'second_factors_removed'"
)


def status_check(statuses: str) -> None:
    op.drop_constraint(op.f("ck_accounts_status"), "accounts", type_="check")
    op.execute(
        "-- squawk-ignore constraint-missing-not-valid\n"
        f"ALTER TABLE accounts ADD CONSTRAINT ck_accounts_status CHECK (status IN ({statuses}))"
    )


def upgrade() -> None:
    status_check("'active', 'disabled', 'invited'")
    op.add_column("accounts", sa.Column("invited_at", sa.DateTime(timezone=True)))
    op.add_column("accounts", sa.Column("password_checked_at", sa.DateTime(timezone=True)))
    account_table(
        "account_links",
        sa.Column("purpose", sa.Text(), nullable=False),
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("failures", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("passkey_challenge", sa.LargeBinary(), nullable=True),
        sa.Column("new_email", sa.Text(), nullable=True),
        sa.CheckConstraint(f"purpose IN ({PURPOSES})", name=op.f("ck_account_links_purpose")),
        sa.CheckConstraint(
            "(purpose = 'email_change') = (new_email IS NOT NULL)",
            name=op.f("ck_account_links_new_email"),
        ),
    )
    op.create_index("ix_account_links_token_hash", "account_links", ["token_hash"])
    op.create_index("ix_account_links_account_id", "account_links", ["account_id"])
    account_table(
        "auth_emails",
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("to_address", sa.Text(), nullable=False),
        sa.Column("subject", sa.Text(), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("sealed_token", sa.LargeBinary(), nullable=True),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("provider_id", sa.Text(), nullable=True),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_auth_emails_kind")),
    )
    create_definer(LINK_SIGNATURE, LINK)
    op.execute(f"DROP FUNCTION {FIND_SIGNATURE}")
    create_definer(FIND_SIGNATURE, FIND)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {FIND_SIGNATURE}")
    create_definer(FIND_SIGNATURE, PREVIOUS_FIND)
    op.execute(f"DROP FUNCTION {LINK_SIGNATURE}")
    op.drop_table("auth_emails")
    op.drop_table("account_links")
    op.drop_column("accounts", "password_checked_at")
    op.drop_column("accounts", "invited_at")
    status_check("'active', 'disabled'")
