from datetime import datetime
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import Row, select, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.dependencies import Resolve
from titlecrm.core.errors import Conflict, NotFound, TooMany, refused
from titlecrm.core.jobs import defer
from titlecrm.core.security import record
from titlecrm.modules.auth import emails, rules
from titlecrm.modules.auth.factors import new_reset_code, shown_reset_code
from titlecrm.modules.auth.flows import (
    credentials_changed,
    open_reset,
    privileged,
    recent,
    revoke_links,
    revoke_session,
    sign_in_policy,
    signed_in_account,
    sync_chat_rooms,
)
from titlecrm.modules.auth.links import recent_links, send_link
from titlecrm.modules.auth.models import (
    Account,
    AccountStatus,
    EmailKind,
    SecondFactorReset,
    SignInPolicy,
)
from titlecrm.modules.auth.passwords import hash_password
from titlecrm.modules.auth.privacy import ERASED_DOMAIN
from titlecrm.modules.auth.rules import (
    LIFETIMES,
    RESET_WINDOW,
    LinkPurpose,
    ResetState,
    RevokedBecause,
    may_send,
    normal_email,
)
from titlecrm.modules.auth.schemas import (
    InvitedOut,
    SecondFactorResetOut,
    SessionsRevokedOut,
    SignInPolicyOut,
    SignInPolicyUpdate,
)
from titlecrm.modules.auth.seats import claim_seat

SENT = "A reset or its link went out moments ago; wait a minute."
LEAVE_CHAT_JOB = "chat.leave_company"
REJOIN_CHAT_JOB = "chat.rejoin_company"


async def create_invited_account(
    ctx: RequestContext, email: str, name: str
) -> tuple[UUID, datetime]:
    address = normal_email(email)
    await claim_seat(ctx)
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
    return made, expires


async def invite_account(ctx: RequestContext, email: str, name: str) -> InvitedOut:
    ctx.require("auth.accounts.invite")
    await ctx.set_command("auth.invite_account")
    made, expires = await create_invited_account(ctx, email, name)
    return InvitedOut(account_id=made, email=normal_email(email), expires_at=expires)


async def account_statuses(ctx: RequestContext, accounts: list[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(select(Account.id, Account.status).where(Account.id.in_(accounts)))
    return {account: status.value for account, status in rows}


async def disable_account(ctx: RequestContext, account: UUID) -> None:
    found = await ctx.db.scalar(select(Account).where(Account.id == account).with_for_update())
    if found is None or found.status == AccountStatus.DISABLED:
        return
    found.status = AccountStatus.DISABLED
    await ctx.db.flush()
    revoked = await credentials_changed(ctx, account, RevokedBecause.ADMIN_REVOKED)
    await defer(
        ctx,
        LEAVE_CHAT_JOB,
        account_id=account,
        queueing_lock=f"{LEAVE_CHAT_JOB}:{ctx.tenant_id}:{account}",
    )
    await record(ctx, "account.disabled", account, {"by": str(ctx.user_id), "sessions": revoked})


async def enable_account(ctx: RequestContext, account: UUID) -> None:
    found = await ctx.db.scalar(select(Account).where(Account.id == account).with_for_update())
    if found is None or found.status != AccountStatus.DISABLED:
        return
    if found.email.endswith(f"@{ERASED_DOMAIN}"):
        raise Conflict("auth.account_erased", "An erased account cannot be enabled again.")
    await claim_seat(ctx)
    found.status = AccountStatus.ACTIVE if found.password_hash else AccountStatus.INVITED
    await ctx.db.flush()
    if found.status == AccountStatus.INVITED:
        await send_link(ctx, account, LinkPurpose.INVITE, found.email, found.name)
    await sync_chat_rooms(ctx)
    await defer(
        ctx,
        REJOIN_CHAT_JOB,
        account_id=account,
        queueing_lock=f"{REJOIN_CHAT_JOB}:{ctx.tenant_id}:{account}",
    )
    await record(ctx, "account.enabled", account, {"by": str(ctx.user_id)})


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
    revoked = await credentials_changed(
        ctx, account, RevokedBecause.ADMIN_REVOKED, links=LinkPurpose.EMAIL_CHANGE
    )
    await record(
        ctx, "sessions.revoked_by_admin", account, {"by": str(ctx.user_id), "sessions": revoked}
    )
    return SessionsRevokedOut(revoked=revoked)


async def revoke_account_session(
    ctx: RequestContext, account: UUID, session: UUID
) -> SessionsRevokedOut:
    ctx.require("auth.sessions.revoke")
    await ctx.set_command("auth.revoke_account_session")
    if await ctx.db.scalar(select(Account.id).where(Account.id == account)) is None:
        raise NotFound("auth.account_not_found", "There is no such account in this company.")
    if not await revoke_session(ctx, session, account, RevokedBecause.ADMIN_REVOKED):
        raise NotFound(
            "auth.session_not_found", "That session is not this person's or has already ended."
        )
    await record(
        ctx,
        "sessions.revoked_by_admin",
        account,
        {"by": str(ctx.user_id), "sessions": 1, "session": str(session)},
    )
    return SessionsRevokedOut(revoked=1)


async def change_sign_in_policy(ctx: RequestContext, body: SignInPolicyUpdate) -> SignInPolicyOut:
    ctx.require("auth.sign_in_policy.manage")
    ctx.require_step_up()
    await ctx.set_command("auth.change_sign_in_policy")
    codes = (
        body.email_code_new_devices
        if body.email_code_new_devices is not None
        else (await sign_in_policy(ctx))[1]
    )
    await ctx.db.execute(
        insert(SignInPolicy)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            second_factor_required=body.second_factor_required,
            email_code_new_devices=codes,
        )
        .on_conflict_do_update(
            constraint="uq_sign_in_policies_tenant_id",
            set_={
                "second_factor_required": body.second_factor_required,
                "email_code_new_devices": codes,
                "updated_at": ctx.now,
            },
        )
    )
    await record(
        ctx,
        "sign_in_policy.changed",
        ctx.user_id,
        {"second_factor_required": body.second_factor_required, "email_code_new_devices": codes},
    )
    return SignInPolicyOut(
        second_factor_required=body.second_factor_required, email_code_new_devices=codes
    )


def _state(row: SecondFactorReset) -> ResetState:
    return ResetState(
        row.account_id,
        row.requested_by,
        row.needs_approval,
        row.approved_at,
        row.expires_at,
        closed=row.completed_at is not None or row.cancelled_at is not None,
    )


async def _locked_target(ctx: RequestContext, account: UUID) -> Row[Any]:
    found = (
        await ctx.db.execute(
            select(Account.email, Account.name, Account.status)
            .where(Account.id == account)
            .with_for_update()
        )
    ).one_or_none()
    if found is None:
        raise NotFound("auth.account_not_found", "There is no such account in this company.")
    if found.status != AccountStatus.ACTIVE:
        raise Conflict("auth.not_active", "Only an active account's second factors can be reset.")
    return found


async def request_second_factor_reset(
    ctx: RequestContext, account: UUID, identity_check: str, resolve: Resolve
) -> SecondFactorResetOut:
    ctx.require("auth.second_factors.reset")
    ctx.require_step_up()
    await ctx.set_command("auth.request_second_factor_reset", identity_check)
    refusal = rules.may_request_reset(ctx.user_id, account)
    if refusal is not None:
        raise refused(refusal)
    target = await _locked_target(ctx, account)
    current = await ctx.db.scalar(
        select(SecondFactorReset).where(*open_reset(account)).with_for_update()
    )
    refusal = rules.may_replace(None if current is None else _state(current), ctx.user_id, ctx.now)
    if refusal is not None:
        raise refused(refusal)
    needs_approval = await privileged(ctx, account, resolve)
    resets = await recent(
        ctx, SecondFactorReset.created_at, SecondFactorReset.account_id == account
    )
    if not may_send(resets, ctx.now) or (
        not needs_approval
        and not may_send(await recent_links(ctx, account, LinkPurpose.SECOND_FACTOR_RESET), ctx.now)
    ):
        raise TooMany("auth.sent_recently", SENT)
    await ctx.db.execute(
        update(SecondFactorReset).where(*open_reset(account)).values(cancelled_at=ctx.now)
    )
    await revoke_links(ctx, account, LinkPurpose.SECOND_FACTOR_RESET)
    code = new_reset_code()
    made = (
        await ctx.db.execute(
            insert(SecondFactorReset)
            .values(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                account_id=account,
                requested_by=ctx.user_id,
                identity_check=identity_check,
                code_hash=await hash_password(code),
                needs_approval=needs_approval,
                expires_at=ctx.now + RESET_WINDOW,
            )
            .returning(SecondFactorReset)
        )
    ).scalar_one()
    if needs_approval:
        await emails.queue(ctx, account, EmailKind.RESET_STARTED, target.email, name=target.name)
    else:
        await send_link(ctx, account, LinkPurpose.SECOND_FACTOR_RESET, target.email, target.name)
    await record(
        ctx,
        "second_factor_reset.requested",
        account,
        {
            "reset": str(made.id),
            "by": str(ctx.user_id),
            "needs_approval": needs_approval,
        },
    )
    return SecondFactorResetOut.model_validate(made, from_attributes=True).model_copy(
        update={"reset_code": shown_reset_code(code)}
    )


async def approve_second_factor_reset(ctx: RequestContext, reset: UUID) -> SecondFactorResetOut:
    ctx.require("auth.second_factors.reset")
    ctx.require_step_up()
    await ctx.set_command("auth.approve_second_factor_reset")
    account = await ctx.db.scalar(
        select(SecondFactorReset.account_id).where(SecondFactorReset.id == reset)
    )
    if account is None:
        raise NotFound("auth.reset_not_found", "There is no such reset in this company.")
    target = await _locked_target(ctx, account)
    row = (
        await ctx.db.execute(
            select(SecondFactorReset).where(SecondFactorReset.id == reset).with_for_update()
        )
    ).scalar_one()
    refusal = rules.may_approve(_state(row), signed_in_account(ctx), ctx.now)
    if refusal is not None:
        raise refused(refusal)
    if not may_send(await recent_links(ctx, account, LinkPurpose.SECOND_FACTOR_RESET), ctx.now):
        raise TooMany("auth.sent_recently", SENT)
    done = (
        await ctx.db.execute(
            update(SecondFactorReset)
            .where(SecondFactorReset.id == reset, SecondFactorReset.approved_at.is_(None))
            .values(
                approved_by=ctx.user_id,
                approved_at=ctx.now,
                expires_at=ctx.now + LIFETIMES[LinkPurpose.SECOND_FACTOR_RESET],
            )
            .returning(SecondFactorReset)
        )
    ).scalar_one()
    await send_link(ctx, account, LinkPurpose.SECOND_FACTOR_RESET, target.email, target.name)
    await record(
        ctx, "second_factor_reset.approved", account, {"reset": str(reset), "by": str(ctx.user_id)}
    )
    return SecondFactorResetOut.model_validate(done, from_attributes=True)


async def send_first_invite(ctx: RequestContext) -> InvitedOut | None:
    await ctx.set_command("tenants.first_invite")
    row = (
        await ctx.db.execute(
            select(Account.id, Account.email, Account.name).where(
                Account.status == AccountStatus.INVITED
            )
        )
    ).one_or_none()
    if row is None:
        return None
    expires = await send_link(ctx, row.id, LinkPurpose.INVITE, row.email, row.name)
    await record(ctx, "invite.created", row.id)
    return InvitedOut(account_id=row.id, email=row.email, expires_at=expires)
