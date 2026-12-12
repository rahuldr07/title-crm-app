import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0093"
down_revision = "0092"
branch_labels = None
depends_on = None

DRAFTS = "intake_drafts"
CHECK = f"ck_{DRAFTS}_claude_check"
INDEX = f"ix_{DRAFTS}_tenant_id_read_client"


def upgrade() -> None:
    op.add_column(DRAFTS, sa.Column("claude_check", sa.Text(), nullable=True))
    op.add_column(DRAFTS, sa.Column("reasons", postgresql.JSONB(), nullable=True))
    op.add_column(DRAFTS, sa.Column("read_values", postgresql.JSONB(), nullable=True))
    op.add_column(DRAFTS, sa.Column("agreed", sa.Boolean(), nullable=True))
    op.create_check_constraint(
        op.f(CHECK),
        DRAFTS,
        "claude_check IN ('agreed', 'disagreed', 'several')",
        postgresql_not_valid=True,
    )
    op.execute(f"ALTER TABLE {DRAFTS} VALIDATE CONSTRAINT {CHECK}")
    op.create_index(
        op.f(INDEX),
        DRAFTS,
        ["tenant_id", sa.text("(read_values->>'client_id')"), "created_at"],
    )
    op.add_column(
        "clients",
        sa.Column("intake_automatic", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.add_column(
        "company_settings",
        sa.Column(
            "intake_automatic_paused", sa.Boolean(), nullable=False, server_default=sa.false()
        ),
    )


def downgrade() -> None:
    op.drop_column("company_settings", "intake_automatic_paused")
    op.drop_column("clients", "intake_automatic")
    op.drop_index(op.f(INDEX), DRAFTS)
    op.drop_constraint(op.f(CHECK), DRAFTS, type_="check")
    for name in ("agreed", "read_values", "reasons", "claude_check"):
        op.drop_column(DRAFTS, name)
