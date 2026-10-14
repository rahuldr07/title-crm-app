import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

KINDS = "'email_code', 'second_factor', 'enrol'"


def upgrade() -> None:
    op.add_column(
        "login_challenges",
        sa.Column("kind", sa.Text(), server_default="second_factor", nullable=False),
    )
    op.execute(
        "UPDATE login_challenges SET kind = 'email_code'"
        " WHERE email_code_hash IS NOT NULL OR email_code_sent_at IS NOT NULL"
    )
    op.execute(
        "UPDATE login_challenges SET kind = 'enrol' WHERE kind = 'second_factor'"
        " AND NOT EXISTS (SELECT 1 FROM passkeys p"
        " WHERE p.account_id = login_challenges.account_id)"
        " AND NOT EXISTS (SELECT 1 FROM totp_credentials t"
        " WHERE t.account_id = login_challenges.account_id AND t.confirmed_at IS NOT NULL)"
        " AND NOT EXISTS (SELECT 1 FROM recovery_codes r"
        " WHERE r.account_id = login_challenges.account_id AND r.used_at IS NULL)"
    )
    op.alter_column("login_challenges", "kind", server_default=None)
    op.create_check_constraint(
        op.f("ck_login_challenges_kind"), "login_challenges", f"kind IN ({KINDS})"
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_login_challenges_kind"), "login_challenges", type_="check")
    op.drop_column("login_challenges", "kind")
