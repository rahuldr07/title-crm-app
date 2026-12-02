import sqlalchemy as sa
from alembic import op

revision = "0088"
down_revision = "0087"
branch_labels = None
depends_on = None

DRAFTS = "intake_drafts"


def upgrade() -> None:
    op.add_column(DRAFTS, sa.Column("ordered_by_address", sa.Text(), nullable=True))
    op.add_column(DRAFTS, sa.Column("ordered_by_name", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column(DRAFTS, "ordered_by_name")
    op.drop_column(DRAFTS, "ordered_by_address")
