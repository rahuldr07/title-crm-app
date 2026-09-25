import sqlalchemy as sa
from alembic import op

from migrations.helpers import account_table

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("account_sessions", sa.Column("passkey_challenge", sa.LargeBinary()))
    op.add_column(
        "account_sessions",
        sa.Column("reauth_failures", sa.BigInteger(), server_default="0", nullable=False),
    )
    account_table(
        "sign_in_guards",
        sa.Column("failures", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("wait_until", sa.DateTime(timezone=True), nullable=True),
        unique=("account_id",),
    )
    account_table(
        "known_devices",
        sa.Column("token_hash", sa.LargeBinary(), nullable=False),
        sa.Column("failures", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("last_used_at", sa.DateTime(timezone=True), nullable=False),
        unique=("account_id", "token_hash"),
    )


def downgrade() -> None:
    op.drop_table("known_devices")
    op.drop_table("sign_in_guards")
    op.drop_column("account_sessions", "reauth_failures")
    op.drop_column("account_sessions", "passkey_challenge")
