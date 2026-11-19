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
    op.execute(
        """
        INSERT INTO leave_policy (id, tenant_id, days_per_month)
        SELECT gen_random_uuid(), paid.tenant_id,
               LEAST(30, round(paid.days_per_year / 12 * 2) / 2)
        FROM leave_types paid
        WHERE paid.code = 'paid' AND paid.accrual = 'monthly' AND paid.retired_at IS NULL
          AND NOT EXISTS (SELECT 1 FROM leave_policy p WHERE p.tenant_id = paid.tenant_id)
        """
    )
    op.execute(
        """
        UPDATE leave_policy SET days_per_month = LEAST(30, round(paid.days_per_year / 12 * 2) / 2)
        FROM leave_types paid
        WHERE paid.tenant_id = leave_policy.tenant_id
          AND paid.code = 'paid' AND paid.accrual = 'monthly' AND paid.retired_at IS NULL
        """
    )
    op.execute(
        "UPDATE leave_types SET days_per_year = policy.days_per_month * 12"
        " FROM leave_policy policy WHERE policy.tenant_id = leave_types.tenant_id"
        " AND leave_types.code = 'paid' AND leave_types.accrual = 'monthly'"
        " AND leave_types.retired_at IS NULL"
    )
    op.create_table(
        "leave_rate_changes",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=True),
        sa.Column("effective_from", sa.Date(), nullable=False),
        sa.Column("days_per_month", sa.Numeric(4, 1), nullable=True),
        *stamps(),
        *company_keys("leave_rate_changes", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
            name=op.f("fk_leave_rate_changes_tenant_id_staff_member_id_staff_members"),
        ),
        sa.CheckConstraint(
            f"days_per_month IS NULL OR ({HALF_STEPS})",
            name=op.f("ck_leave_rate_changes_days_per_month"),
        ),
        sa.CheckConstraint(
            "staff_member_id IS NOT NULL OR days_per_month IS NOT NULL",
            name=op.f("ck_leave_rate_changes_company_rate"),
        ),
    )
    op.create_index(
        "uq_leave_rate_changes_company",
        "leave_rate_changes",
        ["tenant_id", "effective_from"],
        unique=True,
        postgresql_where=sa.text("staff_member_id IS NULL"),
    )
    op.create_index(
        "uq_leave_rate_changes_person",
        "leave_rate_changes",
        ["tenant_id", "staff_member_id", "effective_from"],
        unique=True,
        postgresql_where=sa.text("staff_member_id IS NOT NULL"),
    )
    company_table("leave_rate_changes")


def downgrade() -> None:
    op.drop_table("leave_rate_changes")
    op.execute("ALTER TABLE leave_policy DROP CONSTRAINT ck_leave_policy_days_per_month")
    op.drop_column("leave_policy", "days_per_month")
