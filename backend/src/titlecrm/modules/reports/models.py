from datetime import date, datetime
from uuid import UUID

from sqlalchemy import CheckConstraint, ForeignKeyConstraint, Index, LargeBinary, Text, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from titlecrm.core.orm import Choice, CompanyRecord, company_table_args, one_of
from titlecrm.modules.reports.rules import (
    EXPORT_BYTES,
    ExportFormat,
    ExportStatus,
    Grouping,
    ReportKind,
)


class ReportExport(CompanyRecord):
    __tablename__ = "report_exports"
    __table_args__ = company_table_args(
        ForeignKeyConstraint(
            ["tenant_id", "requested_by_id"], ["accounts.tenant_id", "accounts.id"]
        ),
        Index(
            "ix_report_exports_tenant_id_requested_by_id_created_at",
            "tenant_id",
            "requested_by_id",
            "created_at",
        ),
        Index("ix_report_exports_tenant_id_expires_at", "tenant_id", "expires_at"),
        one_of("kind", ReportKind),
        one_of("grouping", Grouping),
        one_of("format", ExportFormat),
        one_of("status", ExportStatus),
        CheckConstraint("since <= until", name="window"),
        CheckConstraint(f"size_bytes BETWEEN 0 AND {EXPORT_BYTES}", name="size"),
        CheckConstraint(
            "(status = 'done') = (content IS NOT NULL AND size_bytes IS NOT NULL"
            " AND filename IS NOT NULL AND completed_at IS NOT NULL)",
            name="done_has_file",
        ),
        audited=False,
    )

    kind: Mapped[ReportKind] = mapped_column(Choice(ReportKind))
    grouping: Mapped[Grouping] = mapped_column(Choice(Grouping))
    since: Mapped[date]
    until: Mapped[date]
    client_id: Mapped[UUID | None]
    product_id: Mapped[UUID | None]
    format: Mapped[ExportFormat] = mapped_column(Choice(ExportFormat))
    status: Mapped[ExportStatus] = mapped_column(Choice(ExportStatus))
    requested_by_id: Mapped[UUID]
    capabilities: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    note: Mapped[str | None]
    error: Mapped[str | None]
    filename: Mapped[str | None]
    content: Mapped[bytes | None] = mapped_column(LargeBinary())
    size_bytes: Mapped[int | None]
    completed_at: Mapped[datetime | None]
    expires_at: Mapped[datetime]
