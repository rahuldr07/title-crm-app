import logging

from procrastinate import JobContext
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope, SystemActor, platform_context
from titlecrm.core.database import transaction
from titlecrm.core.jobs import current_engine, periodic
from titlecrm.modules.permissions.membership import expire_due

log = logging.getLogger("titlecrm.permissions")

NAME = "permissions.expire_roles"
EXPIRED = text("SELECT tenant_id FROM expired_role_members()")


async def sweep(engine: AsyncEngine) -> int:
    async with transaction(engine, platform_context(NAME), read_only=True) as ctx:
        companies = list(await ctx.db.scalars(EXPIRED))
    total = 0
    for company in companies:
        scoped = RequestContext(scope=Scope.TENANT, actor=SystemActor(NAME), tenant_id=company)
        async with transaction(engine, scoped) as ctx:
            await ctx.set_command(NAME)
            ended = await expire_due(ctx)
        log.info("ended %s second roles in company %s", ended, company)
        total += ended
    return total


@periodic(NAME, "7 * * * *")
async def expire_roles(context: JobContext, timestamp: int) -> None:
    await sweep(current_engine())
