from uuid import uuid7

from sqlalchemy import delete, func, select, text

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict
from titlecrm.core.jobs import defer, in_flight
from titlecrm.modules.reports import builders, rules
from titlecrm.modules.reports.models import ReportExport
from titlecrm.modules.reports.presenting import present_export
from titlecrm.modules.reports.rules import ExportStatus
from titlecrm.modules.reports.schemas import ExportCreate, ExportOut

RUN_JOB = "reports.run_export"
LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")


async def create_export(ctx: RequestContext, body: ExportCreate) -> ExportOut:
    ctx.require("reports.export")
    await ctx.set_command("reports.export")
    if ctx.user_id is None:
        raise Conflict("reports.people_only", "Only a signed-in person can ask for an export.")
    group, first, last = await builders.resolve(ctx, body.kind, body)
    await ctx.db.execute(LOCK, {"key": f"reports.export:{ctx.tenant_id}:{ctx.user_id}"})
    await ctx.db.execute(delete(ReportExport).where(ReportExport.expires_at <= ctx.now))
    waiting = await ctx.db.scalar(
        select(func.count()).where(
            ReportExport.requested_by_id == ctx.user_id,
            ReportExport.status == ExportStatus.QUEUED,
            in_flight(RUN_JOB, "export_id", ReportExport.id),
        )
    )
    if (waiting or 0) >= rules.PENDING_MOST:
        raise Conflict("reports.too_many_waiting", "Wait for your earlier exports to finish.")
    made = ReportExport(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        kind=body.kind,
        grouping=group,
        since=first,
        until=last,
        client_id=body.client_id,
        product_id=body.product_id,
        format=body.format,
        status=ExportStatus.QUEUED,
        requested_by_id=ctx.user_id,
        capabilities=sorted(ctx.capabilities),
        expires_at=ctx.now + rules.EXPORT_KEPT,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await defer(ctx, RUN_JOB, export_id=made.id)
    return present_export(made)
