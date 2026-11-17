import sqlalchemy as sa
from alembic import op

revision = "0062"
down_revision = "0061"
branch_labels = None
depends_on = None

STAGES = "order_stages"
EVENTS = "order_events"
BEFORE = "'created', 'moved', 'cancelled', 'reopened', 'rated', 'placed', 'changed'"
AFTER = f"{BEFORE}, 'work_started', 'work_stopped'"
HOLDER = "working_since IS NULL OR (assignee_id IS NOT NULL AND status <> 'finished')"


def add_check(table: str, name: str, expression: str) -> None:
    op.execute(
        f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_{name} CHECK ({expression}) NOT VALID"
    )
    op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT ck_{table}_{name}")


def kinds(values: str) -> None:
    op.execute(f"ALTER TABLE {EVENTS} DROP CONSTRAINT ck_{EVENTS}_kind")
    add_check(EVENTS, "kind", f"kind IN ({values})")


def upgrade() -> None:
    op.add_column(STAGES, sa.Column("working_since", sa.DateTime(timezone=True), nullable=True))
    add_check(STAGES, "working_needs_holder", HOLDER)
    op.create_index(
        "uq_order_stages_working",
        STAGES,
        ["tenant_id", "assignee_id"],
        unique=True,
        postgresql_where=sa.text("working_since IS NOT NULL"),
    )
    kinds(AFTER)


def downgrade() -> None:
    op.execute("DELETE FROM order_events WHERE kind IN ('work_started', 'work_stopped')")
    kinds(BEFORE)
    op.drop_index("uq_order_stages_working", table_name=STAGES)
    op.execute(f"ALTER TABLE {STAGES} DROP CONSTRAINT ck_{STAGES}_working_needs_holder")
    op.drop_column(STAGES, "working_since")
