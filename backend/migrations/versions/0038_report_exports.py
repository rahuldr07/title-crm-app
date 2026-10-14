import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

from migrations.helpers import (
    add_capabilities,
    company_keys,
    enable_tenant_rls,
    grant_app,
    remove_capabilities,
    stamps,
)

revision = "0038"
down_revision = "0037"
branch_labels = None
depends_on = None

LEADERS = ("admin", "lead")
CAPABILITIES = (
    ("reports.view", "Open the reports", LEADERS),
    ("reports.export", "Export reports as CSV or spreadsheet files", LEADERS),
)
KINDS = (
    "'received_delivered', 'turnaround', 'productivity', 'quality', 'revenue', 'aging',"
    " 'sla_breaches'"
)
GROUPINGS = "'client', 'product', 'stage', 'staff', 'month', 'day', 'bucket'"
FORMATS = "'csv', 'xlsx'"
STATUSES = "'queued', 'done', 'failed'"
LIMIT = 5 * 1024 * 1024


def upgrade() -> None:
    op.create_table(
        "report_exports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("grouping", sa.Text(), nullable=False),
        sa.Column("since", sa.Date(), nullable=False),
        sa.Column("until", sa.Date(), nullable=False),
        sa.Column("client_id", sa.Uuid(), nullable=True),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("format", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("requested_by_id", sa.Uuid(), nullable=False),
        sa.Column(
            "capabilities",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("filename", sa.Text(), nullable=True),
        sa.Column("content", sa.LargeBinary(), nullable=True),
        sa.Column("size_bytes", sa.BigInteger(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        *stamps(),
        *company_keys("report_exports", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "requested_by_id"],
            ["accounts.tenant_id", "accounts.id"],
            name=op.f("fk_report_exports_tenant_id_requested_by_id_accounts"),
        ),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_report_exports_kind")),
        sa.CheckConstraint(f"grouping IN ({GROUPINGS})", name=op.f("ck_report_exports_grouping")),
        sa.CheckConstraint(f"format IN ({FORMATS})", name=op.f("ck_report_exports_format")),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_report_exports_status")),
        sa.CheckConstraint("since <= until", name=op.f("ck_report_exports_window")),
        sa.CheckConstraint(
            f"size_bytes BETWEEN 0 AND {LIMIT}", name=op.f("ck_report_exports_size")
        ),
        sa.CheckConstraint(
            "(status = 'done') = (content IS NOT NULL AND size_bytes IS NOT NULL"
            " AND filename IS NOT NULL AND completed_at IS NOT NULL)",
            name=op.f("ck_report_exports_done_has_file"),
        ),
    )
    op.create_index(
        "ix_report_exports_tenant_id_requested_by_id_created_at",
        "report_exports",
        ["tenant_id", "requested_by_id", "created_at"],
    )
    op.create_index(
        "ix_report_exports_tenant_id_expires_at", "report_exports", ["tenant_id", "expires_at"]
    )
    enable_tenant_rls("report_exports")
    grant_app("report_exports", "crud")
    add_capabilities(*CAPABILITIES)


def downgrade() -> None:
    remove_capabilities(*(key for key, _, _ in CAPABILITIES))
    op.drop_table("report_exports")
