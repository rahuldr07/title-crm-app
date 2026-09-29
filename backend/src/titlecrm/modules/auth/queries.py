from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.auth.flows import second_factor_required
from titlecrm.modules.auth.models import SecondFactorReset
from titlecrm.modules.auth.schemas import SecondFactorResetOut, SignInPolicyOut


async def sign_in_policy(ctx: RequestContext) -> SignInPolicyOut:
    ctx.require("auth.sign_in_policy.manage")
    return SignInPolicyOut(second_factor_required=await second_factor_required(ctx))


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
