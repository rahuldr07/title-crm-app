import sqlalchemy as sa
from alembic import op

revision = "0087"
down_revision = "0086"
branch_labels = None
depends_on = None

MESSAGES = "intake_messages"


def upgrade() -> None:
    op.add_column(MESSAGES, sa.Column("dmarc", sa.Text(), nullable=False, server_default="unknown"))
    op.create_check_constraint(
        op.f(f"ck_{MESSAGES}_dmarc"), MESSAGES, "dmarc IN ('pass', 'fail', 'unknown')"
    )


def downgrade() -> None:
    op.drop_constraint(op.f(f"ck_{MESSAGES}_dmarc"), MESSAGES, type_="check")
    op.drop_column(MESSAGES, "dmarc")
