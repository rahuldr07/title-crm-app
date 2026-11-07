import sqlalchemy as sa
from alembic import op

revision = "0055"
down_revision = "0054"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("invoices", sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("invoices", sa.Column("sent_to", sa.Text(), nullable=True))
    op.add_column("invoices", sa.Column("sent_by_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f("fk_invoices_tenant_id_sent_by_id_accounts"),
        "invoices",
        "accounts",
        ["tenant_id", "sent_by_id"],
        ["tenant_id", "id"],
    )
    op.create_check_constraint(
        op.f("ck_invoices_sent_when_issued"),
        "invoices",
        "(sent_at IS NULL) = (sent_to IS NULL) AND (sent_at IS NULL OR issued_on IS NOT NULL)",
    )


def downgrade() -> None:
    op.drop_constraint(op.f("ck_invoices_sent_when_issued"), "invoices", type_="check")
    op.drop_constraint(
        op.f("fk_invoices_tenant_id_sent_by_id_accounts"), "invoices", type_="foreignkey"
    )
    op.drop_column("invoices", "sent_by_id")
    op.drop_column("invoices", "sent_to")
    op.drop_column("invoices", "sent_at")
