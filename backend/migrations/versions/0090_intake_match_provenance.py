import sqlalchemy as sa
from alembic import op

revision = "0090"
down_revision = "0088"
branch_labels = None
depends_on = None

DRAFTS = "intake_drafts"


def upgrade() -> None:
    op.add_column(DRAFTS, sa.Column("client_via", sa.Text(), nullable=True))
    op.add_column(
        DRAFTS,
        sa.Column("forwarded_by_client", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_check_constraint(
        op.f(f"ck_{DRAFTS}_client_via"), DRAFTS, "client_via IN ('sender', 'forward')"
    )


def downgrade() -> None:
    op.drop_constraint(op.f(f"ck_{DRAFTS}_client_via"), DRAFTS, type_="check")
    op.drop_column(DRAFTS, "forwarded_by_client")
    op.drop_column(DRAFTS, "client_via")
