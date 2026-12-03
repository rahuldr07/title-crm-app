import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import company_keys, company_table, stamps

revision = "0092"
down_revision = "0091"
branch_labels = None
depends_on = None

TABLE = "intake_aliases"
EVENTS = "intake_events"
DRAFTS = "intake_drafts"
STEPS = (
    "'received', 'read_email', 'read_files', 'read_with_claude', 'checked', 'changed',"
    " 'order_created', 'retried', 'dismissed', 'reopened', 'recovered'"
)
ALIAS_KEY = f"fk_{DRAFTS}_tenant_id_client_alias_id_{TABLE}"
KEY = f"uq_{TABLE}_tenant_id_kind_client_id_text"


def to(local: str, table: str, ondelete: str | None = None) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", local],
        [f"{table}.tenant_id", f"{table}.id"],
        name=op.f(f"fk_{TABLE}_tenant_id_{local}_{table}"),
        ondelete=ondelete,
    )


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=True),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("target_id", sa.Uuid(), nullable=False),
        sa.Column("learned_from_draft_id", sa.Uuid(), nullable=True),
        sa.Column("by_id", sa.Uuid(), nullable=True),
        sa.Column("learned_via", sa.Text(), nullable=True),
        sa.Column("learned_dmarc", sa.Text(), nullable=True),
        *stamps(),
        *company_keys(TABLE, account=False),
        to("client_id", "clients", "CASCADE"),
        to("learned_from_draft_id", DRAFTS, "SET NULL (learned_from_draft_id)"),
        to("by_id", "accounts"),
        sa.UniqueConstraint(
            "tenant_id", "kind", "client_id", "text", name=KEY, postgresql_nulls_not_distinct=True
        ),
        sa.CheckConstraint(
            "kind IN ('client_address', 'product', 'county')", name=op.f(f"ck_{TABLE}_kind")
        ),
        sa.CheckConstraint("length(text) BETWEEN 1 AND 320", name=op.f(f"ck_{TABLE}_text")),
        sa.CheckConstraint(
            "kind <> 'client_address' OR client_id IS NULL", name=op.f(f"ck_{TABLE}_address")
        ),
        sa.CheckConstraint(
            "learned_via IN ('sender', 'forward')", name=op.f(f"ck_{TABLE}_learned_via")
        ),
    )
    op.create_index(op.f(f"ix_{TABLE}_tenant_id_target_id"), TABLE, ["tenant_id", "target_id"])
    company_table(TABLE)
    op.add_column(
        DRAFTS,
        sa.Column(
            "said",
            postgresql.JSONB(),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
    )
    op.add_column(DRAFTS, sa.Column("client_alias_id", sa.Uuid(), nullable=True))
    op.create_foreign_key(
        op.f(ALIAS_KEY),
        DRAFTS,
        TABLE,
        ["tenant_id", "client_alias_id"],
        ["tenant_id", "id"],
        ondelete="SET NULL (client_alias_id)",
        postgresql_not_valid=True,
    )
    op.execute(f"ALTER TABLE {DRAFTS} VALIDATE CONSTRAINT {ALIAS_KEY}")
    op.drop_constraint(op.f(f"ck_{EVENTS}_step"), EVENTS, type_="check")
    op.create_check_constraint(op.f(f"ck_{EVENTS}_step"), EVENTS, f"step IN ({STEPS}, 'matched')")


def downgrade() -> None:
    op.execute("DELETE FROM intake_events WHERE step = 'matched'")
    op.drop_constraint(op.f(f"ck_{EVENTS}_step"), EVENTS, type_="check")
    op.create_check_constraint(op.f(f"ck_{EVENTS}_step"), EVENTS, f"step IN ({STEPS})")
    op.drop_column(DRAFTS, "client_alias_id")
    op.drop_column(DRAFTS, "said")
    op.drop_table(TABLE)
