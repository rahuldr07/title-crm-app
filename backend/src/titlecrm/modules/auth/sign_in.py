import asyncio
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence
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
from titlecrm.core.errors import Conflict, TooMany, Unauthorized
from titlecrm.core.security import record
from titlecrm.modules.auth import challenges, emails, guards, passwords
from titlecrm.modules.auth.challenges import EXPIRED, Check, Pending, methods_of
from titlecrm.modules.auth.flows import (
    FIND,
    company_of,
    digest,
    issue_session,
    open_challenge,
    recent,
    sign_in_policy,
)
from titlecrm.modules.auth.flows import Browser as SessionBrowser
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.models import Account, EmailKind, LoginChallenge
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.auth.proofs import Gate, Purpose
from titlecrm.modules.auth.rules import (
    CHALLENGE_LIFETIME,
    EMAIL_CODE_METHOD,
    ONE_FACTOR_METHOD,
    RESEND_GAP,
    ChallengeKind,
    ChallengeState,
    challenge_kind,
    email_code_needed,
    email_code_retry,
    enrolment_follows_code,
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
    opened = await recent(
        ctx,
        LoginChallenge.created_at,
        LoginChallenge.account_id == account,
        LoginChallenge.kind == ChallengeKind.EMAIL_CODE,
        window=timedelta(hours=1),
    )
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
    clean: bool,
    browser: Browser,
    claim: guards.Claim,
) -> Opened:
    account, fresh = matched
    company = company_of(account.tenant_id, account.account_id)
    async with transaction(engine, company) as ctx:
        current = await ctx.db.scalar(
            select(Account.id)
            .where(Account.id == account.account_id, Account.password_hash == account.password_hash)
            .with_for_update()
        )
        if current is not None:
            changes: dict[str, Any] = {} if fresh is None else {"password_hash": fresh}
            if clean:
                changes["password_checked_at"] = ctx.now
            if changes:
                await ctx.db.execute(
                    update(Account).where(Account.id == account.account_id).values(**changes)
                )
            await record(ctx, "sign_in.password_ok", account.account_id)
            methods = await methods_of(ctx, account.account_id)
            required, codes_on = await sign_in_policy(ctx)
            known = await guards.is_known_device(ctx, account.account_id, browser.known)
            needs_code = email_code_needed(known, bool(methods), required, codes_on)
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
    async with limiter.attempt(engine, client):
        await gate.demand(engine, Purpose.SIGN_IN, client, body.proof, datetime.now(UTC))
        email = normal_email(body.email)
        anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.sign_in"))
        async with transaction(engine, anonymous) as ctx:
            candidates = (await ctx.db.execute(FIND, {"email": email})).all()
        if body.company is not None:
            candidates = [row for row in candidates if row.company == body.company]
        checked = candidates[:VERIFIES]
        device = browser.known
        crowded = await limiter.crowded(engine, client, [row.account_id for row in checked])
        claims = await guards.claim_each(engine, checked, device, crowded)
        if not checked:
            async with transaction(engine, anonymous) as ctx:
                await ctx.db.execute(PARITY)
        lookup = asyncio.create_task(passwords.breached(body.password))
        try:
            matched = await verified(body.password, checked, claims)
        except BaseException:
            lookup.cancel()
            raise
        listed = await lookup
        where = {"client": client}
        if not matched or listed:
            await limiter.failed(engine, client, [row.account_id for row in checked])
            await gate.failed(engine, Purpose.SIGN_IN, client)
            for row in checked:
                claim = claims[row.account_id]
                found = any(row.account_id == hit.account_id for hit, _ in matched) and listed
                async with transaction(engine, company_of(row.tenant_id, row.account_id)) as ctx:
                    if found:
                        await record(ctx, "sign_in.password_breached", row.account_id)
                        await emails.warn(ctx, row.account_id, EmailKind.BREACHED)
                    kind = "sign_in.failed" if claim.counter else "sign_in.throttled"
                    await record(ctx, kind, row.account_id, where)
                    await guards.note_disable(ctx, row.account_id, claim)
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
        row = matched[0][0]
        return await after_password(
            engine, matched[0], listed is False, browser, claims[row.account_id]
        )


async def verified(
    password: str, checked: Sequence[Row[Any]], claims: dict[UUID, guards.Claim]
) -> list[tuple[Row[Any], str | None]]:
    matched = []
    for row in [*checked, *[None] * (VERIFIES - len(checked))]:
        claimed = row is not None and claims[row.account_id].counter is not None
        stored = row.password_hash if row is not None and claimed else None
        ok, fresh = await verify_password(password, stored)
        if ok and row is not None:
            matched.append((row, fresh))
    return matched


@dataclass(frozen=True, slots=True)
class Answer:
    method: str
    check: Check
    kinds: tuple[ChallengeKind, ...]


@dataclass(frozen=True, slots=True)
class Finished:
    token: str | None
    remember: bool
    codes: list[str]
    enrol: bool = False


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


async def enrol_after_code(ctx: RequestContext, pending: Pending) -> bool:
    required, _ = await sign_in_policy(ctx)
    if not enrolment_follows_code(bool(await methods_of(ctx, pending.account_id)), required):
        return False
    await ctx.db.execute(
        update(LoginChallenge)
        .where(LoginChallenge.id == pending.challenge_id)
        .values(
            kind=ChallengeKind.ENROL, email_code_hash=None, expires_at=ctx.now + CHALLENGE_LIFETIME
        )
    )
    await record(ctx, "sign_in.email_code_ok", pending.account_id)
    return True


async def complete(
    engine: AsyncEngine, caller: Caller, raw: str | None, browser: Browser, answer: Answer
) -> Finished:
    client, limiter, method = caller.client, caller.limiter, answer.method
    seen = browser.seen()
    remember = False
    enrol = False
    token = None
    codes = None
    async with limiter.attempt(engine, client):
        async with challenged(engine, raw, *answer.kinds) as (ctx, pending):
            codes = await answer.check(ctx, pending)
            if codes is None:
                await challenges.fail(ctx, pending, method, client)
            elif method == EMAIL_CODE_METHOD and await enrol_after_code(ctx, pending):
                enrol = True
            else:
                known = await guards.is_known_device(ctx, pending.account_id, browser.known)
                token, remember = await challenges.finish(
                    ctx, pending, method, seen, digest(browser.raw_device)
                )
                if not known:
                    await new_device_notice(ctx, pending.account_id, seen)
        if codes is None:
            await limiter.failed(engine, client)
    if codes is None or (token is None and not enrol):
        raise Unauthorized("auth.second_factor_failed", MISSED)
    return Finished(token, remember, codes, enrol)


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
