from alembic import op

revision = "0047"
down_revision = "0046"
branch_labels = None
depends_on = None

INDEXES = {
    "loans": ("requested_at", "id"),
    "payroll_settlements": ("created_at", "id"),
    "recruit_openings": ("opened_at", "id"),
    "recruit_candidates": ("applied_at", "id"),
    "petty_entries": ("box_id", "occurred_on", "voucher"),
    "leave_requests": ("created_at", "id"),
    "leave_comp_offs": ("work_on", "id"),
    "attendance_corrections": ("created_at", "id"),
    "attendance_overtime_claims": ("created_at", "id"),
    "attendance_shift_swaps": ("created_at", "id"),
    "leads": ("created_at", "id"),
    "invoices": ("created_at", "id"),
    "staff_members": ("created_at", "id"),
    "rate_cards": ("created_at", "id"),
    "data_requests": ("filed_at", "id"),
}


def name(table: str, columns: tuple[str, ...]) -> str:
    return "_".join(("ix", table, "tenant_id", *columns))


def upgrade() -> None:
    for table, columns in INDEXES.items():
        op.create_index(name(table, columns), table, ["tenant_id", *columns])


def downgrade() -> None:
    for table, columns in INDEXES.items():
        op.drop_index(name(table, columns), table_name=table)
