from dataclasses import replace
from uuid import UUID

from sqlalchemy import update

from titlecrm.core.context import UserActor
from titlecrm.core.jobs import Work, task
from titlecrm.modules.reports import builders, files, rules
from titlecrm.modules.reports.models import ReportExport
from titlecrm.modules.reports.rules import ExportStatus
from titlecrm.modules.reports.schemas import ReportFilter


@task("reports.run_export", attempts=3)
async def run_export(work: Work, export_id: UUID) -> None:
    async with work.read() as ctx:
        row = await ctx.db.get(ReportExport, export_id)
        if row is None or row.status is not ExportStatus.QUEUED:
            return
        acting = replace(
            ctx,
            actor=UserActor(row.requested_by_id),
            capabilities=frozenset(row.capabilities),
        )
        wanted = ReportFilter.model_construct(
            group=row.grouping,
            since=row.since,
            until=row.until,
            client_id=row.client_id,
            product_id=row.product_id,
        )
        scope = await builders.scoped(acting, row.since, row.until, wanted)
        built = await builders.build(scope, row.kind, row.grouping)
        columns, rows, total = built
        shown = [*rows, total] if total is not None else rows
        chosen, content, note = files.render(row.format, columns, shown)
        stem = f"{row.kind.value}-{row.since.isoformat()}-{row.until.isoformat()}"
        filename = f"{stem}.{chosen.value}"
        asked = row.format
    if len(content) > rules.EXPORT_BYTES:
        async with work.write() as ctx:
            await ctx.db.execute(
                update(ReportExport)
                .where(ReportExport.id == export_id)
                .values(
                    status=ExportStatus.FAILED,
                    error="The export is too large. Narrow the dates or filters.",
                )
            )
        return
    async with work.write() as ctx:
        await ctx.db.execute(
            update(ReportExport)
            .where(ReportExport.id == export_id, ReportExport.status == ExportStatus.QUEUED)
            .values(
                status=ExportStatus.DONE,
                format=chosen,
                note=note if chosen is not asked else None,
                filename=filename,
                content=content,
                size_bytes=len(content),
                completed_at=ctx.now,
            )
        )
