import logging
from dataclasses import replace
from datetime import UTC, datetime, timedelta

from procrastinate import JobContext
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import Scope, platform_context
from titlecrm.core.database import transaction
from titlecrm.core.dates import next_occurrence, zone
from titlecrm.core.jobs import current_engine, defer, periodic

log = logging.getLogger("titlecrm.schedules")

CLAIM = text(
    "SELECT id, tenant_id, job, local_time, days, time_zone FROM claim_due_schedules(:now, :limit)"
)
ADVANCE = text("SELECT advance_schedule(:id, :next)")


async def dispatch_due(engine: AsyncEngine, now: datetime, limit: int = 500) -> int:
    async with transaction(engine, platform_context("schedules.dispatch", now)) as ctx:
        due = (await ctx.db.execute(CLAIM, {"now": now, "limit": limit})).all()
        for row in due:
            company = replace(ctx, scope=Scope.TENANT, tenant_id=row.tenant_id)
            try:
                await defer(company, row.job)
            except ValueError:
                log.exception("schedule %s names no registered job %s", row.id, row.job)
            try:
                upcoming = next_occurrence(now, row.local_time, row.days, zone(row.time_zone))
            except ValueError:
                log.exception("schedule %s has an unusable time or zone; retrying tomorrow", row.id)
                upcoming = now + timedelta(days=1)
            await ctx.db.execute(ADVANCE, {"id": row.id, "next": upcoming})
    return len(due)


@periodic("schedules.dispatch", "* * * * *")
async def dispatch(context: JobContext, timestamp: int) -> None:
    await dispatch_due(current_engine(), datetime.now(UTC))
