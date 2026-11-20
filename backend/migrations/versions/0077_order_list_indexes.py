import sqlalchemy as sa
from alembic import op

revision = "0077"
down_revision = "0076"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_index("ix_orders_tenant_id_due_at_id", "orders", ["tenant_id", "due_at", "id"])
    op.create_index(
        "ix_orders_delivered_moment",
        "orders",
        ["tenant_id", sa.text("coalesce(delivered_at, received_at)"), "id"],
        postgresql_where=sa.text("status_code = 'sent'"),
    )
    op.create_index(
        "ix_order_stages_assignee_order",
        "order_stages",
        ["tenant_id", "assignee_id", "order_id"],
        postgresql_where=sa.text("assignee_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("ix_order_stages_assignee_order", table_name="order_stages")
    op.drop_index("ix_orders_delivered_moment", table_name="orders")
    op.drop_index("ix_orders_tenant_id_due_at_id", table_name="orders")
