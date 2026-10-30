from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.auth.flows import live_sessions, second_factor_required
from titlecrm.modules.auth.history import events_page, page_of, with_names
from titlecrm.modules.auth.models import Account, SecondFactorReset, SecurityEvent, SignInPolicy
from titlecrm.modules.auth.schemas import (
    SecondFactorResetOut,
    SecurityEventFilter,
    SecurityEventPage,
    SessionOut,
    SignInPolicyOut,
)


async def sign_in_policy(ctx: RequestContext) -> SignInPolicyOut:
    ctx.require("auth.sign_in_policy.manage")
    codes = await ctx.db.scalar(select(SignInPolicy.email_code_new_devices))
    return SignInPolicyOut(
        second_factor_required=await second_factor_required(ctx),
        email_code_new_devices=True if codes is None else codes,
    )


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


async def security_log(ctx: RequestContext, wanted: SecurityEventFilter) -> SecurityEventPage:
    ctx.require("audit.view")
    query = with_names()
    if wanted.account_id is not None:
        query = query.where(SecurityEvent.account_id == wanted.account_id)
    if wanted.kind:
        query = query.where(SecurityEvent.kind.startswith(wanted.kind, autoescape=True))
    if wanted.since is not None:
        query = query.where(SecurityEvent.created_at >= wanted.since)
    if wanted.until is not None:
        query = query.where(SecurityEvent.created_at < wanted.until)
    return await events_page(ctx, page_of(query, wanted), wanted.limit)


async def account_sessions(ctx: RequestContext, account: UUID) -> list[SessionOut]:
    ctx.require("auth.sessions.revoke")
    if await ctx.db.scalar(select(Account.id).where(Account.id == account)) is None:
        raise NotFound("auth.account_not_found", "There is no such account in this company.")
    return await live_sessions(ctx, account)
