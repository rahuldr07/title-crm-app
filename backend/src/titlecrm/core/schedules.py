import logging
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from procrastinate import JobContext
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.dates import next_occurrence, zone
from titlecrm.core.jobs import ENGINE, app, default_engine, defer

log = logging.getLogger("titlecrm.schedules")

CLAIM = text(
    "SELECT id, tenant_id, job, local_time, days, time_zone FROM claim_due_schedules(:now, :limit)"
)
ADVANCE = text("SELECT advance_schedule(:id, :next)")


async def dispatch_due(engine: AsyncEngine, now: datetime, limit: int = 500) -> int:
    platform = RequestContext(
        scope=Scope.PLATFORM, actor=SystemActor("schedules.dispatch"), now=now
    )
    async with transaction(engine, platform) as ctx:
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


async def dispatch(context: JobContext, timestamp: int) -> None:
    await dispatch_due(ENGINE.get() or default_engine(), datetime.now(UTC))


app.periodic(cron="* * * * *")(
    cast(
        "Any",
        app.task(name="schedules.dispatch", queueing_lock="schedules.dispatch", pass_context=True)(
            dispatch
        ),
    )
)
