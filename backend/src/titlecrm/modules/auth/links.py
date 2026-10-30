from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from limits import parse
from limits.storage import MemoryStorage
from limits.strategies import MovingWindowRateLimiter
from sqlalchemy import Row, delete, exists, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, Resolve
from titlecrm.core.errors import Conflict, Forbidden, Gone, Invalid, TooMany
from titlecrm.core.security import record
from titlecrm.modules.auth import challenges, emails, guards, passwords
from titlecrm.modules.auth.challenges import Check, Pending, methods_of
from titlecrm.modules.auth.factors import normal_reset_code
from titlecrm.modules.auth.flows import (
    FIND,
    company_of,
    digest,
    end_sign_ins,
    forget_devices,
    lock_account,
    lock_own,
    new_token,
    open_reset,
    privileged,
    revoke_links,
    second_factor_required,
    signed_in_account,
    stored_password,
)
from titlecrm.modules.auth.models import (
    Account,
    AccountLink,
    AccountSession,
    AccountStatus,
    AuthEmail,
    EmailKind,
    Passkey,
    RecoveryCode,
    SecondFactorReset,
    TotpCredential,
)
from titlecrm.modules.auth.passwords import hash_password, verify_password
from titlecrm.modules.auth.rules import (
    DISABLE_AT,
    FACTOR_FAILURES,
    LIFETIMES,
    RESET_WINDOW,
    ChallengeState,
    LinkPurpose,
    may_renew_invite,
    may_send,
    normal_email,
    usable,
)
from titlecrm.modules.auth.schemas import (
    LinkOut,
    LinkRequestCreate,
    PasswordChangeCreate,
    RecoveryCompleteCreate,
    SecondFactorResetCompleteCreate,
)

LINK = text("SELECT * FROM link_by_token(:hash)")
CONTEXT = text(
    "SELECT t.name AS company, a.name, a.email FROM accounts a"
    " JOIN tenants t ON t.id = a.tenant_id WHERE a.id = :account"
)
LINK_EXPIRED = "This link has expired or was already used; ask for a new one."
NEED_FACTOR = "Confirm it is you with your authenticator, a passkey or a recovery code."
MISSED = "That did not match; try again, or use another method."
WRONG = "That is not your current password."
TAKEN = "Another account in this company already uses that email."
WAIT = "Too many wrong passwords on this account; try again later."
SAME = "Choose a new password, not your current one."
RESET_MISSED = (
    "That code does not match the one the administrator read to you; check it and try again."
)
NEEDS_APPROVAL = (
    "This account now needs a second administrator to approve the reset; once one does, you will"
    " get a new email. Keep the code you were given."
)
EMAIL_FOR = {
    LinkPurpose.INVITE: EmailKind.INVITE,
    LinkPurpose.RESET: EmailKind.RESET,
    LinkPurpose.EMAIL_CHANGE: EmailKind.EMAIL_CHANGE,
    LinkPurpose.RECOVERY: EmailKind.RECOVERY,
    LinkPurpose.SECOND_FACTOR_RESET: EmailKind.SECOND_FACTOR_RESET,
}
LINK_REQUESTS = parse("10/hour")
limiter = MovingWindowRateLimiter(MemoryStorage())


def expired() -> Gone:
    return Gone("auth.link_expired", LINK_EXPIRED)


def live(link: Row[Any] | AccountLink, wanted: LinkPurpose, now: datetime) -> bool:
    state = ChallengeState(link.expires_at, link.used_at, link.failures)
    return link.purpose == wanted and link.revoked_at is None and usable(state, now)


def status_for(purpose: LinkPurpose) -> AccountStatus:
    return AccountStatus.INVITED if purpose is LinkPurpose.INVITE else AccountStatus.ACTIVE


async def find_link(engine: AsyncEngine, raw: str) -> tuple[Row[Any] | None, datetime]:
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.link"))
    async with transaction(engine, anonymous) as ctx:
        return (await ctx.db.execute(LINK, {"hash": digest(raw)})).one_or_none(), ctx.now


async def usable_link(engine: AsyncEngine, raw: str, purpose: LinkPurpose) -> Row[Any]:
    found, now = await find_link(engine, raw)
    if (
        found is None
        or found.account_status != status_for(purpose)
        or not live(found, purpose, now)
    ):
        raise expired()
    return found


async def recent_links(ctx: RequestContext, account: UUID, purpose: LinkPurpose) -> list[datetime]:
    return list(
        await ctx.db.scalars(
            select(AccountLink.created_at).where(
                AccountLink.account_id == account,
                AccountLink.purpose == purpose,
                AccountLink.created_at > ctx.now - timedelta(days=1),
            )
        )
    )


async def recent_emails(ctx: RequestContext, account: UUID, kind: EmailKind) -> list[datetime]:
    return list(
        await ctx.db.scalars(
            select(AuthEmail.created_at).where(
                AuthEmail.account_id == account,
                AuthEmail.kind == kind,
                AuthEmail.created_at > ctx.now - timedelta(days=1),
            )
        )
    )


async def send_link(
    ctx: RequestContext, account: UUID, purpose: LinkPurpose, to: str, name: str
) -> datetime:
    raw, hashed = new_token()
    expires = ctx.now + LIFETIMES[purpose]
    await revoke_links(ctx, account, purpose)
    ctx.db.add(
        AccountLink(
            tenant_id=ctx.tenant_id,
            account_id=account,
            purpose=purpose,
            token_hash=hashed,
            expires_at=expires,
            new_email=to if purpose is LinkPurpose.EMAIL_CHANGE else None,
        )
    )
    await emails.queue(ctx, account, EMAIL_FOR[purpose], to, raw, name=name)
    await record(ctx, "link.sent", account, {"purpose": purpose.value})
    return expires


async def _claim(ctx: RequestContext, link: UUID, purpose: LinkPurpose) -> AccountLink | None:
    return await ctx.db.scalar(
        update(AccountLink)
        .where(
            AccountLink.id == link,
            AccountLink.purpose == purpose,
            AccountLink.used_at.is_(None),
            AccountLink.revoked_at.is_(None),
            AccountLink.expires_at > ctx.now,
            AccountLink.failures < FACTOR_FAILURES,
        )
        .values(used_at=ctx.now)
        .returning(AccountLink)
    )


async def _locked_link(ctx: RequestContext, link: UUID) -> AccountLink:
    return (
        await ctx.db.execute(select(AccountLink).where(AccountLink.id == link).with_for_update())
    ).scalar_one()


async def _link_missed(ctx: RequestContext, link: UUID) -> None:
    await ctx.db.execute(
        update(AccountLink).where(AccountLink.id == link).values(failures=AccountLink.failures + 1)
    )


async def _missed(ctx: RequestContext, link: UUID, account: UUID) -> None:
    await _link_missed(ctx, link)
    await guards.count_failure(ctx, account)


async def _new_password(
    engine: AsyncEngine, tenant: UUID, account: UUID, password: str
) -> tuple[str, bool]:
    async with transaction(engine, company_of(tenant, account), read_only=True) as ctx:
        found = (await ctx.db.execute(CONTEXT, {"account": account})).one()
    words = [found.company, *found.name.split(), found.email.partition("@")[0]]
    checked = await passwords.screened(password, words)
    return await hash_password(password), checked


async def request_link(
    engine: AsyncEngine,
    purpose: LinkPurpose,
    body: LinkRequestCreate,
    client: str,
    resolve: Resolve,
) -> None:
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.request_link"))
    detail = {"purpose": purpose.value, "client": client}
    if not limiter.hit(LINK_REQUESTS, client):
        async with transaction(engine, anonymous) as ctx:
            await record(ctx, "link.client_limited", None, detail)
        return
    async with transaction(engine, anonymous) as ctx:
        found = (await ctx.db.execute(FIND, {"email": normal_email(body.email)})).all()
    found = [row for row in found if body.company is None or row.company == body.company]
    if not found:
        async with transaction(engine, anonymous) as ctx:
            await record(ctx, "link.unknown", None, detail)
        return
    for row in found:
        async with transaction(engine, company_of(row.tenant_id, row.account_id)) as ctx:
            await ctx.set_command(f"auth.request_{purpose.value}")
            me = await lock_account(ctx, row.account_id)
            refused = purpose is LinkPurpose.RECOVERY and await privileged(
                ctx, row.account_id, resolve
            )
            sent = await (
                recent_emails(ctx, row.account_id, EmailKind.RECOVERY_REFUSED)
                if refused
                else recent_links(ctx, row.account_id, purpose)
            )
            if me.status != AccountStatus.ACTIVE or not may_send(sent, ctx.now):
                await record(ctx, "link.throttled", row.account_id, detail)
            elif refused:
                await emails.queue(
                    ctx, row.account_id, EmailKind.RECOVERY_REFUSED, me.email, name=me.name
                )
                await record(ctx, "recovery.refused", row.account_id, detail)
            else:
                await send_link(ctx, row.account_id, purpose, me.email, me.name)


async def _factor_needed(ctx: RequestContext, account: UUID) -> bool:
    if await methods_of(ctx, account):
        return True
    if not await second_factor_required(ctx):
        return False
    return bool(await ctx.db.scalar(select(exists().where(AccountSession.account_id == account))))


async def check_link(engine: AsyncEngine, raw: str) -> LinkOut:
    found, now = await find_link(engine, raw)
    if found is None:
        raise expired()
    purpose = LinkPurpose(found.purpose)
    if found.account_status != status_for(purpose) or not live(found, purpose, now):
        if (
            purpose is LinkPurpose.INVITE
            and found.account_status == AccountStatus.INVITED
            and may_renew_invite(found.invited_at, now)
        ):
            return LinkOut(purpose=purpose, renewable=True)
        raise expired()
    if purpose is not LinkPurpose.RESET:
        return LinkOut(purpose=purpose)
    company = company_of(found.tenant_id, found.account_id)
    async with transaction(engine, company, read_only=True) as ctx:
        return LinkOut(
            purpose=purpose,
            methods=await methods_of(ctx, found.account_id),
            factor_needed=await _factor_needed(ctx, found.account_id),
        )


async def renew_invite(engine: AsyncEngine, raw: str) -> None:
    found, now = await find_link(engine, raw)
    if (
        found is None
        or found.purpose != LinkPurpose.INVITE
        or found.account_status != AccountStatus.INVITED
        or not may_renew_invite(found.invited_at, now)
    ):
        return
    async with transaction(engine, company_of(found.tenant_id, found.account_id)) as ctx:
        await ctx.set_command("auth.renew_invite")
        me = await lock_account(ctx, found.account_id)
        sent = await recent_links(ctx, found.account_id, LinkPurpose.INVITE)
        if me.status == AccountStatus.INVITED and may_send(sent, ctx.now):
            await send_link(ctx, found.account_id, LinkPurpose.INVITE, me.email, me.name)


async def accept_invite(engine: AsyncEngine, raw: str, password: str) -> None:
    link = await usable_link(engine, raw, LinkPurpose.INVITE)
    fresh, checked = await _new_password(engine, link.tenant_id, link.account_id, password)
    async with transaction(engine, company_of(link.tenant_id, link.account_id)) as ctx:
        await ctx.set_command("auth.accept_invite")
        await lock_account(ctx, link.account_id)
        if await _claim(ctx, link.link_id, LinkPurpose.INVITE) is None:
            raise expired()
        done = await ctx.db.scalar(
            update(Account)
            .where(Account.id == link.account_id, Account.status == AccountStatus.INVITED)
            .values(
                status=AccountStatus.ACTIVE,
                password_hash=fresh,
                password_checked_at=ctx.now if checked else None,
            )
            .returning(Account.id)
        )
        if done is None:
            raise expired()
        await revoke_links(ctx, link.account_id)
        await record(ctx, "invite.accepted", link.account_id)


async def reset_passkey_options(engine: AsyncEngine, raw: str) -> dict[str, Any]:
    link = await usable_link(engine, raw, LinkPurpose.RESET)
    found = Pending(link.link_id, link.tenant_id, link.account_id, holder=AccountLink)
    async with transaction(engine, company_of(link.tenant_id, link.account_id)) as ctx:
        return await challenges.passkey_options(ctx, found)


async def complete_reset(
    engine: AsyncEngine, raw: str, password: str, factor: tuple[str, Check] | None, client: str
) -> None:
    link = await usable_link(engine, raw, LinkPurpose.RESET)
    fresh, checked = await _new_password(engine, link.tenant_id, link.account_id, password)
    found = Pending(link.link_id, link.tenant_id, link.account_id, holder=AccountLink)
    failed = False
    async with transaction(engine, company_of(link.tenant_id, link.account_id)) as ctx:
        await ctx.set_command("auth.reset_password")
        account = await lock_account(ctx, link.account_id)
        ok = live(await _locked_link(ctx, link.link_id), LinkPurpose.RESET, ctx.now)
        if await _factor_needed(ctx, link.account_id):
            if factor is None:
                raise Forbidden(
                    "auth.second_factor_needed", NEED_FACTOR, fields={"code": NEED_FACTOR}
                )
            failed = not ok or await factor[1](ctx, found) is None
        elif not ok:
            raise expired()
        if failed:
            if ok and factor is not None:
                await _missed(ctx, link.link_id, link.account_id)
                await record(
                    ctx,
                    "password_reset.second_factor_failed",
                    link.account_id,
                    {"method": factor[0], "client": client},
                )
        else:
            await _claim(ctx, link.link_id, LinkPurpose.RESET)
            await ctx.db.execute(
                update(Account)
                .where(Account.id == link.account_id)
                .values(password_hash=fresh, password_checked_at=ctx.now if checked else None)
            )
            await end_sign_ins(ctx, link.account_id)
            await forget_devices(ctx, link.account_id)
            await guards.clear(ctx, link.account_id)
            await revoke_links(ctx, link.account_id)
            await record(ctx, "password.reset", link.account_id)
            await emails.queue(
                ctx, link.account_id, EmailKind.CHANGED, account.email, name=account.name
            )
    if failed:
        raise Invalid("auth.second_factor_failed", MISSED, fields={"code": MISSED})


async def _strip(
    ctx: RequestContext,
    account: UUID,
    me: Row[Any],
    password: tuple[str, bool],
    device: bytes | None,
) -> None:
    fresh, checked = password
    for factor in (TotpCredential, Passkey, RecoveryCode):
        await ctx.db.execute(delete(factor).where(factor.account_id == account))
    await ctx.db.execute(
        update(Account)
        .where(Account.id == account)
        .values(password_hash=fresh, password_checked_at=ctx.now if checked else None)
    )
    await end_sign_ins(ctx, account)
    await forget_devices(ctx, account)
    await guards.clear(ctx, account, device)
    await revoke_links(ctx, account)
    await emails.queue(ctx, account, EmailKind.SECOND_FACTORS_REMOVED, me.email, name=me.name)


async def complete_recovery(
    engine: AsyncEngine,
    body: RecoveryCompleteCreate,
    client: str,
    device: bytes | None,
    resolve: Resolve,
) -> None:
    link = await usable_link(engine, body.token, LinkPurpose.RECOVERY)
    if body.password == body.current_password:
        raise Invalid("auth.same_password", SAME, fields={"password": SAME})
    fresh, checked = await _new_password(engine, link.tenant_id, link.account_id, body.password)
    company = company_of(link.tenant_id, link.account_id)
    async with transaction(engine, company) as ctx:
        claimed = await guards.claim(ctx, link.account_id, device)
        seen = await stored_password(ctx, link.account_id)
    if claimed.counter is None:
        raise TooMany("auth.wait", WAIT)
    verified = (await verify_password(body.current_password, seen))[0]
    async with transaction(engine, company) as ctx:
        await ctx.set_command("auth.recover")
        account = await lock_account(ctx, link.account_id)
        ok = live(await _locked_link(ctx, link.link_id), LinkPurpose.RECOVERY, ctx.now)
        refused = ok and await privileged(ctx, link.account_id, resolve)
        matched = ok and not refused and verified and account.password_hash == seen
        if refused:
            await guards.give_back(ctx, link.account_id, device, claimed)
            await record(ctx, "recovery.refused", link.account_id, {"client": client})
        elif not matched and ok:
            await _link_missed(ctx, link.link_id)
            await record(ctx, "recovery.failed", link.account_id, {"client": client})
        elif matched:
            await _claim(ctx, link.link_id, LinkPurpose.RECOVERY)
            await _strip(ctx, link.account_id, account, (fresh, checked), device)
            await record(ctx, "recovery.completed", link.account_id)
        missed = not (matched or refused)
        if missed and claimed.counter == "account" and claimed.failures == DISABLE_AT:
            await record(ctx, "password.disabled", link.account_id)
    if refused:
        raise expired()
    if not matched:
        raise Invalid("auth.wrong_password", WRONG, fields={"current_password": WRONG})


async def complete_second_factor_reset(
    engine: AsyncEngine,
    body: SecondFactorResetCompleteCreate,
    client: str,
    device: bytes | None,
    resolve: Resolve,
) -> None:
    link = await usable_link(engine, body.token, LinkPurpose.SECOND_FACTOR_RESET)
    password = await _new_password(engine, link.tenant_id, link.account_id, body.password)
    company = company_of(link.tenant_id, link.account_id)
    async with transaction(engine, company, read_only=True) as ctx:
        pending = (
            await ctx.db.execute(
                select(SecondFactorReset.id, SecondFactorReset.code_hash).where(
                    *open_reset(link.account_id)
                )
            )
        ).one_or_none()
    code = normal_reset_code(body.reset_code) or ""
    code_ok = (await verify_password(code, None if pending is None else pending.code_hash))[0]
    async with transaction(engine, company) as ctx:
        await ctx.set_command("auth.reset_second_factors")
        account = await lock_account(ctx, link.account_id)
        ok = live(await _locked_link(ctx, link.link_id), LinkPurpose.SECOND_FACTOR_RESET, ctx.now)
        found = await ctx.db.scalar(
            select(SecondFactorReset)
            .where(*open_reset(link.account_id), SecondFactorReset.expires_at > ctx.now)
            .with_for_update()
        )
        reset = (
            found
            if ok
            and code_ok
            and found is not None
            and pending is not None
            and found.id == pending.id
            else None
        )
        waiting = (
            reset is not None
            and reset.approved_at is None
            and await privileged(ctx, link.account_id, resolve)
        )
        if reset is not None and waiting:
            await ctx.db.execute(
                update(SecondFactorReset)
                .where(SecondFactorReset.id == reset.id)
                .values(needs_approval=True, expires_at=ctx.now + RESET_WINDOW)
            )
            await revoke_links(ctx, link.account_id, LinkPurpose.SECOND_FACTOR_RESET)
            await record(
                ctx, "second_factor_reset.needs_approval", link.account_id, {"reset": str(reset.id)}
            )
        elif reset is not None:
            await _claim(ctx, link.link_id, LinkPurpose.SECOND_FACTOR_RESET)
            await ctx.db.execute(
                update(SecondFactorReset)
                .where(SecondFactorReset.id == reset.id)
                .values(completed_at=ctx.now)
            )
            approver = None if reset.approved_by is None else str(reset.approved_by)
            await _strip(ctx, link.account_id, account, password, device)
            await record(
                ctx,
                "second_factor_reset.completed",
                link.account_id,
                {
                    "reset": str(reset.id),
                    "requested_by": str(reset.requested_by),
                    "approved_by": approver,
                },
            )
        elif ok:
            await _missed(ctx, link.link_id, link.account_id)
            await record(ctx, "second_factor_reset.failed", link.account_id, {"client": client})
    if waiting:
        raise Conflict("auth.reset_needs_approval", NEEDS_APPROVAL)
    if reset is None:
        raise Invalid("auth.reset_failed", RESET_MISSED, fields={"reset_code": RESET_MISSED})


async def change_password(
    engine: AsyncEngine,
    who: Identity,
    body: PasswordChangeCreate,
    client: str,
    device: bytes | None,
) -> None:
    tenant, account = who.tenant_id, who.actor.user_id
    fresh, checked = await _new_password(engine, tenant, account, body.password)
    async with transaction(engine, company_of(tenant, account)) as ctx:
        claimed = await guards.claim(ctx, account, device)
        seen = await stored_password(ctx, account)
    if claimed.counter is None:
        raise TooMany("auth.wait", WAIT)
    if not (await verify_password(body.current_password, seen))[0]:
        async with transaction(engine, company_of(tenant, account)) as ctx:
            await record(ctx, "password_change.failed", account, {"client": client})
            if claimed.counter == "account" and claimed.failures == DISABLE_AT:
                await record(ctx, "password.disabled", account)
        raise Invalid("auth.wrong_password", WRONG, fields={"current_password": WRONG})
    async with transaction(engine, company_of(tenant, account)) as ctx:
        await ctx.set_command("auth.change_password")
        me = await lock_account(ctx, account)
        if me.password_hash != seen:
            raise Conflict(
                "auth.password_changed", "Your password changed meanwhile; sign in again."
            )
        await ctx.db.execute(
            update(Account)
            .where(Account.id == account)
            .values(password_hash=fresh, password_checked_at=ctx.now if checked else None)
        )
        await end_sign_ins(ctx, account, keep=who.session_id)
        await forget_devices(ctx, account, device)
        await guards.give_back(ctx, account, device, claimed)
        await revoke_links(ctx, account)
        await record(ctx, "password.changed", account)
        await emails.queue(ctx, account, EmailKind.CHANGED, me.email, name=me.name)


async def request_email_change(ctx: RequestContext, new_email: str) -> None:
    ctx.require_step_up()
    account, address = signed_in_account(ctx), normal_email(new_email)
    await ctx.set_command("auth.request_email_change")
    me = await lock_own(ctx, account)
    taken = await ctx.db.scalar(select(Account.id).where(Account.email == address))
    sent = await recent_links(ctx, account, LinkPurpose.EMAIL_CHANGE)
    if taken is not None or not may_send(sent, ctx.now):
        await record(ctx, "email_change.refused", account)
        return
    await send_link(ctx, account, LinkPurpose.EMAIL_CHANGE, address, me.name)


async def confirm_email_change(engine: AsyncEngine, raw: str) -> None:
    link = await usable_link(engine, raw, LinkPurpose.EMAIL_CHANGE)
    async with transaction(engine, company_of(link.tenant_id, link.account_id)) as ctx:
        await ctx.set_command("auth.change_email")
        old = await lock_account(ctx, link.account_id)
        claimed = await _claim(ctx, link.link_id, LinkPurpose.EMAIL_CHANGE)
        if claimed is None or claimed.new_email is None:
            raise expired()
        try:
            await ctx.db.execute(
                update(Account).where(Account.id == link.account_id).values(email=claimed.new_email)
            )
        except IntegrityError as error:
            raise Conflict("auth.email_taken", TAKEN) from error
        await revoke_links(ctx, link.account_id)
        await record(ctx, "email_change.confirmed", link.account_id)
        await emails.queue(
            ctx,
            link.account_id,
            EmailKind.EMAIL_CHANGED,
            old.email,
            name=old.name,
            new=claimed.new_email,
        )
