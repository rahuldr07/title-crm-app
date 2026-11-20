from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import STEP_UP, RequestContext, blocked
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity
from titlecrm.core.errors import Forbidden, Invalid, Unauthorized
from titlecrm.core.security import record
from titlecrm.modules.auth import challenges, guards
from titlecrm.modules.auth.challenges import methods_of
from titlecrm.modules.auth.flows import (
    SIGNED_OUT,
    Reauth,
    claim_reauth,
    company_of,
    digest,
    lock_account,
    locked_session,
    revoke_session,
    rotate_session,
    second_factor_required,
    stored_password,
)
from titlecrm.modules.auth.passwords import verify_password
from titlecrm.modules.auth.rules import FACTOR_FAILURES, RevokedBecause
from titlecrm.modules.auth.sign_in import MISSED, Caller

FIELD = {"password": "password", "totp": "code", "passkey": "credential", "recovery_code": "code"}
FACTOR_STEP_UP = "Confirm it is you with your passkey, authenticator code or a recovery code."
type Knows = Callable[[RequestContext, Reauth], Awaitable[bool]]


@dataclass(frozen=True, slots=True)
class Given:
    method: str
    answer: Knows | str


@dataclass(frozen=True, slots=True)
class Rotated:
    until: datetime
    token: str
    remember: bool
    life: timedelta


async def target_of(engine: AsyncEngine, raw: str | None, who: Identity | None) -> Reauth:
    if who is not None and who.impersonation is not None:
        raise blocked()
    if who is None:
        return await locked_session(engine, raw)
    if who.session_id is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    return Reauth(who.session_id, who.tenant_id, who.actor.user_id, digest(raw or ""))


async def refuse_password(engine: AsyncEngine, raw: str | None, who: Identity) -> None:
    target = await target_of(engine, raw, who)
    company = company_of(target.tenant_id, target.account_id)
    async with transaction(engine, company, read_only=True) as ctx:
        factored = bool(await methods_of(ctx, target.account_id))
        strict = await second_factor_required(ctx)
    if factored or strict:
        raise Forbidden("auth.second_factor_needed", FACTOR_STEP_UP)


async def reauthenticate(
    engine: AsyncEngine, caller: Caller, raw: str | None, who: Identity | None, given: Given
) -> Rotated:
    async with caller.limiter.attempt(engine, caller.client):
        return await answered(engine, caller, raw, who, given)


async def answered(
    engine: AsyncEngine, caller: Caller, raw: str | None, who: Identity | None, given: Given
) -> Rotated:
    client, method, answer = caller.client, given.method, given.answer
    target, step_up = await target_of(engine, raw, who), who is not None
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        if isinstance(answer, str):
            await guards.refuse_standing(ctx, target.account_id)
        tries = await claim_reauth(ctx, target)
        stored = await stored_password(ctx, target.account_id) if isinstance(answer, str) else None
    if tries is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    verified = isinstance(answer, str) and (await verify_password(answer, stored))[0]
    done, missed = (
        ("session.stepped_up", "session.step_up_failed")
        if step_up
        else ("session.unlocked", "session.unlock_failed")
    )
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        await lock_account(ctx, target.account_id)
        matched = verified if isinstance(answer, str) else await answer(ctx, target)
        rotated = await rotate_session(ctx, target, step_up=step_up) if matched else None
        if rotated is not None:
            await record(ctx, done, target.account_id, {"method": method})
        elif not matched:
            if tries >= FACTOR_FAILURES:
                await revoke_session(
                    ctx, target.session_id, target.account_id, RevokedBecause.TOO_MANY_TRIES
                )
            await guards.count_failure(ctx, target.account_id)
            await record(ctx, missed, target.account_id, {"method": method, "client": client})
        until = ctx.now + STEP_UP
    if not matched:
        await caller.limiter.failed(engine, client)
        if tries >= FACTOR_FAILURES:
            raise Unauthorized("auth.signed_out", "Too many wrong answers; sign in again.")
        raise Invalid(
            "auth.step_up_failed" if step_up else "auth.unlock_failed",
            MISSED,
            fields={FIELD[method]: "That did not match."},
        )
    if rotated is None:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    return Rotated(until, rotated.token, rotated.remember, rotated.life)


async def session_options(
    engine: AsyncEngine, raw: str | None, who: Identity | None
) -> dict[str, Any]:
    target = await target_of(engine, raw, who)
    async with transaction(engine, company_of(target.tenant_id, target.account_id)) as ctx:
        return await challenges.session_passkey_options(ctx, target.session_id, target.account_id)


def passkey(credential: dict[str, Any]) -> Knows:
    return lambda ctx, target: challenges.session_passkey_matches(
        ctx, target.session_id, target.account_id, credential
    )
