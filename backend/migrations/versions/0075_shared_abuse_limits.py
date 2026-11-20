import sqlalchemy as sa
from alembic import op

from migrations.helpers import create_definer, enable_anonymous_rls, grant_app, stamps

revision = "0075"
down_revision = "0074"
branch_labels = None
depends_on = None

KINDS = (
    "'invite', 'password_reset', 'password_changed', 'email_change', 'email_changed',"
    " 'recovery', 'second_factors_removed', 'second_factor_reset',"
    " 'second_factor_reset_started', 'second_factors_changed', 'recovery_refused',"
    " 'sign_in_code', 'new_device'"
)
NEW_KINDS = ("password_breached", "password_disabled")
FIND_SIGNATURE = "find_accounts(text)"
FIND = """
CREATE FUNCTION find_accounts(p_email text)
RETURNS TABLE (
  tenant_id uuid, account_id uuid, company text, password_hash text,
  password_checked_at timestamptz
)
{header}
AS $$
BEGIN
{guard}
  RETURN QUERY SELECT a.tenant_id, a.id, t.slug, a.password_hash, a.password_checked_at
    FROM public.accounts a JOIN public.tenants t ON t.id = a.tenant_id
    WHERE a.email = p_email AND a.status = 'active' AND t.status = 'active'
    ORDER BY t.slug;
END
$$
"""
PREVIOUS_FIND = """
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


def kinds(values: str) -> None:
    op.drop_constraint(op.f("ck_auth_emails_kind"), "auth_emails", type_="check")
    op.execute(
        f"ALTER TABLE auth_emails ADD CONSTRAINT ck_auth_emails_kind CHECK (kind IN ({values}))"
        " NOT VALID"
    )


def upgrade() -> None:
    op.create_table(
        "rate_hits",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("key", sa.Text(), nullable=False),
        *stamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_rate_hits")),
    )
    op.create_index("ix_rate_hits_key_created_at", "rate_hits", ["key", "created_at"])
    op.create_index("ix_rate_hits_created_at", "rate_hits", ["created_at"])
    op.create_table(
        "spent_proofs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("nonce", sa.Text(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_spent_proofs")),
        sa.UniqueConstraint("nonce", name=op.f("uq_spent_proofs_nonce")),
    )
    op.create_index("ix_spent_proofs_expires_at", "spent_proofs", ["expires_at"])
    for table in ("rate_hits", "spent_proofs"):
        enable_anonymous_rls(table)
        grant_app(table, "crud")
    kinds(f"{KINDS}, {', '.join(repr(kind) for kind in NEW_KINDS)}")
    op.execute(f"DROP FUNCTION {FIND_SIGNATURE}")
    create_definer(FIND_SIGNATURE, FIND)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {FIND_SIGNATURE}")
    create_definer(FIND_SIGNATURE, PREVIOUS_FIND)
    found = sa.table("auth_emails", sa.column("kind"))
    op.execute(sa.delete(found).where(found.c.kind.in_(NEW_KINDS)))
    kinds(KINDS)
    op.drop_table("spent_proofs")
    op.drop_table("rate_hits")
