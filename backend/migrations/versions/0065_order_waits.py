import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, company_table, stamps

revision = "0065"
down_revision = "0064"
branch_labels = None
depends_on = None

TABLE = "order_waits"
OPEN_WAITS = """
INSERT INTO order_waits (id, tenant_id, order_id, status_code, from_status_code, reason,
                         waiting_on, started_at, set_by_id)
SELECT gen_random_uuid(), o.tenant_id, o.id, o.status_code,
       coalesce(o.resume_status_code, o.status_code), e.reason, s.waiting_on,
       coalesce(o.paused_at, o.updated_at),
       (SELECT a.id FROM accounts a WHERE a.tenant_id = o.tenant_id AND a.id = e.actor_id)
  FROM orders o
  JOIN order_statuses s ON s.tenant_id = o.tenant_id AND s.code = o.status_code
  LEFT JOIN LATERAL (
    SELECT ev.reason, ev.actor_id FROM order_events ev
     WHERE ev.tenant_id = o.tenant_id AND ev.order_id = o.id
       AND ev.to_status_code = o.status_code
     ORDER BY ev.occurred_at DESC, ev.id DESC
     LIMIT 1
  ) e ON true
 WHERE s.kind = 'exception'
"""


def to(local: str, table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", local],
        [f"{table}.tenant_id", f"{table}.{column}"],
        name=op.f(f"fk_{TABLE}_tenant_id_{local}_{table}"),
    )


def upgrade() -> None:
    op.create_table(
        TABLE,
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("status_code", sa.Text(), nullable=False),
        sa.Column("from_status_code", sa.Text(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("waiting_on", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("set_by_id", sa.Uuid(), nullable=True),
        sa.Column("ended_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("ended_by_id", sa.Uuid(), nullable=True),
        sa.Column("end_note", sa.Text(), nullable=True),
        *stamps(),
        *company_keys(TABLE, account=False),
        to("order_id", "orders", "id"),
        to("status_code", "order_statuses", "code"),
        to("from_status_code", "order_statuses", "code"),
        to("set_by_id", "accounts", "id"),
        to("ended_by_id", "accounts", "id"),
        sa.CheckConstraint(
            "waiting_on IN ('client', 'county', 'lead')", name=op.f(f"ck_{TABLE}_waiting_on")
        ),
    )
    op.create_index(f"ix_{TABLE}_tenant_id_order_id", TABLE, ["tenant_id", "order_id"])
    op.create_index(
        "uq_order_waits_open",
        TABLE,
        ["tenant_id", "order_id"],
        unique=True,
        postgresql_where=sa.text("ended_at IS NULL"),
    )
    op.execute(OPEN_WAITS)
    company_table(TABLE)


def downgrade() -> None:
    op.drop_table(TABLE)
