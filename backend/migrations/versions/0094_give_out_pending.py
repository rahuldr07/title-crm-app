import sqlalchemy as sa
from alembic import op

revision = "0094"
down_revision = "0093"
branch_labels = None
depends_on = None

STAGES = "order_stages"
CHECK = f"ck_{STAGES}_placement_source"


def _sources(names: str) -> None:
    op.drop_constraint(op.f(CHECK), STAGES, type_="check")
    op.create_check_constraint(op.f(CHECK), STAGES, f"placement_source IN ({names})")


def upgrade() -> None:
    op.add_column(
        "orders",
        sa.Column("give_out_pending", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    _sources("'auto', 'manual', 'replaced', 'given_out'")


def downgrade() -> None:
    op.execute(
        "UPDATE order_stages SET placement_source = 'manual' WHERE placement_source = 'given_out'"
    )
    _sources("'auto', 'manual', 'replaced'")
    op.drop_column("orders", "give_out_pending")
