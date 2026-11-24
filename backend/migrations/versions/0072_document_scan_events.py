import sqlalchemy as sa
from alembic import op

from migrations.helpers import company_keys, enable_tenant_rls, grant_app, stamps

revision = "0072"
down_revision = "0071"
branch_labels = None
depends_on = None

KINDS = (
    "'accepted', 'stored', 'queued', 'reused', 'text', 'waiting', 'started', 'page',"
    " 'limited', 'rate_limited', 'dropped', 'budget', 'disabled', 'ready', 'partial', 'failed'"
)


def upgrade() -> None:
    op.create_table(
        "document_scan_events",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("scan_id", sa.Uuid(), nullable=False),
        sa.Column("seq", sa.BigInteger(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("page_number", sa.BigInteger(), nullable=True),
        sa.Column("elapsed_ms", sa.BigInteger(), nullable=True),
        sa.Column("tokens", sa.BigInteger(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        *stamps(),
        *company_keys("document_scan_events", account=False),
        sa.ForeignKeyConstraint(
            ["tenant_id", "scan_id"],
            ["document_scans.tenant_id", "document_scans.id"],
            name=op.f("fk_document_scan_events_tenant_id_scan_id_document_scans"),
            ondelete="CASCADE",
        ),
        sa.CheckConstraint(f"kind IN ({KINDS})", name=op.f("ck_document_scan_events_kind")),
        sa.CheckConstraint("seq >= 1", name=op.f("ck_document_scan_events_seq")),
        sa.CheckConstraint(
            "page_number IS NULL OR page_number >= 1",
            name=op.f("ck_document_scan_events_page_number"),
        ),
        sa.CheckConstraint(
            "elapsed_ms IS NULL OR elapsed_ms >= 0",
            name=op.f("ck_document_scan_events_elapsed_ms"),
        ),
        sa.CheckConstraint(
            "tokens IS NULL OR tokens >= 0", name=op.f("ck_document_scan_events_tokens")
        ),
        sa.CheckConstraint(
            "note IS NULL OR length(note) <= 200", name=op.f("ck_document_scan_events_note")
        ),
        sa.UniqueConstraint(
            "tenant_id",
            "scan_id",
            "seq",
            name=op.f("uq_document_scan_events_tenant_id_scan_id_seq"),
        ),
    )
    enable_tenant_rls("document_scan_events")
    grant_app("document_scan_events", "crud")


def downgrade() -> None:
    op.drop_table("document_scan_events")
