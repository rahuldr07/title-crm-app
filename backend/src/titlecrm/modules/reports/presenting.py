from titlecrm.modules.reports.models import ReportExport
from titlecrm.modules.reports.schemas import ExportOut


def present_export(row: ReportExport) -> ExportOut:
    return ExportOut(
        id=row.id,
        kind=row.kind,
        group=row.grouping,
        since=row.since,
        until=row.until,
        status=row.status,
        format=row.format,
        note=row.note,
        error=row.error,
        filename=row.filename,
        size_bytes=row.size_bytes,
        requested_at=row.created_at,
        completed_at=row.completed_at,
        expires_at=row.expires_at,
    )
