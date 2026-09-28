import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    CAPABILITIES,
    add_capabilities,
    company_keys,
    company_table,
    create_definer,
    remove_capabilities,
    stamps,
)

revision = "0012"
down_revision = "0011"
branch_labels = None
depends_on = None

PASSKEY_ONLY = (
    "permissions.view",
    "permissions.manage",
    "audit.view",
    "auth.accounts.invite",
    "loans.approve",
    "payroll.approve",
    "payroll.publish",
)
RESET = "auth.second_factors.reset"
SESSION_SIGNATURE = "session_by_token(bytea)"
SESSION = """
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
PREVIOUS_SESSION = """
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
"""
PURPOSES = "'invite', 'reset', 'email_change', 'recovery'"
KINDS = (
    "'invite', 'password_reset', 'password_changed', 'email_change', 'email_changed',"
    " 'recovery', 'second_factors_removed'"
)
NEW_PURPOSES = ("second_factor_reset",)
NEW_KINDS = (
    "second_factor_reset",
    "second_factor_reset_started",
    "second_factors_changed",
    "recovery_refused",
)
TOTP = {
    "ix_totp_credentials_confirmed": "confirmed_at IS NOT NULL",
    "ix_totp_credentials_pending": "confirmed_at IS NULL",
}


def listed(values: tuple[str, ...]) -> str:
    return ", ".join(f"'{value}'" for value in values)


def checks(purposes: str, kinds: str) -> None:
    for table, column, values in (
        ("account_links", "purpose", purposes),
        ("auth_emails", "kind", kinds),
    ):
        name = f"ck_{table}_{column}"
        op.drop_constraint(op.f(name), table, type_="check")
        op.execute(f"ALTER TABLE {table} ADD CONSTRAINT {name} CHECK ({column} IN ({values}))")


def upgrade() -> None:
    op.add_column(
        "capabilities",
        sa.Column("needs_passkey", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.execute(
        sa.update(CAPABILITIES)
        .where(CAPABILITIES.c.key.in_(PASSKEY_ONLY))
        .values(needs_passkey=True)
    )
    add_capabilities(
        (RESET, "Reset someone's second factors, or approve another admin's reset", ("admin",)),
        passkey=True,
    )
    op.drop_constraint(
        op.f("uq_totp_credentials_tenant_id_account_id"), "totp_credentials", type_="unique"
    )
    for name, where in TOTP.items():
        op.create_index(
            name,
            "totp_credentials",
            ["tenant_id", "account_id"],
            unique=True,
            postgresql_where=sa.text(where),
        )
    checks(f"{PURPOSES}, {listed(NEW_PURPOSES)}", f"{KINDS}, {listed(NEW_KINDS)}")
    op.create_table(
        "second_factor_resets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("account_id", sa.Uuid(), nullable=False),
        sa.Column("requested_by", sa.Uuid(), nullable=False),
        sa.Column("identity_check", sa.Text(), nullable=False),
        sa.Column("code_hash", sa.Text(), nullable=False),
        sa.Column("needs_approval", sa.Boolean(), nullable=False),
        sa.Column("approved_by", sa.Uuid(), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        *stamps(),
        *company_keys("second_factor_resets"),
        sa.ForeignKeyConstraint(
            ["tenant_id", "requested_by"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_second_factor_resets_tenant_id_requested_by_accounts"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "approved_by"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_second_factor_resets_tenant_id_approved_by_accounts"),
        ),
        sa.CheckConstraint(
            "(approved_by IS NULL) = (approved_at IS NULL)",
            name=op.f("ck_second_factor_resets_approval"),
        ),
        sa.CheckConstraint(
            "needs_approval OR approved_by IS NULL",
            name=op.f("ck_second_factor_resets_approval_needed"),
        ),
        sa.CheckConstraint(
            "requested_by <> account_id AND approved_by <> requested_by"
            " AND approved_by <> account_id",
            name=op.f("ck_second_factor_resets_parties"),
        ),
        sa.CheckConstraint(
            "completed_at IS NULL OR cancelled_at IS NULL",
            name=op.f("ck_second_factor_resets_one_end"),
        ),
    )
    op.create_index(
        "ix_second_factor_resets_open",
        "second_factor_resets",
        ["tenant_id", "account_id"],
        unique=True,
        postgresql_where=sa.text("completed_at IS NULL AND cancelled_at IS NULL"),
    )
    company_table("second_factor_resets", exclude=("code_hash",))
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, SESSION)


def downgrade() -> None:
    op.execute(f"DROP FUNCTION {SESSION_SIGNATURE}")
    create_definer(SESSION_SIGNATURE, PREVIOUS_SESSION)
    for table, column, values in (
        ("auth_emails", "kind", NEW_KINDS),
        ("account_links", "purpose", NEW_PURPOSES),
    ):
        found = sa.table(table, sa.column(column))
        op.execute(sa.delete(found).where(found.c[column].in_(values)))
    checks(PURPOSES, KINDS)
    op.drop_table("second_factor_resets")
    op.execute(
        "DELETE FROM totp_credentials p WHERE p.confirmed_at IS NULL AND EXISTS"
        " (SELECT FROM totp_credentials c WHERE c.tenant_id = p.tenant_id"
        " AND c.account_id = p.account_id AND c.confirmed_at IS NOT NULL)"
    )
    for name in TOTP:
        op.drop_index(name, "totp_credentials")
    op.create_unique_constraint(
        op.f("uq_totp_credentials_tenant_id_account_id"),
        "totp_credentials",
        ["tenant_id", "account_id"],
    )
    remove_capabilities(RESET)
    op.drop_column("capabilities", "needs_passkey")
