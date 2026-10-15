from dataclasses import replace
from datetime import timedelta
from uuid import uuid7

from sqlalchemy import select, text, update
from sqlalchemy.exc import DBAPIError

from titlecrm.core.context import RequestContext
from titlecrm.core.devices import clean_user_agent, device_label
from titlecrm.core.errors import Conflict, Forbidden, NotFound
from titlecrm.core.middleware import ORIGIN
from titlecrm.core.security import record, watch
from titlecrm.modules.auth.flows import new_token, signed_in_account
from titlecrm.modules.auth.models import AccountSession, SupportAccessGrant
from titlecrm.modules.auth.rules import RevokedBecause
from titlecrm.modules.auth.schemas import (
    ImpersonationCreate,
    ImpersonationOut,
    SupportAccessCreate,
    SupportAccessOut,
)

START = text(
    "SELECT * FROM start_impersonation(:tenant, :account, :hash, :reason, :minutes,"
    " CAST(:ip AS inet), :device, :agent)"
)
END = text("SELECT end_impersonation(:session)")
UNAVAILABLE = (
    "That company has not allowed support access right now, or that person is not available."
)
NOT_SUPPORT = "Only platform support staff can start a support session."


async def start(ctx: RequestContext, body: ImpersonationCreate) -> tuple[ImpersonationOut, str]:
    ctx.require("platform.impersonate")
    ctx.require_passkey_session()
    ctx.require_step_up()
    await ctx.set_command("auth.start_impersonation", body.reason)
    raw, hashed = new_token()
    origin = ORIGIN.get()
    agent = clean_user_agent(origin.user_agent if origin else None)
    try:
        row = (
            await ctx.db.execute(
                START,
                {
                    "tenant": body.tenant_id,
                    "account": body.account_id,
                    "hash": hashed,
                    "reason": body.reason.strip(),
                    "minutes": body.minutes,
                    "ip": origin.ip_address if origin else None,
                    "device": device_label(agent),
                    "agent": agent,
                },
            )
        ).one_or_none()
    except DBAPIError as error:
        if getattr(error.orig, "sqlstate", None) == "42501":
            raise Forbidden("auth.not_platform_staff", NOT_SUPPORT) from error
        raise
    if row is None:
        raise NotFound("auth.support_unavailable", UNAVAILABLE)
    await watch(replace(ctx, tenant_id=body.tenant_id))
    return ImpersonationOut(
        tenant_id=body.tenant_id, account_id=body.account_id, expires_at=row.expires_at
    ), raw


async def end(ctx: RequestContext) -> None:
    if ctx.impersonation is None or ctx.session_id is None:
        raise Conflict("auth.not_impersonating", "This is not a support session.")
    await ctx.db.execute(END, {"session": ctx.session_id})


async def grant_access(ctx: RequestContext, body: SupportAccessCreate) -> SupportAccessOut:
    ctx.require("auth.support_access.manage")
    ctx.require_step_up()
    await ctx.set_command("auth.grant_support_access", body.note)
    made = SupportAccessGrant(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        granted_by=signed_in_account(ctx),
        note=body.note,
        expires_at=ctx.now + timedelta(hours=body.hours),
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await record(
        ctx, "support_access.granted", ctx.user_id, {"grant": str(made.id), "hours": body.hours}
    )
    return grant_out(made)


async def revoke_access(ctx: RequestContext) -> int:
    ctx.require("auth.support_access.manage")
    ctx.require_step_up()
    await ctx.set_command("auth.revoke_support_access")
    revoked = (
        await ctx.db.scalars(
            update(SupportAccessGrant)
            .where(SupportAccessGrant.revoked_at.is_(None), SupportAccessGrant.expires_at > ctx.now)
            .values(revoked_at=ctx.now, revoked_by=signed_in_account(ctx))
            .returning(SupportAccessGrant.id)
        )
    ).all()
    ended = (
        await ctx.db.scalars(
            update(AccountSession)
            .where(
                AccountSession.impersonation.is_not(None),
                AccountSession.revoked_at.is_(None),
            )
            .values(revoked_at=ctx.now, revoked_reason=RevokedBecause.ADMIN_REVOKED)
            .returning(AccountSession.id)
        )
    ).all()
    await record(
        ctx,
        "support_access.revoked",
        ctx.user_id,
        {"grants": len(revoked), "sessions": len(ended)},
    )
    return len(ended)


async def open_grants(ctx: RequestContext) -> list[SupportAccessOut]:
    ctx.require("auth.support_access.manage")
    rows = await ctx.db.scalars(
        select(SupportAccessGrant)
        .order_by(SupportAccessGrant.created_at.desc(), SupportAccessGrant.id.desc())
        .limit(50)
    )
    return [grant_out(row) for row in rows]


def grant_out(row: SupportAccessGrant) -> SupportAccessOut:
    return SupportAccessOut(
        id=row.id,
        granted_by=row.granted_by,
        note=row.note,
        expires_at=row.expires_at,
        revoked_at=row.revoked_at,
        created_at=row.created_at,
    )
