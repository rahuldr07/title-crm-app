import sqlalchemy as sa
from alembic import op

revision = "0056"
down_revision = "0055"
branch_labels = None
depends_on = None

CANDIDATES = "recruit_candidates"
STAGES = "'applied', 'screened', 'interview', 'offer', 'verification', 'joined', 'rejected'"
BY_FK = "fk_recruit_candidates_tenant_id_withdrawn_by_id_accounts"
WITHDRAWN = "stage = 'rejected' OR (withdrawn_at IS NULL AND withdrawn_by_id IS NULL)"
PERIOD = "last_run_period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'"


def add_check(table: str, name: str, expression: str) -> None:
    op.execute(
        f"ALTER TABLE {table} ADD CONSTRAINT ck_{table}_{name} CHECK ({expression}) NOT VALID"
    )
    op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT ck_{table}_{name}")


def replace_check(table: str, name: str, expression: str) -> None:
    op.execute(f"ALTER TABLE {table} DROP CONSTRAINT ck_{table}_{name}")
    add_check(table, name, expression)


def upgrade() -> None:
    op.add_column(CANDIDATES, sa.Column("withdrawn_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(CANDIDATES, sa.Column("withdrawn_by_id", sa.Uuid(), nullable=True))
    op.execute(
        f"ALTER TABLE {CANDIDATES} ADD CONSTRAINT {BY_FK} FOREIGN KEY (tenant_id, withdrawn_by_id)"
        " REFERENCES accounts (tenant_id, id) NOT VALID"
    )
    op.execute(f"ALTER TABLE {CANDIDATES} VALIDATE CONSTRAINT {BY_FK}")
    op.execute(
        "UPDATE recruit_candidates c SET stage = 'rejected',"
        " withdrawn_at = coalesce((SELECT e.occurred_at"
        " FROM recruit_events e WHERE e.tenant_id = c.tenant_id AND e.candidate_id = c.id"
        " AND e.to_stage = 'withdrawn' ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1),"
        " c.applied_at),"
        " withdrawn_by_id = (SELECT e.actor_id"
        " FROM recruit_events e WHERE e.tenant_id = c.tenant_id AND e.candidate_id = c.id"
        " AND e.to_stage = 'withdrawn' ORDER BY e.occurred_at DESC, e.id DESC LIMIT 1)"
        " WHERE c.stage = 'withdrawn'"
    )
    replace_check(CANDIDATES, "stage", f"stage IN ({STAGES})")
    replace_check(CANDIDATES, "rejected", "(stage = 'rejected') = (rejected_reason IS NOT NULL)")
    replace_check(CANDIDATES, "left", "(stage = 'rejected') = (left_stage IS NOT NULL)")
    add_check(CANDIDATES, "withdrawn", WITHDRAWN)
    op.add_column("loans", sa.Column("last_run_period", sa.Text(), nullable=True))
    op.execute(
        "UPDATE loans l SET last_run_period = (SELECT max(p.period_month) FROM payroll_payslips p"
        " WHERE p.tenant_id = l.tenant_id AND p.staff_member_id = l.staff_member_id)"
        " WHERE l.status IN ('active', 'paused')"
    )
    add_check("loans", "last_run_period", PERIOD)


def downgrade() -> None:
    op.execute("ALTER TABLE loans DROP CONSTRAINT ck_loans_last_run_period")
    op.drop_column("loans", "last_run_period")
    op.execute(f"ALTER TABLE {CANDIDATES} DROP CONSTRAINT ck_{CANDIDATES}_withdrawn")
    replace_check(CANDIDATES, "stage", f"stage IN ({STAGES}, 'withdrawn')")
    replace_check(
        CANDIDATES,
        "rejected",
        "(stage IN ('rejected', 'withdrawn')) = (rejected_reason IS NOT NULL)",
    )
    replace_check(
        CANDIDATES, "left", "(stage IN ('rejected', 'withdrawn')) = (left_stage IS NOT NULL)"
    )
    op.execute("UPDATE recruit_candidates SET stage = 'withdrawn' WHERE withdrawn_at IS NOT NULL")
    op.execute(f"ALTER TABLE {CANDIDATES} DROP CONSTRAINT {BY_FK}")
    op.drop_column(CANDIDATES, "withdrawn_by_id")
    op.drop_column(CANDIDATES, "withdrawn_at")
