from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from math import ceil
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import Row, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.devices import device_label
from titlecrm.core.errors import Conflict, Forbidden, TooMany, Unauthorized
from titlecrm.core.security import record
from titlecrm.modules.auth import challenges, emails, guards, passwords
from titlecrm.modules.auth.challenges import EXPIRED, Check, Pending, methods_of
from titlecrm.modules.auth.flows import (
    FIND,
    company_of,
    digest,
    email_codes_on,
    issue_session,
    open_challenge,
    second_factor_required,
)
from titlecrm.modules.auth.flows import Browser as SessionBrowser
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.models import Account, EmailKind, LoginChallenge
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.auth.proofs import Gate, Purpose
from titlecrm.modules.auth.rules import (
    DISABLE_AT,
    EMAIL_CODE_METHOD,
    ONE_FACTOR_METHOD,
    RESEND_GAP,
    ChallengeKind,
    ChallengeState,
    challenge_kind,
    email_code_needed,
    email_code_retry,
    normal_email,
    usable,
)
from titlecrm.modules.auth.schemas import PasswordSignInCreate

STAFF_ZONE = ZoneInfo("Asia/Kolkata")
CHALLENGE = text("SELECT * FROM challenge_by_token(:hash)")
PARITY = text("SELECT 1")
VERIFIES = 3
FAILED = (
    "Those details do not match an account, or it has had too many tries;"
    " check them, wait a minute, or reset your password."
)
MISSED = "That did not match; try again, or use another method."
BREACHED = "This password appeared in a data breach; reset it to sign in."


@dataclass(frozen=True, slots=True)
class Caller:
    client: str
    limiter: ClientFailures
    gate: Gate


@dataclass(frozen=True, slots=True)
class Opened:
    challenge: str = ""
    methods: list[str] = field(default_factory=list[str])
    session: str | None = None


@dataclass(frozen=True, slots=True)
class Browser:
    known: bytes | None
    raw_device: str
    user_agent: str | None
    ip_address: str | None = None
    remember: bool = False

    def seen(self) -> SessionBrowser:
        return SessionBrowser(self.user_agent, self.ip_address, self.remember)


async def refuse_code_flood(ctx: RequestContext, account: UUID) -> None:
    opened = (
        await ctx.db.scalars(
            select(LoginChallenge.created_at).where(
                LoginChallenge.account_id == account,
                LoginChallenge.kind == ChallengeKind.EMAIL_CODE,
                LoginChallenge.created_at > ctx.now - timedelta(hours=1),
            )
        )
    ).all()
    wait = email_code_retry(opened, ctx.now)
    if wait is not None:
        raise TooMany(
            "auth.too_many_codes",
            "Too many sign-in codes were sent for this account; try again later.",
            headers={"retry-after": str(max(1, ceil(wait.total_seconds())))},
        )


async def after_password(
    engine: AsyncEngine,
    matched: tuple[Row[Any], str | None],
    password: str,
    browser: Browser,
    claim: guards.Claim,
) -> Opened:
    account, fresh = matched
    company = company_of(account.tenant_id, account.account_id)
    found = None if account.password_checked else await passwords.breached(password)
    if found:
        async with transaction(engine, company) as ctx:
            await record(ctx, "sign_in.password_breached", account.account_id)
        raise Forbidden("auth.password_breached", BREACHED)
    async with transaction(engine, company) as ctx:
        current = await ctx.db.scalar(
            select(Account.id)
            .where(Account.id == account.account_id, Account.password_hash == account.password_hash)
            .with_for_update()
        )
        if current is not None:
            changes: dict[str, Any] = {} if fresh is None else {"password_hash": fresh}
            if found is False:
                changes["password_checked_at"] = ctx.now
            if changes:
                await ctx.db.execute(
                    update(Account).where(Account.id == account.account_id).values(**changes)
                )
            await record(ctx, "sign_in.password_ok", account.account_id)
            methods = await methods_of(ctx, account.account_id)
            required = await second_factor_required(ctx)
            known = await guards.is_known_device(ctx, account.account_id, browser.known)
            needs_code = email_code_needed(
                known, bool(methods), required, await email_codes_on(ctx)
            )
            if not methods and not required and not needs_code:
                device_digest = digest(browser.raw_device)
                await guards.clear(ctx, account.account_id, device_digest)
                await guards.remember_device(ctx, account.account_id, device_digest)
                token, _ = await issue_session(
                    ctx, account.account_id, ONE_FACTOR_METHOD, browser.seen()
                )
                return Opened(session=token)
            if needs_code:
                await refuse_code_flood(ctx, account.account_id)
            raw, made = await open_challenge(
                ctx, account.account_id, challenge_kind(needs_code, bool(methods)), browser.remember
            )
            if needs_code:
                pending = Pending(made, account.tenant_id, account.account_id)
                await challenges.send_email_code(ctx, pending)
                return Opened(challenge=raw, methods=[EMAIL_CODE_METHOD])
            return Opened(challenge=raw, methods=methods)
        await guards.give_back(ctx, account.account_id, browser.known, claim)
    raise Unauthorized("auth.sign_in_failed", FAILED)


async def with_password(
    engine: AsyncEngine,
    body: PasswordSignInCreate,
    caller: Caller,
    browser: Browser,
) -> Opened:
    client, limiter, gate = caller.client, caller.limiter, caller.gate
    with limiter.attempt(client):
        gate.demand(Purpose.SIGN_IN, client, body.proof, datetime.now(UTC))
        email = normal_email(body.email)
        anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.sign_in"))
        async with transaction(engine, anonymous) as ctx:
            candidates = (await ctx.db.execute(FIND, {"email": email})).all()
        if body.company is not None:
            candidates = [row for row in candidates if row.company == body.company]
        checked = candidates[:VERIFIES]
        device = browser.known
        claims = await guards.claim_each(engine, checked, device)
        if not checked:
            async with transaction(engine, anonymous) as ctx:
                await ctx.db.execute(PARITY)
        matched = []
        for row in [*checked, *[None] * (VERIFIES - len(checked))]:
            claimed = row is not None and claims[row.account_id].counter is not None
            stored = row.password_hash if row is not None and claimed else None
            ok, fresh = await verify_password(body.password, stored)
            if ok and row is not None:
                matched.append((row, fresh))
        if not matched:
            limiter.failed(client)
            gate.failed(Purpose.SIGN_IN, client)
            where = {"client": client}
            for row in checked:
                claim = claims[row.account_id]
                async with transaction(engine, company_of(row.tenant_id, row.account_id)) as ctx:
                    kind = "sign_in.failed" if claim.counter else "sign_in.throttled"
                    await record(ctx, kind, row.account_id, where)
                    if claim.counter == "account" and claim.failures == DISABLE_AT:
                        await record(ctx, "password.disabled", row.account_id)
            if not checked:
                async with transaction(engine, anonymous) as ctx:
                    await record(ctx, "sign_in.failed", None, where)
            raise Unauthorized("auth.sign_in_failed", FAILED)
        keep = matched[0][0].account_id if len(matched) == 1 else None
        await guards.give_back_except(engine, checked, claims, keep, device)
        if len(matched) > 1:
            raise Conflict(
                "auth.choose_company",
                "This email signs in to more than one company; choose one.",
                fields={"company": ", ".join(row.company for row, _ in matched)},
            )
        claim = claims[matched[0][0].account_id]
        return await after_password(engine, matched[0], body.password, browser, claim)


@dataclass(frozen=True, slots=True)
class Answer:
    method: str
    check: Check
    kinds: tuple[ChallengeKind, ...]


@dataclass(frozen=True, slots=True)
class Finished:
    token: str
    remember: bool
    codes: list[str]


@asynccontextmanager
async def challenged(
    engine: AsyncEngine, raw: str | None, *kinds: ChallengeKind
) -> AsyncIterator[tuple[RequestContext, Pending]]:
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.challenge"))
    async with transaction(engine, anonymous) as ctx:
        found = (await ctx.db.execute(CHALLENGE, {"hash": digest(raw or "")})).one_or_none()
        now = ctx.now
    if found is None or not usable(
        ChallengeState(found.expires_at, found.used_at, found.failures), now
    ):
        raise Unauthorized("auth.challenge_expired", EXPIRED)
    pending = Pending(found.challenge_id, found.tenant_id, found.account_id, kinds=kinds)
    async with transaction(engine, company_of(pending.tenant_id, pending.account_id)) as ctx:
        await ctx.db.execute(
            select(Account.id).where(Account.id == pending.account_id).with_for_update()
        )
        await challenges.require_stage(ctx, pending, pending.kinds)
        yield ctx, pending


async def at_stage[T](
    engine: AsyncEngine,
    raw: str | None,
    kind: ChallengeKind,
    step: Callable[[RequestContext, Pending], Awaitable[T]],
) -> T:
    async with challenged(engine, raw, kind) as (ctx, pending):
        return await step(ctx, pending)


async def resend_code(engine: AsyncEngine, raw: str | None) -> None:
    if not await at_stage(engine, raw, ChallengeKind.EMAIL_CODE, challenges.send_email_code):
        raise TooMany(
            "auth.sent_recently",
            "A code was sent less than a minute ago; check your inbox, then try again.",
            headers={"retry-after": str(int(RESEND_GAP.total_seconds()))},
        )


async def complete(
    engine: AsyncEngine, caller: Caller, raw: str | None, browser: Browser, answer: Answer
) -> Finished:
    client, limiter, method = caller.client, caller.limiter, answer.method
    seen = browser.seen()
    remember = False
    with limiter.attempt(client):
        async with challenged(engine, raw, *answer.kinds) as (ctx, pending):
            codes = await answer.check(ctx, pending)
            token = None
            if codes is None:
                await challenges.fail(ctx, pending, method, client)
            else:
                remember = bool(
                    await ctx.db.scalar(
                        select(LoginChallenge.remember).where(
                            LoginChallenge.id == pending.challenge_id
                        )
                    )
                )
                token = await challenges.finish(
                    ctx, pending, method, seen, digest(browser.raw_device)
                )
                if method == EMAIL_CODE_METHOD:
                    await new_device_notice(ctx, pending.account_id, seen)
        if codes is None:
            limiter.failed(client)
    if codes is None or token is None:
        raise Unauthorized("auth.second_factor_failed", MISSED)
    return Finished(token, remember, codes)


async def new_device_notice(ctx: RequestContext, account: UUID, seen: SessionBrowser) -> None:
    who = (
        await ctx.db.execute(select(Account.email, Account.name).where(Account.id == account))
    ).one()
    at = ctx.now.astimezone(STAFF_ZONE).strftime("%d %b %Y, %H:%M IST")
    await emails.queue(
        ctx,
        account,
        EmailKind.NEW_DEVICE,
        who.email,
        name=who.name,
        device=device_label(seen.user_agent),
        ip=seen.ip_address or "unknown address",
        at=at,
    )
