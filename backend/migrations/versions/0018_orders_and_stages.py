import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0018"
down_revision = "0017"
branch_labels = None
depends_on = None

ADMIN = ("admin",)
CAPABILITIES = (
    ("orders.view", "See orders, their stages and history", ADMIN),
    ("orders.create", "Create orders", ADMIN),
    ("orders.move", "Move an order through its statuses", ADMIN),
    ("orders.cancel", "Cancel an order", ADMIN),
    ("orders.reopen", "Reopen a sent order", ADMIN),
    ("pricing", "See fees and price build-ups on orders", ADMIN),
)
STAGES = "'search', 'search_qc', 'typing', 'typing_qc', 'rts'"
STAGE_STATUSES = "'unplaced', 'assigned', 'in_progress', 'finished'"
TIERS = "'standard', 'priority', 'rush'"
EVENTS = "'created', 'moved', 'cancelled', 'reopened'"


def account_key(table: str, column: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", column],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f(f"fk_{table}_tenant_id_{column}_accounts"),
    )


def upgrade() -> None:
    op.create_table(
        "orders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("number", sa.Text(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("client_file_number", sa.Text(), nullable=True),
        sa.Column("tier", sa.Text(), nullable=False),
        sa.Column("status_code", sa.Text(), nullable=False),
        sa.Column("resume_status_code", sa.Text(), nullable=True),
        sa.Column("property_street", sa.Text(), nullable=False),
        sa.Column("property_city", sa.Text(), nullable=False),
        sa.Column("property_state", sa.Text(), nullable=False),
        sa.Column("property_zip", sa.Text(), nullable=True),
        sa.Column("county_id", sa.Uuid(), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("promise_hours", sa.BigInteger(), nullable=False),
        sa.Column("turnaround_hours", sa.BigInteger(), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("rate_card_id", sa.Uuid(), nullable=True),
        sa.Column("fee", sa.Numeric(14, 2), nullable=False),
        sa.Column("fee_breakdown", postgresql.JSONB(), nullable=False),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_by_id", sa.Uuid(), nullable=True),
        sa.Column("cancel_reason", sa.Text(), nullable=True),
        sa.Column("cancel_note", sa.Text(), nullable=True),
        sa.Column("reopened_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("reopened_by_id", sa.Uuid(), nullable=True),
        sa.Column("reopen_reason", sa.Text(), nullable=True),
        sa.Column("reopen_note", sa.Text(), nullable=True),
        sa.Column("lock_version", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("orders", account=False),
        sa.UniqueConstraint("tenant_id", "number", name=op.f("uq_orders_tenant_id_number")),
        sa.ForeignKeyConstraint(
            ["tenant_id", "client_id"],
            ["clients.tenant_id", "clients.id"],
            name=op.f("fk_orders_tenant_id_client_id_clients"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "product_id"],
            ["products.tenant_id", "products.id"],
            name=op.f("fk_orders_tenant_id_product_id_products"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "status_code"],
            ["order_statuses.tenant_id", "order_statuses.code"],
            name=op.f("fk_orders_tenant_id_status_code_order_statuses"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "resume_status_code"],
            ["order_statuses.tenant_id", "order_statuses.code"],
            name=op.f("fk_orders_tenant_id_resume_status_code_order_statuses"),
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "county_id"],
            ["counties.tenant_id", "counties.id"],
            name=op.f("fk_orders_tenant_id_county_id_counties"),
            ondelete="SET NULL (county_id)",
        ),
        sa.ForeignKeyConstraint(
            ["tenant_id", "rate_card_id"],
            ["rate_cards.tenant_id", "rate_cards.id"],
            name=op.f("fk_orders_tenant_id_rate_card_id_rate_cards"),
            ondelete="SET NULL (rate_card_id)",
        ),
        account_key("orders", "created_by_id"),
        account_key("orders", "cancelled_by_id"),
        account_key("orders", "reopened_by_id"),
        sa.CheckConstraint(f"tier IN ({TIERS})", name=op.f("ck_orders_tier")),
        sa.CheckConstraint("fee >= 0", name=op.f("ck_orders_fee")),
        sa.CheckConstraint("lock_version >= 0", name=op.f("ck_orders_lock_version")),
        sa.CheckConstraint(
            "promise_hours >= 1 AND turnaround_hours >= 1", name=op.f("ck_orders_hours")
        ),
        sa.CheckConstraint(
            "(status_code = 'canceled') = (cancelled_at IS NOT NULL AND cancel_reason IS NOT NULL)",
            name=op.f("ck_orders_canceled_has_reason"),
        ),
        sa.CheckConstraint(
            "reopened_at IS NULL OR reopen_reason IS NOT NULL",
            name=op.f("ck_orders_reopen_reason"),
        ),
    )
    op.create_index(
        "ix_orders_tenant_id_status_code_due_at", "orders", ["tenant_id", "status_code", "due_at"]
    )
    op.create_index(
        "ix_orders_tenant_id_client_id_received_at",
        "orders",
        ["tenant_id", "client_id", "received_at"],
    )
    op.create_index(
        "ix_orders_tenant_id_client_file_number", "orders", ["tenant_id", "client_file_number"]
    )
    op.create_index(
        "ix_orders_tenant_id_received_at_id", "orders", ["tenant_id", "received_at", "id"]
    )
    company_table("orders")
    op.create_table(
        "order_stages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("stage", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_by_id", sa.Uuid(), nullable=True),
        *stamps(),
        *company_keys("order_stages", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "order_id"],
            ["orders.tenant_id", "orders.id"],
            name=op.f("fk_order_stages_tenant_id_order_id_orders"),
        ),
        account_key("order_stages", "finished_by_id"),
        sa.UniqueConstraint(
            "tenant_id", "order_id", "stage", name=op.f("uq_order_stages_tenant_id_order_id_stage")
        ),
        sa.CheckConstraint(f"stage IN ({STAGES})", name=op.f("ck_order_stages_stage")),
        sa.CheckConstraint(f"status IN ({STAGE_STATUSES})", name=op.f("ck_order_stages_status")),
        sa.CheckConstraint(
            "(status = 'finished') = (finished_at IS NOT NULL)",
            name=op.f("ck_order_stages_finished_has_time"),
        ),
    )
    company_table("order_stages")
    op.create_table(
        "order_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("from_status_code", sa.Text(), nullable=True),
        sa.Column("to_status_code", sa.Text(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column(
            "data",
            postgresql.JSONB(),
            server_default=sa.text("'{}'::jsonb"),
            nullable=False,
        ),
        sa.Column("actor_id", sa.Uuid(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("order_events", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "order_id"],
            ["orders.tenant_id", "orders.id"],
            name=op.f("fk_order_events_tenant_id_order_id_orders"),
        ),
        account_key("order_events", "actor_id"),
        sa.CheckConstraint(f"kind IN ({EVENTS})", name=op.f("ck_order_events_kind")),
    )
    op.create_index(
        "ix_order_events_tenant_id_order_id_occurred_at",
        "order_events",
        ["tenant_id", "order_id", "occurred_at"],
    )
    enable_tenant_rls("order_events")
    grant_app("order_events", "append")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    for table in ("order_events", "order_stages", "orders"):
        op.drop_table(table)
