import sqlalchemy as sa
from alembic import op

revision = "0079"
down_revision = "0078"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "leave_types",
        sa.Column(
            "earns_monthly_days", sa.Boolean(), server_default=sa.text("false"), nullable=False
        ),
    )
    op.execute(
        """
        UPDATE leave_types SET earns_monthly_days = true
        WHERE id IN (
            SELECT DISTINCT ON (tenant_id) id FROM leave_types
            WHERE accrual = 'monthly' AND retired_at IS NULL AND code IN ('paid', 'casual')
            ORDER BY tenant_id, code = 'paid' DESC
        )
        """
    )
    op.execute(
        """
        UPDATE leave_types SET days_per_year = 12 * COALESCE(
            (SELECT days_per_month FROM leave_policy p WHERE p.tenant_id = leave_types.tenant_id), 1
        )
        WHERE earns_monthly_days
        """
    )
    op.execute("UPDATE leave_types SET encashable = false WHERE code = 'casual'")
    op.create_index(
        "uq_leave_types_monthly_days",
        "leave_types",
        ["tenant_id"],
        unique=True,
        postgresql_where=sa.text("earns_monthly_days AND retired_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_leave_types_monthly_days", table_name="leave_types")
    op.drop_column("leave_types", "earns_monthly_days")
