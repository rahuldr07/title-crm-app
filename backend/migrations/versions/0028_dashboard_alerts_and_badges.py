import sqlalchemy as sa
from alembic import op

from migrations.helpers import add_capabilities, remove_capabilities

revision = "0028"
down_revision = "0026"
branch_labels = None
depends_on = None

LEADERS = ("admin", "lead")
EVERYONE = ("admin", "lead", "staff")
CAPABILITIES = (
    ("dashboard.view", "See the dashboard and the alerts", LEADERS),
    ("badges.view", "See the counts on the sidebar", EVERYONE),
)
FAILING = "'broken', 'moved', 'login_required', 'slow'"


def upgrade() -> None:
    op.add_column(
        "sla_settings",
        sa.Column(
            "on_time_target_bps", sa.BigInteger(), server_default=sa.text("9800"), nullable=False
        ),
    )
    op.create_check_constraint(
        op.f("ck_sla_settings_on_time_target_bps"),
        "sla_settings",
        "on_time_target_bps BETWEEN 1 AND 10000",
    )
    op.create_index(
        "ix_orders_open_due",
        "orders",
        ["tenant_id", "due_at"],
        postgresql_where=sa.text("status_code NOT IN ('sent', 'canceled') AND paused_at IS NULL"),
    )
    op.create_index(
        "ix_orders_delivered",
        "orders",
        ["tenant_id", "delivered_at"],
        postgresql_where=sa.text("status_code = 'sent' AND delivered_at IS NOT NULL"),
    )
    op.create_index(
        "ix_leads_open",
        "leads",
        ["tenant_id"],
        postgresql_where=sa.text("status NOT IN ('won', 'lost')"),
    )
    op.create_index(
        "ix_county_links_failing",
        "county_links",
        ["tenant_id"],
        postgresql_where=sa.text(f"last_status IN ({FAILING})"),
    )
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_index("ix_county_links_failing", table_name="county_links")
    op.drop_index("ix_leads_open", table_name="leads")
    op.drop_index("ix_orders_delivered", table_name="orders")
    op.drop_index("ix_orders_open_due", table_name="orders")
    op.drop_constraint(op.f("ck_sla_settings_on_time_target_bps"), "sla_settings", type_="check")
    op.drop_column("sla_settings", "on_time_target_bps")
