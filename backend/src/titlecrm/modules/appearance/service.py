from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.modules.appearance import queries
from titlecrm.modules.appearance.models import AppearanceChoice
from titlecrm.modules.appearance.schemas import AppearanceChange, AppearanceOut


async def change(ctx: RequestContext, body: AppearanceChange) -> AppearanceOut:
    ctx.require_member()
    await ctx.set_command("appearance.change")
    statement = insert(AppearanceChoice).values(
        tenant_id=ctx.tenant_id, account_id=ctx.user_id, layout=body.layout
    )
    await ctx.db.execute(
        statement.on_conflict_do_update(
            index_elements=["tenant_id", "account_id"],
            set_={"layout": body.layout, "updated_at": ctx.now},
        )
    )
    return await queries.appearance(ctx)
