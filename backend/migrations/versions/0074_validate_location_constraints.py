from alembic import op

revision = "0074"
down_revision = "0073"
branch_labels = None
depends_on = None

CONSTRAINTS = {
    "attendance_corrections": (
        "ck_attendance_corrections_kind",
        "ck_attendance_corrections_location",
    ),
    "leave_policy": ("ck_leave_policy_days_per_month",),
}


def upgrade() -> None:
    for table, names in CONSTRAINTS.items():
        for name in names:
            op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT {name}")


def downgrade() -> None:
    pass
