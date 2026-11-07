import sqlalchemy as sa
from alembic import op

from migrations.helpers import audit

revision = "0054"
down_revision = "0053"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("clients", sa.Column("billing_email", sa.Text(), nullable=True))
    op.add_column("clients", sa.Column("phone", sa.Text(), nullable=True))
    op.add_column("clients", sa.Column("deal_value", sa.Numeric(14, 2), nullable=True))
    op.create_check_constraint(op.f("ck_clients_deal_value"), "clients", "deal_value >= 0")
    op.execute("DROP TRIGGER audit ON clients")
    audit("clients", exclude=("deal_value",))


def downgrade() -> None:
    op.execute("DROP TRIGGER audit ON clients")
    audit("clients")
    op.drop_constraint(op.f("ck_clients_deal_value"), "clients", type_="check")
    op.drop_column("clients", "deal_value")
    op.drop_column("clients", "phone")
    op.drop_column("clients", "billing_email")
