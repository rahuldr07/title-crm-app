import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0052"
down_revision = "0051"
branch_labels = None
depends_on = None

TABLE = "payroll_claims"


def key(column: str, target: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        [f"{target}.tenant_id", f"{target}.id"],
        name=op.f(f"fk_{TABLE}_tenant_id_{column}_{target}"),
    )


def check(name: str, expression: str) -> sa.CheckConstraint:
    return sa.CheckConstraint(expression, name=op.f(f"ck_{TABLE}_{name}"))


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("staff_member_id", sa.Uuid(), nullable=False),
        sa.Column("period_month", sa.Text(), nullable=False),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("amount", sa.Numeric(14, 2), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'waiting'"), nullable=False),
        sa.Column("filed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("filed_by_id", sa.Uuid(), nullable=True),
        sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("decided_by_id", sa.Uuid(), nullable=True),
        sa.Column("decision_note", sa.Text(), nullable=True),
        *stamps(),
        *company_keys(TABLE, account=False),
        key("staff_member_id", "staff_members"),
        key("filed_by_id", "accounts"),
        key("decided_by_id", "accounts"),
        check("period", "period_month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'"),
        check("label", "length(label) BETWEEN 1 AND 80"),
        check("amount", "amount > 0"),
        check("status", "status IN ('waiting', 'approved', 'declined')"),
        check("decided", "(status = 'waiting') = (decided_at IS NULL)"),
        check("note", "length(decision_note) BETWEEN 1 AND 300"),
    )
    op.create_index(
        "ix_payroll_claims_tenant_id_period_month_status",
        TABLE,
        ["tenant_id", "period_month", "status"],
    )
    op.create_index(
        "ix_payroll_claims_tenant_id_staff_member_id", TABLE, ["tenant_id", "staff_member_id"]
    )
    company_table(TABLE)


def downgrade() -> None:
    op.drop_table(TABLE)
