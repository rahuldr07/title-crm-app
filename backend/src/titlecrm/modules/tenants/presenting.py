from typing import Any

from titlecrm.modules.tenants.models import CompanyExport
from titlecrm.modules.tenants.rules import ExportStatus
from titlecrm.modules.tenants.schemas import ExportOut


def present_export(row: Any) -> ExportOut:
    return ExportOut(
        id=row.id,
        status=ExportStatus(row.status),
        note=row.note,
        error=row.error,
        filename=row.filename,
        size_bytes=row.size_bytes,
        sha256=row.sha256,
        tables=row.table_count,
        rows=row.row_count,
        requested_at=row.requested_at,
        completed_at=row.completed_at,
        downloaded_at=row.downloaded_at,
        expires_at=row.expires_at,
    )


def present_row(row: CompanyExport) -> ExportOut:
    return ExportOut(
        id=row.id,
        status=row.status,
        note=row.note,
        error=row.error,
        filename=row.filename,
        size_bytes=row.size_bytes,
        sha256=row.sha256,
        tables=row.table_count,
        rows=row.row_count,
        requested_at=row.created_at,
        completed_at=row.completed_at,
        downloaded_at=row.downloaded_at,
        expires_at=row.expires_at,
    )
