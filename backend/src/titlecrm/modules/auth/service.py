from uuid import UUID, uuid7

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound, TooMany
from titlecrm.core.security import record
from titlecrm.modules.auth.flows import end_sign_ins, revoke_links
from titlecrm.modules.auth.links import recent_links, send_link
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.auth.rules import LinkPurpose, may_send, normal_email
from titlecrm.modules.auth.schemas import InvitedOut, SessionsRevokedOut


async def invite_account(ctx: RequestContext, email: str, name: str) -> InvitedOut:
    ctx.require("auth.accounts.invite")
    await ctx.set_command("auth.invite_account")
    address = normal_email(email)
    made = await ctx.db.scalar(
        insert(Account)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            email=address,
            name=name,
            status=AccountStatus.INVITED,
            invited_at=ctx.now,
        )
        .on_conflict_do_nothing(constraint="uq_accounts_tenant_id_email")
        .returning(Account.id)
    )
    if made is None:
        raise Conflict("auth.email_taken", "Someone in this company already uses that email.")
    expires = await send_link(ctx, made, LinkPurpose.INVITE, address, name)
    await record(ctx, "invite.created", made)
    return InvitedOut(account_id=made, email=address, expires_at=expires)


async def resend_invite(ctx: RequestContext, account: UUID) -> InvitedOut:
    ctx.require("auth.accounts.invite")
    await ctx.set_command("auth.resend_invite")
    row = (
        await ctx.db.execute(
            update(Account)
            .where(Account.id == account, Account.status == AccountStatus.INVITED)
            .values(invited_at=ctx.now)
            .returning(Account.email, Account.name)
        )
    ).one_or_none()
    if row is None:
        raise NotFound("auth.no_invite", "That account has no pending invitation.")
    if not may_send(await recent_links(ctx, account, LinkPurpose.INVITE), ctx.now):
        raise TooMany("auth.sent_recently", "An invitation went out moments ago; wait a minute.")
    expires = await send_link(ctx, account, LinkPurpose.INVITE, row.email, row.name)
    return InvitedOut(account_id=account, email=row.email, expires_at=expires)


async def revoke_account_sessions(ctx: RequestContext, account: UUID) -> SessionsRevokedOut:
    ctx.require("auth.sessions.revoke")
    await ctx.set_command("auth.revoke_account_sessions")
    if await ctx.db.scalar(select(Account.id).where(Account.id == account)) is None:
        raise NotFound("auth.account_not_found", "There is no such account in this company.")
    revoked = await end_sign_ins(ctx, account)
    await revoke_links(ctx, account, LinkPurpose.EMAIL_CHANGE)
    await record(
        ctx, "sessions.revoked_by_admin", account, {"by": str(ctx.user_id), "sessions": revoked}
    )
    return SessionsRevokedOut(revoked=revoked)
