from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.documents.rules import MAX_PAGES, PageSource, ScanEventKind, ScanStatus


def to_account(local: str) -> ForeignKeyConstraint:
    return ForeignKeyConstraint(
        ["tenant_id", local], ["accounts.tenant_id", "accounts.id"]
    )


class DocumentScan(CompanyRecord):
    __tablename__ = "document_scans"
    __table_args__ = company_table_args(
        to_account("uploaded_by_id"),
        one_of("status", ScanStatus),
        CheckConstraint("length(filename) BETWEEN 1 AND 200", name="filename"),
        CheckConstraint("length(sha256) = 64", name="sha256"),
        CheckConstraint("byte_size > 0 AND byte_size <= 104857600", name="byte_size"),
        CheckConstraint(f"page_count BETWEEN 1 AND {MAX_PAGES}", name="page_count"),
        CheckConstraint("pages_done >= 0", name="pages_done"),
        CheckConstraint("billed_pages >= 0", name="billed_pages"),
        CheckConstraint("prompt_tokens >= 0 AND completion_tokens >= 0", name="tokens"),
        Index("ix_document_scans_tenant_id_created_at", "tenant_id", "created_at"),
        Index("ix_document_scans_tenant_id_sha256", "tenant_id", "sha256"),
        Index("ix_document_scans_tenant_id_status", "tenant_id", "status"),
    )

    uploaded_by_id: Mapped[UUID | None]
    storage_key: Mapped[str]
    sha256: Mapped[str]
    filename: Mapped[str]
    content_type: Mapped[str]
    byte_size: Mapped[int]
    page_count: Mapped[int]
    status: Mapped[ScanStatus] = mapped_column(Choice(ScanStatus))
    error: Mapped[str | None]
    model: Mapped[str]
    pages_done: Mapped[int] = mapped_column(server_default=text("0"))
    billed_pages: Mapped[int] = mapped_column(server_default=text("0"))
    prompt_tokens: Mapped[int] = mapped_column(server_default=text("0"))
    completion_tokens: Mapped[int] = mapped_column(server_default=text("0"))


class DocumentScanPage(CompanyRecord):
    __tablename__ = "document_scan_pages"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "scan_id"],
            ["document_scans.tenant_id", "document_scans.id"],
            ondelete="CASCADE",
        ),
        one_of("source", PageSource),
        CheckConstraint("page_number >= 1", name="page_number"),
        CheckConstraint("tokens >= 0", name="tokens"),
        UniqueConstraint("tenant_id", "scan_id", "page_number"),
        audited=False,
    )

    scan_id: Mapped[UUID]
    page_number: Mapped[int]
    source: Mapped[PageSource] = mapped_column(Choice(PageSource))
    text: Mapped[str]
    truncated: Mapped[bool] = mapped_column(server_default=text("false"))
    tokens: Mapped[int] = mapped_column(server_default=text("0"))


class DocumentScanEvent(CompanyRecord):
    __tablename__ = "document_scan_events"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "scan_id"],
            ["document_scans.tenant_id", "document_scans.id"],
            ondelete="CASCADE",
        ),
        one_of("kind", ScanEventKind),
        CheckConstraint("seq >= 1", name="seq"),
        CheckConstraint("page_number IS NULL OR page_number >= 1", name="page_number"),
        CheckConstraint("elapsed_ms IS NULL OR elapsed_ms >= 0", name="elapsed_ms"),
        CheckConstraint("tokens IS NULL OR tokens >= 0", name="tokens"),
        CheckConstraint("note IS NULL OR length(note) <= 200", name="note"),
        UniqueConstraint("tenant_id", "scan_id", "seq"),
        audited=False,
    )

    scan_id: Mapped[UUID]
    seq: Mapped[int]
    kind: Mapped[ScanEventKind] = mapped_column(Choice(ScanEventKind))
    page_number: Mapped[int | None]
    elapsed_ms: Mapped[int | None]
    tokens: Mapped[int | None]
    note: Mapped[str | None]
