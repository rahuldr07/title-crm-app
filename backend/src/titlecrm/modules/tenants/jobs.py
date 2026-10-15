import logging
from dataclasses import replace
from datetime import datetime
from typing import Any, cast
from uuid import UUID

from procrastinate import JobContext
from sqlalchemy import text, update

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import ENGINE, Work, app, default_engine, defer, task
from titlecrm.modules.tenants import archive, events, rules
from titlecrm.modules.tenants.models import CompanyExport, Tenant
from titlecrm.modules.tenants.rules import ExportStatus

log = logging.getLogger("titlecrm.tenants")

ERASE = text("SELECT * FROM platform_erase_batch(:tenant, :order, :batch)")
SWEEP = text("SELECT * FROM platform_offboarding_sweep()")
EXPIRE = text("SELECT * FROM platform_expire_exports()")
DELETE_JOB = "tenants.delete_company"


def stamp(now: datetime) -> str:
    return now.strftime("%Y%m%d-%H%M%S")


async def fail(work: Work, export_id: UUID, message: str) -> None:
    async with work.write() as ctx:
        await ctx.db.execute(
            update(CompanyExport)
            .where(CompanyExport.id == export_id, CompanyExport.status == ExportStatus.QUEUED)
            .values(status=ExportStatus.FAILED, error=message)
        )


@task("tenants.run_export", attempts=1)
async def run_export(work: Work, export_id: UUID, company: UUID) -> None:
    scoped = Work(replace(work.ctx, scope=Scope.TENANT, tenant_id=company), work.engine)
    try:
        async with scoped.read() as ctx:
            row = await ctx.db.get(CompanyExport, export_id)
            if row is None or row.status is not ExportStatus.QUEUED:
                return
            tenant = await ctx.db.get(Tenant, company)
            if tenant is None:
                return
            built = await archive.build(ctx, tenant.name, tenant.slug)
            name = f"{tenant.slug}-{stamp(ctx.now)}.zip"
    except archive.ExportTooLarge:
        limit = rules.EXPORT_BYTES // (1024 * 1024)
        await fail(scoped, export_id, f"The export is larger than {limit} MB and was not kept.")
        return
    except Exception:
        await fail(scoped, export_id, "The export could not be built.")
        raise
    async with scoped.write() as ctx:
        await ctx.db.execute(
            update(CompanyExport)
            .where(CompanyExport.id == export_id, CompanyExport.status == ExportStatus.QUEUED)
            .values(
                status=ExportStatus.DONE,
                filename=name,
                content=built.content,
                size_bytes=len(built.content),
                sha256=built.sha256,
                table_count=built.tables,
                row_count=built.rows,
                completed_at=ctx.now,
            )
        )


@task(DELETE_JOB, attempts=5)
async def delete_company(work: Work, company: UUID) -> None:
    removed = 0
    for _ in range(rules.ERASE_ROUNDS):
        async with work.write() as ctx:
            await ctx.set_command("tenants.erase", "Scheduled deletion after export")
            row = (
                await ctx.db.execute(
                    ERASE,
                    {
                        "tenant": company,
                        "order": archive.erase_order(),
                        "batch": rules.ERASE_BATCH,
                    },
                )
            ).one()
            removed += row.deleted
            if row.outcome in {"refused", "missing"}:
                log.error("deletion of %s refused: %s", company, row.outcome)
                return
            if row.outcome == "done":
                await events.note(ctx, "tenant.deleted", company, {"rows_removed": removed})
                return
    async with work.write() as ctx:
        await defer(ctx, DELETE_JOB, company=company)


async def sweep(context: JobContext, timestamp: int) -> None:
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tenants.offboarding_sweep"))
    async with transaction(ENGINE.get() or default_engine(), platform) as ctx:
        await ctx.set_command("tenants.offboarding_sweep")
        rows = (await ctx.db.execute(SWEEP)).all()
        await ctx.db.execute(EXPIRE)
        for row in rows:
            if row.state == "due":
                await events.note(ctx, "tenant.deletion_due", row.company, {})
            else:
                await defer(
                    ctx,
                    DELETE_JOB,
                    queueing_lock=f"{DELETE_JOB}:{row.company}",
                    company=row.company,
                )


app.periodic(cron="23 * * * *")(
    cast(
        "Any",
        app.task(
            name="tenants.offboarding_sweep",
            queueing_lock="tenants.offboarding_sweep",
            pass_context=True,
        )(sweep),
    )
)
