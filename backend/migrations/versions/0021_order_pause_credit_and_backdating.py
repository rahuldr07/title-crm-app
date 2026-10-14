import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import add_capabilities, remove_capabilities

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (("orders.backdate", "Create an order received more than a week ago", ADMIN),)


def upgrade() -> None:
    op.add_column(
        "orders",
        sa.Column(
            "paused_working_seconds", sa.BigInteger(), server_default=sa.text("0"), nullable=False
        ),
    )
    op.add_column("orders", sa.Column("pause_clock", postgresql.JSONB(), nullable=True))
    op.add_column(
        "orders",
        sa.Column(
            "deadline_zone",
            sa.Text(),
            server_default=sa.text("'America/New_York'"),
            nullable=False,
        ),
    )
    op.execute(
        "UPDATE orders SET deadline_zone = s.client_tz"
        " FROM company_settings s WHERE s.tenant_id = orders.tenant_id"
    )
    op.create_check_constraint(
        op.f("ck_orders_paused_working_seconds"), "orders", "paused_working_seconds >= 0"
    )
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_constraint(op.f("ck_orders_paused_working_seconds"), "orders", type_="check")
    op.drop_column("orders", "deadline_zone")
    op.drop_column("orders", "pause_clock")
    op.drop_column("orders", "paused_working_seconds")
