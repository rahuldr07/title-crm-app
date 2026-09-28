from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.auth.models import SecondFactorReset
from titlecrm.modules.auth.schemas import SecondFactorResetOut


async def open_resets(ctx: RequestContext) -> list[SecondFactorResetOut]:
    ctx.require("auth.second_factors.reset")
    rows = await ctx.db.scalars(
        select(SecondFactorReset)
        .where(
            SecondFactorReset.completed_at.is_(None),
            SecondFactorReset.cancelled_at.is_(None),
            SecondFactorReset.expires_at > ctx.now,
        )
        .order_by(SecondFactorReset.created_at.desc(), SecondFactorReset.id.desc())
    )
    return [SecondFactorResetOut.model_validate(row, from_attributes=True) for row in rows]
