import sqlalchemy as sa
from alembic import op

revision = "0060"
down_revision = "0059"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index(
        "ix_orders_open",
        "orders",
        ["tenant_id", "due_at"],
        postgresql_where=sa.text("status_code NOT IN ('sent', 'canceled')"),
    )
    op.create_index(
        "ix_order_stages_finished_by",
        "order_stages",
        ["tenant_id", "finished_by_id"],
        postgresql_where=sa.text("finished_by_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_order_stages_finished_by", table_name="order_stages")
    op.drop_index("ix_orders_open", table_name="orders")
