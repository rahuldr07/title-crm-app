import logging

from procrastinate import JobContext
from sqlalchemy import text

from titlecrm.core.context import platform_context
from titlecrm.core.database import transaction
from titlecrm.core.jobs import current_engine, periodic

log = logging.getLogger("titlecrm.audit")

EXTEND = text("SELECT extend_audit_partitions(:months)")
LOCK_TIMEOUT = text("SET LOCAL lock_timeout = '5s'")
AHEAD = 12


@periodic("audit.extend_partitions", "17 3 * * *")
async def extend_partitions(context: JobContext, timestamp: int) -> None:
    async with transaction(current_engine(), platform_context("audit.extend_partitions")) as ctx:
        await ctx.db.execute(LOCK_TIMEOUT)
        stray = (await ctx.db.execute(EXTEND, {"months": AHEAD})).scalar_one()
    if stray:
        log.error("audit_log_default holds %s rows; add the partitions they belong to", stray)
