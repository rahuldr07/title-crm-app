import sqlalchemy as sa
from alembic import op

revision = "0053"
down_revision = "0052"
branch_labels = None
depends_on = None

WAITING = "assignee_id IS NULL AND status <> 'finished'"


def upgrade() -> None:
    op.create_index(
        "ix_order_stages_waiting",
        "order_stages",
        ["tenant_id", "order_id"],
        postgresql_where=sa.text(WAITING),
    )


def downgrade() -> None:
    op.drop_index("ix_order_stages_waiting", table_name="order_stages")
