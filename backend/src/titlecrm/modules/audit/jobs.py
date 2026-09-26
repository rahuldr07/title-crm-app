import logging
from typing import Any, cast

from procrastinate import JobContext
from sqlalchemy import text

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import ENGINE, app, default_engine

log = logging.getLogger("titlecrm.audit")

EXTEND = text("SELECT extend_audit_partitions(:months)")
LOCK_TIMEOUT = text("SET LOCAL lock_timeout = '5s'")
AHEAD = 12


async def extend_partitions(context: JobContext, timestamp: int) -> None:
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("audit.extend_partitions"))
    async with transaction(ENGINE.get() or default_engine(), platform) as ctx:
        await ctx.db.execute(LOCK_TIMEOUT)
        stray = (await ctx.db.execute(EXTEND, {"months": AHEAD})).scalar_one()
    if stray:
        log.error("audit_log_default holds %s rows; add the partitions they belong to", stray)


app.periodic(cron="17 3 * * *")(
    cast(
        "Any",
        app.task(
            name="audit.extend_partitions",
            queueing_lock="audit.extend_partitions",
            pass_context=True,
        )(extend_partitions),
    )
)
