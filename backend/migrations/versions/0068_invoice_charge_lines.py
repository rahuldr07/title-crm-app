import sqlalchemy as sa
from alembic import op

revision = "0068"
down_revision = "0067"
branch_labels = None
depends_on = None

LINES = "invoice_lines"
COSTS = "order_costs"
COST_KEY = f"fk_{LINES}_tenant_id_cost_id_{COSTS}"
UNIQUE = f"uq_{LINES}_tenant_id_cost_id"
RECORDER = f"ix_{COSTS}_tenant_id_recorded_by_id"


def upgrade() -> None:
    op.add_column(LINES, sa.Column("cost_id", sa.Uuid(), nullable=True))
    op.execute(
        f"ALTER TABLE {LINES} ADD CONSTRAINT {COST_KEY} FOREIGN KEY (tenant_id, cost_id)"
        f" REFERENCES {COSTS} (tenant_id, id) NOT VALID"
    )
    op.create_index(UNIQUE, LINES, ["tenant_id", "cost_id"], unique=True)
    op.create_index(RECORDER, COSTS, ["tenant_id", "recorded_by_id"])
    with op.get_context().autocommit_block():
        pass
    op.execute(f"ALTER TABLE {LINES} VALIDATE CONSTRAINT {COST_KEY}")


def downgrade() -> None:
    op.drop_index(RECORDER, table_name=COSTS)
    op.drop_index(UNIQUE, table_name=LINES)
    op.drop_column(LINES, "cost_id")
