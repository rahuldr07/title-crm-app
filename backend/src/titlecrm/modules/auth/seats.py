from sqlalchemy import func, select, text

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import refused
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.auth.rules import seat_refusal

SEAT_LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
LIMIT = text("SELECT seats FROM tenants WHERE id = :tenant")
HOLDING = (AccountStatus.ACTIVE, AccountStatus.INVITED)


async def seats_in_use(ctx: RequestContext) -> int:
    found = await ctx.db.scalar(
        select(func.count()).select_from(Account).where(Account.status.in_(HOLDING))
    )
    return found or 0


async def claim_seat(ctx: RequestContext) -> None:
    await ctx.db.execute(SEAT_LOCK, {"key": f"seats:{ctx.tenant_id}"})
    limit = await ctx.db.scalar(LIMIT, {"tenant": ctx.tenant_id})
    refusal = seat_refusal(await seats_in_use(ctx), limit or 0)
    if refusal is not None:
        raise refused(refusal)
