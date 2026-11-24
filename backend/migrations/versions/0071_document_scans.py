import sqlalchemy as sa
from alembic import op

from migrations.helpers import audit, company_keys, enable_tenant_rls, grant_app, stamps

revision = "0071"
down_revision = "0070"
branch_labels = None
depends_on = None

STATUSES = "'queued', 'running', 'ready', 'partial', 'failed'"
SOURCES = "'text', 'qianfan'"


def scan_key(table: str) -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "scan_id"],
        ["document_scans.tenant_id", "document_scans.id"],
        name=op.f(f"fk_{table}_tenant_id_scan_id_document_scans"),
        ondelete="CASCADE",
    )


def uploader() -> sa.ForeignKeyConstraint:
    return sa.ForeignKeyConstraint(
        ["tenant_id", "uploaded_by_id"],
        ["accounts.tenant_id", "accounts.id"],
        name=op.f("fk_document_scans_tenant_id_uploaded_by_id_accounts"),
    )


def upgrade() -> None:
    op.create_table(
        "document_scans",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("uploaded_by_id", sa.Uuid(), nullable=True),
        sa.Column("storage_key", sa.Text(), nullable=False),
        sa.Column("sha256", sa.Text(), nullable=False),
        sa.Column("filename", sa.Text(), nullable=False),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("byte_size", sa.BigInteger(), nullable=False),
        sa.Column("page_count", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("pages_done", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("billed_pages", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column("prompt_tokens", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        sa.Column(
            "completion_tokens", sa.BigInteger(), server_default=sa.text("0"), nullable=False
        ),
        *stamps(),
        *company_keys("document_scans", account=False),
        uploader(),
        sa.CheckConstraint(f"status IN ({STATUSES})", name=op.f("ck_document_scans_status")),
        sa.CheckConstraint(
            "length(filename) BETWEEN 1 AND 200", name=op.f("ck_document_scans_filename")
        ),
        sa.CheckConstraint("length(sha256) = 64", name=op.f("ck_document_scans_sha256")),
        sa.CheckConstraint(
            "byte_size > 0 AND byte_size <= 104857600", name=op.f("ck_document_scans_byte_size")
        ),
        sa.CheckConstraint(
            "page_count BETWEEN 1 AND 250", name=op.f("ck_document_scans_page_count")
        ),
        sa.CheckConstraint("pages_done >= 0", name=op.f("ck_document_scans_pages_done")),
        sa.CheckConstraint("billed_pages >= 0", name=op.f("ck_document_scans_billed_pages")),
        sa.CheckConstraint(
            "prompt_tokens >= 0 AND completion_tokens >= 0",
            name=op.f("ck_document_scans_tokens"),
        ),
    )
    op.create_index(
        "ix_document_scans_tenant_id_created_at",
        "document_scans",
        ["tenant_id", "created_at"],
    )
    op.create_index(
        "ix_document_scans_tenant_id_sha256", "document_scans", ["tenant_id", "sha256"]
    )
    op.create_index(
        "ix_document_scans_tenant_id_status", "document_scans", ["tenant_id", "status"]
    )
    enable_tenant_rls("document_scans")
    grant_app("document_scans", "crud")
    audit("document_scans")
    op.create_table(
        "document_scan_pages",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("tenant_id", sa.Uuid(), nullable=False),
        sa.Column("scan_id", sa.Uuid(), nullable=False),
        sa.Column("page_number", sa.BigInteger(), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("truncated", sa.Boolean(), server_default=sa.text("false"), nullable=False),
        sa.Column("tokens", sa.BigInteger(), server_default=sa.text("0"), nullable=False),
        *stamps(),
        *company_keys("document_scan_pages", account=False),
        scan_key("document_scan_pages"),
        sa.CheckConstraint(f"source IN ({SOURCES})", name=op.f("ck_document_scan_pages_source")),
        sa.CheckConstraint(
            "page_number >= 1", name=op.f("ck_document_scan_pages_page_number")
        ),
        sa.CheckConstraint("tokens >= 0", name=op.f("ck_document_scan_pages_tokens")),
        sa.UniqueConstraint(
            "tenant_id",
            "scan_id",
            "page_number",
            name=op.f("uq_document_scan_pages_tenant_id_scan_id_page_number"),
        ),
    )
    enable_tenant_rls("document_scan_pages")
    grant_app("document_scan_pages", "crud")


def downgrade() -> None:
    op.drop_table("document_scan_pages")
    op.execute("DROP TRIGGER IF EXISTS audit ON document_scans")
    op.drop_table("document_scans")
