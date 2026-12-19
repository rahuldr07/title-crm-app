from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.appearance.models import AppearanceChoice
from titlecrm.modules.appearance.rules import DEFAULT
from titlecrm.modules.appearance.schemas import AppearanceOut


async def appearance(ctx: RequestContext) -> AppearanceOut:
    ctx.require_member()
    found = await ctx.db.scalar(
        select(AppearanceChoice).where(AppearanceChoice.account_id == ctx.user_id)
    )
    if found is None:
        return AppearanceOut(layout=DEFAULT, chosen=False, updated_at=None)
    return AppearanceOut(layout=found.layout, chosen=True, updated_at=found.updated_at)
