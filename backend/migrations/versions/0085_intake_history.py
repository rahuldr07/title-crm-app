import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_keys, enable_tenant_rls, grant_app, stamps

revision = "0085"
down_revision = "0084"
branch_labels = None
depends_on = None

EVENTS = "intake_events"
MESSAGES = "intake_messages"
DRAFTS = "intake_drafts"
STEPS = (
    "'received', 'read_email', 'read_files', 'read_with_claude', 'checked', 'changed',"
    " 'order_created', 'retried', 'dismissed', 'reopened', 'recovered'"
)
RESULTS = "'done', 'failed', 'skipped'"
PROBLEMS = "'too_large', 'unreadable', 'not_fetched'"


def upgrade() -> None:
    op.create_table(
        EVENTS,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("message_id", sa.Uuid(), nullable=False),
        sa.Column("draft_id", sa.Uuid(), nullable=True),
        sa.Column("at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("step", sa.Text(), nullable=False),
        sa.Column("result", sa.Text(), nullable=False),
        sa.Column(
            "detail",
            postgresql.JSONB(),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys(EVENTS, account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "message_id"],
            [f"{MESSAGES}.tenant_id", f"{MESSAGES}.id"],
            name=op.f(f"fk_{EVENTS}_tenant_id_message_id_{MESSAGES}"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "draft_id"],
            [f"{DRAFTS}.tenant_id", f"{DRAFTS}.id"],
            name=op.f(f"fk_{EVENTS}_tenant_id_draft_id_{DRAFTS}"),
            ondelete="SET NULL (draft_id)",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "actor_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f(f"fk_{EVENTS}_tenant_id_actor_id_accounts"),
        ),
        sa.CheckConstraint(f"step IN ({STEPS})", name=op.f(f"ck_{EVENTS}_step")),
        sa.CheckConstraint(f"result IN ({RESULTS})", name=op.f(f"ck_{EVENTS}_result")),
    )
    op.create_index(
        op.f(f"ix_{EVENTS}_tenant_id_message_id_at"), EVENTS, ["tenant_id", "message_id", "at"]
    )
    enable_tenant_rls(EVENTS)
    grant_app(EVENTS, "append")
    op.add_column(DRAFTS, sa.Column("problem", sa.Text(), nullable=True))
    op.create_check_constraint(op.f(f"ck_{DRAFTS}_problem"), DRAFTS, f"problem IN ({PROBLEMS})")


def downgrade() -> None:
    op.drop_constraint(op.f(f"ck_{DRAFTS}_problem"), DRAFTS, type_="check")
    op.drop_column(DRAFTS, "problem")
    op.drop_table(EVENTS)
