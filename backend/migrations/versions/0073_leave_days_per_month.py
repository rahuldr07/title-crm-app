import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0073"
down_revision = "0072"
branch_labels = None
depends_on = None

HALF_STEPS = "days_per_month BETWEEN 0 AND 30 AND days_per_month * 2 = floor(days_per_month * 2)"


def upgrade() -> None:
    op.add_column(
        "leave_policy",
        sa.Column("days_per_month", sa.Numeric(4, 1), server_default=sa.text("1"), nullable=False),
    )
    op.execute(
        "ALTER TABLE leave_policy ADD CONSTRAINT ck_leave_policy_days_per_month"
        f" CHECK ({HALF_STEPS}) NOT VALID"
    )
    op.create_table(
        "leave_allowances",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("days_per_month", sa.Numeric(4, 1), nullable=False),
        *stamps(),
        *company_keys("leave_allowances", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
            name=op.f("fk_leave_allowances_tenant_id_staff_member_id_staff_members"),
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "staff_member_id",
            name=op.f("uq_leave_allowances_tenant_id_staff_member_id"),
        ),
        sa.CheckConstraint(HALF_STEPS, name=op.f("ck_leave_allowances_days_per_month")),
    )
    company_table("leave_allowances")


def downgrade() -> None:
    op.drop_table("leave_allowances")
    op.execute("ALTER TABLE leave_policy DROP CONSTRAINT ck_leave_policy_days_per_month")
    op.drop_column("leave_policy", "days_per_month")
