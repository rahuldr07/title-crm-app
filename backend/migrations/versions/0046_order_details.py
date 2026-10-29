from typing import Any

import sqlalchemy as sa
from alembic import op

from migrations.helpers import (
    add_capabilities,
    company_keys,
    company_table,
    remove_capabilities,
    stamps,
)

revision = "0046"
down_revision = "0045"
branch_labels = None
depends_on = None

KINDS = "'created', 'moved', 'cancelled', 'reopened', 'rated', 'placed'"
NAMES = ("order_parties", "order_notes", "order_costs")


def tables() -> dict[str, tuple[Any, ...]]:
    return {
        "order_parties": (
            sa.Column("role", sa.Text(), nullable=False),
            sa.Column("full_name", sa.Text(), nullable=False),
            sa.Column("position", sa.BigInteger(), nullable=False),
            sa.CheckConstraint("role IN ('buyer', 'seller')", name="ck_order_parties_role"),
        ),
        "order_notes": (
            sa.Column("author_id", sa.Uuid(), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column(
                "visibility", sa.Text(), server_default=sa.text("'internal'"), nullable=False
            ),
            sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(
                ["tenant_id", "author_id"],
                ["accounts.tenant_id", "accounts.id"],
                name="fk_order_notes_tenant_id_author_id_accounts",
            ),
            sa.CheckConstraint("length(body) <= 5000", name="ck_order_notes_body"),
            sa.CheckConstraint(
                "visibility IN ('internal', 'client_visible')", name="ck_order_notes_visibility"
            ),
        ),
        "order_costs": (
            sa.Column("description", sa.Text(), nullable=False),
            sa.Column("amount", sa.Numeric(14, 2), nullable=False),
            sa.Column("billable", sa.Boolean(), server_default=sa.text("true"), nullable=False),
            sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
            sa.CheckConstraint("amount >= 0", name="ck_order_costs_amount"),
        ),
    }


def event_kinds(kinds: str) -> None:
    op.execute("ALTER TABLE order_events DROP CONSTRAINT ck_order_events_kind")
    op.execute(
        f"ALTER TABLE order_events ADD CONSTRAINT ck_order_events_kind CHECK (kind IN ({kinds}))"
    )


def upgrade() -> None:
    op.add_column("orders", sa.Column("parcel_number", sa.Text(), nullable=True))
    op.add_column("orders", sa.Column("effective_on", sa.Date(), nullable=True))
    op.add_column("orders", sa.Column("instructions", sa.Text(), nullable=True))
    op.add_column("orders", sa.Column("delivery_method", sa.Text(), nullable=True))
    op.create_check_constraint(
        op.f("ck_orders_delivery_method"),
        "orders",
        "delivery_method IN ('email', 'qualia', 'titleflow')",
    )
    for table, columns in tables().items():
        op.create_table(
            table,
            sa.Column("id", sa.Uuid(), nullable=False),
            sa.Column("tenant_id", sa.Uuid(), nullable=False),
            sa.Column("order_id", sa.Uuid(), nullable=False),
            *columns,
            *stamps(),
            *company_keys(table, account=False),
            sa.ForeignKeyConstraint(
                ["tenant_id", "order_id"],
                ["orders.tenant_id", "orders.id"],
                name=f"fk_{table}_tenant_id_order_id_orders",
            ),
        )
        op.create_index(f"ix_{table}_tenant_id_order_id", table, ["tenant_id", "order_id"])
        company_table(table)
    add_capabilities(("orders.edit", "Edit an order's details", ("admin", "lead")))
    event_kinds(f"{KINDS}, 'changed'")


def downgrade() -> None:
    op.execute("DELETE FROM order_events WHERE kind = 'changed'")
    event_kinds(KINDS)
    remove_capabilities("orders.edit")
    for table in reversed(NAMES):
        op.drop_table(table)
    for column in ("delivery_method", "instructions", "effective_on", "parcel_number"):
        op.drop_column("orders", column)
