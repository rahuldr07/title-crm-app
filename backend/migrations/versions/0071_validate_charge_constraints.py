from alembic import op

revision = "0071"
down_revision = "0070"
branch_labels = None
depends_on = None

CONSTRAINTS = {
    "order_costs": (
        "ck_order_costs_kind",
        "ck_order_costs_paid_how",
        "fk_order_costs_tenant_id_recorded_by_id_accounts",
    ),
    "invoice_lines": ("fk_invoice_lines_tenant_id_cost_id_order_costs",),
    "order_events": ("ck_order_events_kind",),
}


def upgrade() -> None:
    for table, names in CONSTRAINTS.items():
        for name in names:
            op.execute(f"ALTER TABLE {table} VALIDATE CONSTRAINT {name}")


def downgrade() -> None:
    pass
