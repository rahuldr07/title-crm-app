import hashlib
import secrets
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import ColumnElement, Row, delete, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import InstrumentedAttribute

from titlecrm.core import live
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor, blocked
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Resolve
from titlecrm.core.devices import clean_user_agent, device_label
from titlecrm.core.errors import NotFound, Unauthorized
from titlecrm.core.jobs import defer
from titlecrm.core.security import record
from titlecrm.modules.auth.models import (
    Account,
    AccountLink,
    AccountSession,
    KnownDevice,
    LoginChallenge,
    SecondFactorReset,
    SignInPolicy,
)
from titlecrm.modules.auth.rules import (
    ABSOLUTE,
    CHALLENGE_LIFETIME,
    FACTOR_FAILURES,
    IDLE,
    MOST_SESSIONS,
    ChallengeKind,
    LinkPurpose,
    RevokedBecause,
    SessionState,
    ended,
    idle,
)
from titlecrm.modules.auth.schemas import ImpersonationBannerOut, MeOut, MeRoleOut, SessionOut

LOOKUP = text("SELECT * FROM session_by_token(:hash)")
FIND = text("SELECT * FROM find_accounts(:email)")
SIGNED_OUT = "Sign in to continue."
COMPANY = text("SELECT slug, name FROM tenants WHERE id = :tenant")
END_SUPPORT = text("SELECT end_impersonation(:session)")
ROOMS_JOB = "chat.sync_rooms"


@dataclass(frozen=True, slots=True)
class Reauth:
    session_id: UUID
    tenant_id: UUID
    account_id: UUID
    token_hash: bytes


async def sync_chat_rooms(ctx: RequestContext) -> None:
    await defer(ctx, ROOMS_JOB, queueing_lock=f"{ROOMS_JOB}:{ctx.tenant_id}:all")


def company_of(tenant: UUID, account: UUID) -> RequestContext:
    return RequestContext(scope=Scope.TENANT, actor=UserActor(account), tenant_id=tenant)


def new_token() -> tuple[str, bytes]:
    raw = secrets.token_urlsafe(32)
    return raw, digest(raw)


def digest(raw: str) -> bytes:
    return hashlib.sha256(raw.encode()).digest()


async def open_challenge(
    ctx: RequestContext, account: UUID, kind: ChallengeKind, remember: bool = False
) -> tuple[str, UUID]:
    raw, hashed = new_token()
    made = uuid7()
    ctx.db.add(
        LoginChallenge(
            id=made,
            tenant_id=ctx.tenant_id,
            account_id=account,
            token_hash=hashed,
            expires_at=ctx.now + CHALLENGE_LIFETIME,
            remember=remember,
            kind=kind,
        )
    )
    await ctx.db.flush()
    return raw, made


async def sign_in_policy(ctx: RequestContext) -> tuple[bool, bool]:
    found = (
        await ctx.db.execute(
            select(SignInPolicy.second_factor_required, SignInPolicy.email_code_new_devices)
        )
    ).one_or_none()
    return (False, True) if found is None else (found[0], found[1])


async def recent(
    ctx: RequestContext,
    at: InstrumentedAttribute[datetime],
    *where: ColumnElement[bool],
    window: timedelta = timedelta(days=1),
) -> list[datetime]:
    return list(await ctx.db.scalars(select(at).where(*where, at > ctx.now - window)))


@dataclass(frozen=True, slots=True)
class Browser:
    user_agent: str | None = None
    ip_address: str | None = None
    remember: bool = False


async def issue_session(
    ctx: RequestContext, account: UUID, method: str, browser: Browser
) -> tuple[str, UUID]:
    raw, hashed = new_token()
    made = uuid7()
    agent = clean_user_agent(browser.user_agent)
    ctx.db.add(
        AccountSession(
            id=made,
            tenant_id=ctx.tenant_id,
            account_id=account,
            token_hash=hashed,
            method=method,
            last_seen_at=ctx.now,
            expires_at=ctx.now + ABSOLUTE,
            user_agent=agent,
            ip_address=browser.ip_address,
            device=device_label(agent),
            remember=browser.remember,
        )
    )
    await ctx.db.flush()
    stale = (
        select(AccountSession.id)
        .where(AccountSession.account_id == account, AccountSession.revoked_at.is_(None))
        .order_by(AccountSession.created_at.desc(), AccountSession.id.desc())
        .offset(MOST_SESSIONS)
    )
    replaced = (
        await ctx.db.scalars(
            update(AccountSession)
            .where(AccountSession.id.in_(stale))
            .values(revoked_at=ctx.now, revoked_reason=RevokedBecause.REPLACED)
            .returning(AccountSession.id)
        )
    ).all()
    await record(
        ctx,
        "session.issued",
        account,
        {"method": method, "remember": browser.remember},
        session=made,
    )
    for old in replaced:
        await record(
            ctx, "session.revoked", account, {"reason": RevokedBecause.REPLACED}, session=old
        )
    if replaced:
        await live.publish(ctx, "chat_access", {"account": str(account)})
    return raw, made


async def revoke_session(
    ctx: RequestContext,
    session: UUID,
    account: UUID,
    reason: RevokedBecause = RevokedBecause.REVOKED,
) -> bool:
    done = await ctx.db.scalar(
        update(AccountSession)
        .where(
            AccountSession.id == session,
            AccountSession.account_id == account,
            AccountSession.revoked_at.is_(None),
        )
        .values(revoked_at=ctx.now, revoked_reason=reason)
        .returning(AccountSession.id)
    )
    if done is not None:
        await record(ctx, "session.revoked", account, {"reason": reason}, session=session)
        await live.publish(ctx, "chat_access", {"account": str(account)})
    return done is not None


def signed_in_account(ctx: RequestContext) -> UUID:
    if ctx.user_id is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    return ctx.user_id


async def revoke_own_session(ctx: RequestContext, session: UUID) -> bool:
    if not await revoke_session(ctx, session, signed_in_account(ctx)):
        raise NotFound(
            "auth.session_not_found", "That session is not one of yours or has already ended."
        )
    return session == ctx.session_id


async def forget_devices(ctx: RequestContext, account: UUID, keep: bytes | None = None) -> None:
    gone = [KnownDevice.account_id == account]
    if keep is not None:
        gone.append(KnownDevice.token_hash != keep)
    await ctx.db.execute(delete(KnownDevice).where(*gone))


async def end_sign_ins(
    ctx: RequestContext,
    account: UUID,
    keep: UUID | None = None,
    reason: RevokedBecause = RevokedBecause.CREDENTIALS_CHANGED,
) -> int:
    await ctx.db.execute(
        update(LoginChallenge)
        .where(LoginChallenge.account_id == account, LoginChallenge.used_at.is_(None))
        .values(used_at=ctx.now)
    )
    where = [AccountSession.account_id == account, AccountSession.revoked_at.is_(None)]
    if keep is not None:
        where.append(AccountSession.id != keep)
    revoked = (
        await ctx.db.scalars(
            update(AccountSession)
            .where(*where)
            .values(revoked_at=ctx.now, revoked_reason=reason)
            .returning(AccountSession.id)
        )
    ).all()
    if revoked:
        await live.publish(ctx, "chat_access", {"account": str(account)})
    return len(revoked)


async def credentials_changed(
    ctx: RequestContext,
    account: UUID,
    reason: RevokedBecause,
    *,
    device: bytes | None = None,
    links: LinkPurpose | None = None,
) -> int:
    revoked = await end_sign_ins(ctx, account, reason=reason)
    await forget_devices(ctx, account, device)
    await revoke_links(ctx, account, links)
    return revoked


async def set_password(
    ctx: RequestContext,
    account: UUID,
    password: tuple[str, bool],
    *,
    keep: UUID | None = None,
    device: bytes | None = None,
) -> None:
    fresh, checked = password
    await ctx.db.execute(
        update(Account)
        .where(Account.id == account)
        .values(password_hash=fresh, password_checked_at=ctx.now if checked else None)
    )
    await end_sign_ins(ctx, account, keep)
    await forget_devices(ctx, account, device)
    await revoke_links(ctx, account)


async def revoke_all_sessions(ctx: RequestContext, account: UUID, keep: bytes | None) -> int:
    revoked = await credentials_changed(
        ctx,
        account,
        RevokedBecause.SIGNED_OUT_EVERYWHERE,
        device=keep,
        links=LinkPurpose.EMAIL_CHANGE,
    )
    await record(ctx, "sessions.revoked_all", account, {"count": revoked})
    return revoked


async def revoke_other_sessions(ctx: RequestContext, account: UUID) -> int:
    if ctx.session_id is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    revoked = await end_sign_ins(
        ctx, account, keep=ctx.session_id, reason=RevokedBecause.SIGNED_OUT_OTHERS
    )
    await record(ctx, "sessions.revoked_others", account, {"count": revoked})
    return revoked


async def lock_account(ctx: RequestContext, account: UUID) -> Row[Any]:
    return (
        await ctx.db.execute(
            select(Account.email, Account.name, Account.status, Account.password_hash)
            .where(Account.id == account)
            .with_for_update()
        )
    ).one()


async def lock_own(ctx: RequestContext, account: UUID) -> Row[Any]:
    me = await lock_account(ctx, account)
    live = await ctx.db.scalar(
        select(AccountSession.id).where(
            AccountSession.id == ctx.session_id, AccountSession.revoked_at.is_(None)
        )
    )
    if live is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    return me


async def revoke_links(
    ctx: RequestContext, account: UUID, purpose: LinkPurpose | None = None
) -> None:
    where = [
        AccountLink.account_id == account,
        AccountLink.used_at.is_(None),
        AccountLink.revoked_at.is_(None),
    ]
    if purpose is not None:
        where.append(AccountLink.purpose == purpose)
    await ctx.db.execute(update(AccountLink).where(*where).values(revoked_at=ctx.now))
    if purpose is None:
        await ctx.db.execute(
            update(SecondFactorReset).where(*open_reset(account)).values(cancelled_at=ctx.now)
        )


def open_reset(account: UUID) -> list[ColumnElement[bool]]:
    return [
        SecondFactorReset.account_id == account,
        SecondFactorReset.completed_at.is_(None),
        SecondFactorReset.cancelled_at.is_(None),
    ]


async def privileged(ctx: RequestContext, account: UUID, resolve: Resolve) -> bool:
    found = await resolve(
        replace(ctx, actor=UserActor(account), passkey_session=False, second_factor_required=True)
    )
    return bool(found.withheld)


async def second_factor_required(ctx: RequestContext) -> bool:
    return bool(await ctx.db.scalar(select(SignInPolicy.second_factor_required)))


async def live_sessions(ctx: RequestContext, account: UUID) -> list[SessionOut]:
    rows = await ctx.db.scalars(
        select(AccountSession)
        .where(
            AccountSession.account_id == account,
            AccountSession.revoked_at.is_(None),
            AccountSession.expires_at > ctx.now,
        )
        .order_by(AccountSession.last_seen_at.desc(), AccountSession.id.desc())
    )
    return [
        SessionOut(
            id=row.id,
            method=row.method,
            user_agent=row.user_agent,
            device=row.device or device_label(row.user_agent),
            ip_address=None if row.ip_address is None else str(row.ip_address),
            remember=row.remember,
            created_at=row.created_at,
            last_seen_at=row.last_seen_at,
            expires_at=row.expires_at,
            current=row.id == ctx.session_id,
            locked=idle(SessionState(row.last_seen_at, row.expires_at), ctx.now),
        )
        for row in rows
    ]


async def own_sessions(ctx: RequestContext) -> list[SessionOut]:
    return await live_sessions(ctx, signed_in_account(ctx))


async def locked_session(
    engine: AsyncEngine, raw: str | None, *, signing_out: bool = False
) -> Reauth:
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.unlock"))
    async with transaction(engine, anonymous) as ctx:
        found = (await ctx.db.execute(LOOKUP, {"hash": digest(raw or "")})).one_or_none()
        now = ctx.now
    if found is None or ended(SessionState(found.last_seen_at, found.expires_at), now):
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    if found.impersonation is not None and not signing_out:
        raise blocked()
    return Reauth(found.session_id, found.tenant_id, found.account_id, digest(raw or ""))


async def claim_reauth(ctx: RequestContext, target: Reauth) -> int | None:
    return await ctx.db.scalar(
        update(AccountSession)
        .where(
            AccountSession.id == target.session_id,
            AccountSession.token_hash == target.token_hash,
            AccountSession.revoked_at.is_(None),
            AccountSession.expires_at > ctx.now,
            AccountSession.reauth_failures < FACTOR_FAILURES,
        )
        .values(reauth_failures=AccountSession.reauth_failures + 1)
        .returning(AccountSession.reauth_failures)
    )


async def stored_password(ctx: RequestContext, account: UUID) -> str | None:
    return await ctx.db.scalar(select(Account.password_hash).where(Account.id == account))


@dataclass(frozen=True, slots=True)
class Rotation:
    token: str
    remember: bool
    life: timedelta


async def rotate_session(ctx: RequestContext, target: Reauth, *, step_up: bool) -> Rotation | None:
    raw, hashed = new_token()
    values: dict[str, Any] = {
        "token_hash": hashed,
        "last_seen_at": ctx.now,
        "passkey_challenge": None,
        "reauth_failures": 0,
    }
    if step_up:
        values["step_up_at"] = ctx.now
    done = (
        await ctx.db.execute(
            update(AccountSession)
            .where(
                AccountSession.id == target.session_id,
                AccountSession.token_hash == target.token_hash,
                AccountSession.revoked_at.is_(None),
                AccountSession.expires_at > ctx.now,
            )
            .values(**values)
            .returning(AccountSession.remember, AccountSession.expires_at)
        )
    ).one_or_none()
    if done is None:
        return None
    return Rotation(raw, bool(done.remember), done.expires_at - ctx.now)


async def revoke_replaced(engine: AsyncEngine, raw: str | None, new: str | None) -> None:
    if not raw or raw == new:
        return
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.replace"))
    async with transaction(engine, anonymous) as ctx:
        found = (await ctx.db.execute(LOOKUP, {"hash": digest(raw)})).one_or_none()
    if found is None or found.impersonation is not None:
        return
    async with transaction(engine, company_of(found.tenant_id, found.account_id)) as ctx:
        await revoke_session(ctx, found.session_id, found.account_id, RevokedBecause.REPLACED)


async def sign_out_session(engine: AsyncEngine, raw: str | None) -> None:
    target = await locked_session(engine, raw, signing_out=True)
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        ended = (await ctx.db.execute(END_SUPPORT, {"session": target.session_id})).scalar_one()
        if not ended:
            await revoke_session(
                ctx, target.session_id, target.account_id, RevokedBecause.SIGNED_OUT
            )


async def own_account(ctx: RequestContext) -> MeOut:
    if ctx.user_id is None or ctx.tenant_id is None or ctx.session_id is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    who = (
        await ctx.db.execute(select(Account.email, Account.name).where(Account.id == ctx.user_id))
    ).one()
    company = (await ctx.db.execute(COMPANY, {"tenant": ctx.tenant_id})).one()
    session = (
        await ctx.db.execute(
            select(AccountSession.remember, AccountSession.expires_at).where(
                AccountSession.id == ctx.session_id
            )
        )
    ).one()
    return MeOut(
        account_id=ctx.user_id,
        tenant_id=ctx.tenant_id,
        email=who.email,
        name=who.name,
        company=company.slug,
        company_name=company.name,
        session_id=ctx.session_id,
        remember=session.remember,
        expires_at=session.expires_at,
        idle_minutes=int(IDLE.total_seconds() // 60),
        capabilities=sorted(ctx.capabilities),
        grants=dict(ctx.grants),
        withheld=sorted(ctx.withheld),
        impersonation=None
        if ctx.impersonation is None
        else ImpersonationBannerOut(
            by_name=ctx.impersonation.name,
            reason=ctx.impersonation.reason,
            ends_at=session.expires_at,
        ),
        roles=[
            MeRoleOut(id=role.id, name=role.name, primary=role.primary, ends_at=role.ends_at)
            for role in ctx.roles
        ],
        access_version=ctx.access_version,
    )
