import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, enable_tenant_rls, grant_app, stamps

revision = "0034"
down_revision = "0029"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "staff_ctc_history",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("annual_ctc", sa.Numeric(14, 2), nullable=False),
        sa.Column("effective_on", sa.Date(), nullable=False),
        sa.Column("set_by_id", sa.Uuid(), nullable=True),
        sa.Column("set_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("staff_ctc_history", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "staff_member_id"],
            ["staff_members.tenant_id", "staff_members.id"],
            name=op.f("fk_staff_ctc_history_tenant_id_staff_member_id_staff_members"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "set_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_staff_ctc_history_tenant_id_set_by_id_accounts"),
        ),
        sa.CheckConstraint("annual_ctc >= 0", name=op.f("ck_staff_ctc_history_annual_ctc")),
    )
    op.create_index(
        "ix_staff_ctc_history_tenant_id_staff_member_id_set_at",
        "staff_ctc_history",
        ["tenant_id", "staff_member_id", "set_at"],
    )
    enable_tenant_rls("staff_ctc_history")
    grant_app("staff_ctc_history", "append")
    op.execute(
        "INSERT INTO staff_ctc_history"
        " (id, tenant_id, staff_member_id, annual_ctc, effective_on, set_at)"
        " SELECT gen_random_uuid(), tenant_id, staff_member_id, annual_ctc, ctc_effective_on, now()"
        " FROM staff_pay_details WHERE annual_ctc > 0"
    )


def downgrade() -> None:
    op.drop_table("staff_ctc_history")
