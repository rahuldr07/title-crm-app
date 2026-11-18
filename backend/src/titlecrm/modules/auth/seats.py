from sqlalchemy import func, select, text

from titlecrm.core.context import RequestContext
from titlecrm.core.database import advisory_lock
from titlecrm.core.errors import refused
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.auth.rules import seat_refusal

LIMIT = text("SELECT seats FROM tenants WHERE id = :tenant")
HOLDING = (AccountStatus.ACTIVE, AccountStatus.INVITED)


async def seats_in_use(ctx: RequestContext) -> int:
    found = await ctx.db.scalar(
        select(func.count()).select_from(Account).where(Account.status.in_(HOLDING))
    )
    return found or 0


async def claim_seat(ctx: RequestContext) -> None:
    await advisory_lock(ctx, f"seats:{ctx.tenant_id}")
    limit = await ctx.db.scalar(LIMIT, {"tenant": ctx.tenant_id})
    refusal = seat_refusal(await seats_in_use(ctx), limit or 0)
    if refusal is not None:
        raise refused(refusal)
