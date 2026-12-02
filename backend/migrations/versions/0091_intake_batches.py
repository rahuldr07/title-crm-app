import sqlalchemy as sa
from alembic import op

revision = "0091"
down_revision = "0090"
branch_labels = None
depends_on = None

DRAFTS = "intake_drafts"
OLD_KEY = f"uq_{DRAFTS}_tenant_id_message_id"
NEW_KEY = f"uq_{DRAFTS}_tenant_id_message_id_position"
KINDS = "'new_order', 'change', 'cancel', 'question', 'not_order'"


def upgrade() -> None:
    op.add_column(
        DRAFTS, sa.Column("position", sa.BigInteger(), nullable=False, server_default=sa.text("0"))
    )
    op.add_column(
        DRAFTS,
        sa.Column("kind", sa.Text(), nullable=False, server_default=sa.text("'new_order'")),
    )
    op.create_check_constraint(op.f(f"ck_{DRAFTS}_position"), DRAFTS, "position >= 0")
    op.create_check_constraint(op.f(f"ck_{DRAFTS}_kind"), DRAFTS, f"kind IN ({KINDS})")
    op.drop_constraint(OLD_KEY, DRAFTS, type_="unique")
    op.create_unique_constraint(NEW_KEY, DRAFTS, ["tenant_id", "message_id", "position"])


def downgrade() -> None:
    op.execute("DELETE FROM intake_drafts WHERE position > 0")
    op.drop_constraint(NEW_KEY, DRAFTS, type_="unique")
    op.create_unique_constraint(OLD_KEY, DRAFTS, ["tenant_id", "message_id"])
    op.drop_constraint(op.f(f"ck_{DRAFTS}_kind"), DRAFTS, type_="check")
    op.drop_constraint(op.f(f"ck_{DRAFTS}_position"), DRAFTS, type_="check")
    op.drop_column(DRAFTS, "kind")
    op.drop_column(DRAFTS, "position")
