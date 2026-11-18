from alembic import op

revision = "0069"
down_revision = "0068"
branch_labels = None
depends_on = None

EVENTS = "order_events"
BEFORE = (
    "'created', 'moved', 'cancelled', 'reopened', 'rated', 'placed', 'changed', 'work_started',"
    " 'work_stopped'"
)
ADDED = "'note_added', 'charge_recorded', 'wait_started', 'wait_ended'"


def kinds(values: str) -> None:
    op.execute(f"ALTER TABLE {EVENTS} DROP CONSTRAINT ck_{EVENTS}_kind")
    op.execute(
        f"ALTER TABLE {EVENTS} ADD CONSTRAINT ck_{EVENTS}_kind CHECK (kind IN ({values})) NOT VALID"
    )
    with op.get_context().autocommit_block():
        pass
    op.execute(f"ALTER TABLE {EVENTS} VALIDATE CONSTRAINT ck_{EVENTS}_kind")


def upgrade() -> None:
    kinds(f"{BEFORE}, {ADDED}")


def downgrade() -> None:
    op.execute(
        "DELETE FROM order_events"
        " WHERE kind IN ('note_added', 'charge_recorded', 'wait_started', 'wait_ended')"
    )
    kinds(BEFORE)
