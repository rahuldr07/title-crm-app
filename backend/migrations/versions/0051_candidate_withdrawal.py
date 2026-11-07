import sqlalchemy as sa
from alembic import op

revision = "0051"
down_revision = "0050"
branch_labels = None
depends_on = None

PIPELINE = "'applied', 'screened', 'interview', 'offer', 'verification'"
BEFORE = f"{PIPELINE}, 'joined', 'rejected'"
AFTER = f"{BEFORE}, 'withdrawn'"
CANDIDATES = "recruit_candidates"
EVENTS = "recruit_events"


def replace_check(table: str, name: str, expression: str) -> None:
    op.execute(f"ALTER TABLE {table} DROP CONSTRAINT ck_{table}_{name}")
    op.execute(
        f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_{name} CHECK ({expression}) NOT VALID"
    )
    op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT ck_{table}_{name}")


def upgrade() -> None:
    op.add_column(CANDIDATES, sa.Column("left_stage", sa.Text(), nullable=True))
    op.execute(
        "UPDATE recruit_candidates c SET left_stage = coalesce("
        "(SELECT e.from_stage FROM recruit_events e"
        " WHERE e.tenant_id = c.tenant_id AND e.candidate_id = c.id"
        " AND e.to_stage = 'rejected'"
        " AND e.from_stage IN ('applied', 'screened', 'interview', 'offer', 'verification')"
        " ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1), 'applied')"
        " WHERE c.stage = 'rejected'"
    )
    replace_check(CANDIDATES, "stage", f"stage IN ({AFTER})")
    replace_check(
        CANDIDATES,
        "rejected",
        "(stage IN ('rejected', 'withdrawn')) = (rejected_reason IS NOT NULL)",
    )
    replace_check(EVENTS, "to_stage", f"to_stage IN ({AFTER})")
    for name, expression in (
        ("left_stage", f"left_stage IN ({PIPELINE})"),
        ("left", "(stage IN ('rejected', 'withdrawn')) = (left_stage IS NOT NULL)"),
    ):
        op.execute(
            f"ALTER TABLE {CANDIDATES} ADD CONSTRAINT ck_{CANDIDATES}_{name}"
            f" CHECK ({expression}) NOT VALID"
        )
        op.execute(f"ALTER TABLE {CANDIDATES} VALIDATE CONSTRAINT ck_{CANDIDATES}_{name}")


def downgrade() -> None:
    op.execute(f"ALTER TABLE {CANDIDATES} DROP CONSTRAINT ck_{CANDIDATES}_left")
    op.execute(f"ALTER TABLE {CANDIDATES} DROP CONSTRAINT ck_{CANDIDATES}_left_stage")
    op.execute("UPDATE recruit_candidates SET stage = 'rejected' WHERE stage = 'withdrawn'")
    op.execute("UPDATE recruit_events SET to_stage = 'rejected' WHERE to_stage = 'withdrawn'")
    replace_check(EVENTS, "to_stage", f"to_stage IN ({BEFORE})")
    replace_check(CANDIDATES, "rejected", "(stage = 'rejected') = (rejected_reason IS NOT NULL)")
    replace_check(CANDIDATES, "stage", f"stage IN ({BEFORE})")
    op.drop_column(CANDIDATES, "left_stage")
