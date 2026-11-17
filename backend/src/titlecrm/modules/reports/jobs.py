import logging
from dataclasses import dataclass, replace
from uuid import UUID

from sqlalchemy import delete, update

from titlecrm.core.context import UserActor
from titlecrm.core.jobs import Work, task
from titlecrm.modules.reports import builders, files, rules
from titlecrm.modules.reports.models import ReportExport
from titlecrm.modules.reports.rules import ExportStatus, ReportKind
from titlecrm.modules.reports.schemas import ReportFilter

log = logging.getLogger("titlecrm.reports")


@dataclass(frozen=True, slots=True)
class Made:
    content: bytes
    filename: str


async def fail(work: Work, export_id: UUID, message: str) -> None:
    async with work.write() as ctx:
        await ctx.db.execute(
            update(ReportExport)
            .where(ReportExport.id == export_id, ReportExport.status == ExportStatus.QUEUED)
            .values(status=ExportStatus.FAILED, error=message)
        )


async def build_file(work: Work, export_id: UUID) -> Made | None:
    async with work.read() as ctx:
        row = await ctx.db.get(ReportExport, export_id)
        if row is None or row.status is not ExportStatus.QUEUED:
            return None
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
        columns, rows, total = await builders.build(scope, row.kind, row.grouping)
        shown = [*rows, total] if total is not None else rows
        content = files.render(row.format, columns, shown)
        if row.kind is ReportKind.AGING:
            stem = f"aging-{row.created_at.date().isoformat()}"
        else:
            stem = f"{row.kind.value}-{row.since.isoformat()}-{row.until.isoformat()}"
        return Made(content, f"{stem}.{row.format.value}")


@task("reports.run_export", attempts=3)
async def run_export(work: Work, export_id: UUID) -> None:
    try:
        made = await build_file(work, export_id)
    except Exception as error:
        log.error("export %s could not be built: %s", export_id, type(error).__name__)
        await fail(work, export_id, "The export could not be built. Try again or narrow it.")
        return
    if made is None:
        return
    if len(made.content) > rules.EXPORT_BYTES:
        await fail(work, export_id, "The export is too large. Narrow the dates or filters.")
        return
    async with work.write() as ctx:
        await ctx.db.execute(
            update(ReportExport)
            .where(ReportExport.id == export_id, ReportExport.status == ExportStatus.QUEUED)
            .values(
                status=ExportStatus.DONE,
                filename=made.filename,
                content=made.content,
                size_bytes=len(made.content),
                completed_at=ctx.now,
            )
        )


@task("reports.purge_exports", attempts=3)
async def purge_exports(work: Work) -> None:
    async with work.write() as ctx:
        await ctx.set_command("reports.purge_exports")
        await ctx.db.execute(delete(ReportExport).where(ReportExport.expires_at <= ctx.now))
