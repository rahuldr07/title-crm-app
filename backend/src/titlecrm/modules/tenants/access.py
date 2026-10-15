import hashlib
import hmac
import secrets
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Unauthorized
from titlecrm.core.passkeys import (
    authenticated,
    authentication,
    credential_id,
    registered,
    registration,
)
from titlecrm.modules.tenants import events
from titlecrm.modules.tenants.models import (
    PlatformAccount,
    PlatformPasskey,
    PlatformSession,
    PlatformStatus,
)
from titlecrm.modules.tenants.rules import (
    ABSOLUTE,
    CHALLENGE_LIFETIME,
    ENROL_WINDOW,
    SessionState,
    due_for_touch,
    ended,
    idle,
    normal_email,
)

SIGNED_OUT = "Sign in to continue."
REFUSED = "That passkey sign-in did not work; try again."
ENROL_REFUSED = "That enrolment link is not valid or has expired."
MOST_PASSKEYS = 5


def digest(raw: str) -> bytes:
    return hashlib.sha256(raw.encode()).digest()


def csrf_token(session: UUID) -> str:
    secret = settings().session_secret
    if secret is None:
        raise RuntimeError("TITLECRM_SESSION_SECRET is not set")
    return hmac.new(
        secret.get_secret_value().encode(), b"platform:" + session.bytes, hashlib.sha256
    ).hexdigest()


def decoy_credential(email: str) -> bytes:
    secret = settings().session_secret
    if secret is None:
        raise RuntimeError("TITLECRM_SESSION_SECRET is not set")
    return hmac.new(
        secret.get_secret_value().encode(),
        b"platform-decoy:" + normal_email(email).encode(),
        hashlib.sha256,
    ).digest()


async def note_failed_sign_in(engine: AsyncEngine, client: str) -> None:
    async with transaction(engine, platform_context("tenants.sign_in")) as ctx:
        await events.note(ctx, "platform.sign_in_failed", None, {"client": client})


def platform_context(who: str) -> RequestContext:
    return RequestContext(scope=Scope.PLATFORM, actor=SystemActor(who))


async def create_platform_account(ctx: RequestContext, email: str, name: str) -> str:
    ctx.require_platform()
    await ctx.set_command("tenants.create_platform_account")
    raw = secrets.token_urlsafe(32)
    address = normal_email(email)
    existing = await ctx.db.scalar(
        select(PlatformAccount.id).where(PlatformAccount.email == address)
    )
    if existing is not None:
        raise Conflict("tenants.platform_account_exists", "That person already has an account.")
    made = uuid7()
    ctx.db.add(
        PlatformAccount(
            id=made,
            email=address,
            name=name,
            status=PlatformStatus.INVITED,
            enrol_token_hash=digest(raw),
            enrol_expires_at=ctx.now + ENROL_WINDOW,
        )
    )
    await ctx.db.flush()
    await events.note(ctx, "platform.account_created", None, {"account": str(made)})
    return raw


async def _enrolling(ctx: RequestContext, email: str, token: str) -> PlatformAccount:
    found = await ctx.db.scalar(
        select(PlatformAccount)
        .where(PlatformAccount.email == normal_email(email))
        .with_for_update()
    )
    if (
        found is None
        or found.status is not PlatformStatus.INVITED
        or found.enrol_token_hash is None
        or found.enrol_expires_at is None
        or found.enrol_expires_at <= ctx.now
        or not hmac.compare_digest(found.enrol_token_hash, digest(token))
    ):
        raise Unauthorized("tenants.enrol_refused", ENROL_REFUSED)
    return found


async def enrol_options(engine: AsyncEngine, email: str, token: str) -> dict[str, Any]:
    async with transaction(engine, platform_context("tenants.enrol")) as ctx:
        found = await _enrolling(ctx, email, token)
        options, challenge = registration(found.id, found.email, found.name)
        found.challenge = challenge
        found.challenge_expires_at = ctx.now + CHALLENGE_LIFETIME
        return options


async def enrol(
    engine: AsyncEngine, email: str, token: str, credential: dict[str, Any], name: str
) -> None:
    async with transaction(engine, platform_context("tenants.enrol")) as ctx:
        found = await _enrolling(ctx, email, token)
        challenge, expires = found.challenge, found.challenge_expires_at
        found.challenge = None
        found.challenge_expires_at = None
        verified = (
            None
            if challenge is None or expires is None or expires <= ctx.now
            else registered(credential, challenge)
        )
        if verified is None or await ctx.db.scalar(
            select(PlatformPasskey.id).where(PlatformPasskey.credential_id == verified[0])
        ):
            raise Unauthorized("tenants.enrol_refused", ENROL_REFUSED)
        ctx.db.add(
            PlatformPasskey(
                account_id=found.id,
                credential_id=verified[0],
                public_key=verified[1],
                sign_count=verified[2],
                name=name,
            )
        )
        found.status = PlatformStatus.ACTIVE
        found.enrol_token_hash = None
        found.enrol_expires_at = None
        await ctx.db.flush()
        await events.note(ctx, "platform.enrolled", None, {"account": str(found.id)})


async def sign_in_options(engine: AsyncEngine, email: str) -> dict[str, Any]:
    async with transaction(engine, platform_context("tenants.sign_in")) as ctx:
        found = await ctx.db.scalar(
            select(PlatformAccount)
            .where(
                PlatformAccount.email == normal_email(email),
                PlatformAccount.status == PlatformStatus.ACTIVE,
            )
            .with_for_update()
        )
        keys: list[bytes] = (
            []
            if found is None
            else list(
                await ctx.db.scalars(
                    select(PlatformPasskey.credential_id).where(
                        PlatformPasskey.account_id == found.id
                    )
                )
            )
        )
        options, challenge = authentication(keys or [decoy_credential(email)])
        if found is not None:
            found.challenge = challenge
            found.challenge_expires_at = ctx.now + CHALLENGE_LIFETIME
        return options


async def sign_in(engine: AsyncEngine, email: str, credential: dict[str, Any]) -> str:
    async with transaction(engine, platform_context("tenants.sign_in")) as ctx:
        found = await ctx.db.scalar(
            select(PlatformAccount)
            .where(
                PlatformAccount.email == normal_email(email),
                PlatformAccount.status == PlatformStatus.ACTIVE,
            )
            .with_for_update()
        )
        raw_id = credential_id(credential)
        key = (
            None
            if found is None or raw_id is None
            else await ctx.db.scalar(
                select(PlatformPasskey)
                .where(
                    PlatformPasskey.account_id == found.id, PlatformPasskey.credential_id == raw_id
                )
                .with_for_update()
            )
        )
        challenge = None if found is None else found.challenge
        expires = None if found is None else found.challenge_expires_at
        if found is not None:
            found.challenge = None
            found.challenge_expires_at = None
        count = (
            None
            if key is None or challenge is None or expires is None or expires <= ctx.now
            else authenticated(credential, challenge, key.public_key, key.sign_count)
        )
        if found is None or key is None or count is None:
            raise Unauthorized("tenants.sign_in_refused", REFUSED)
        key.sign_count, key.last_used_at = count, ctx.now
        raw = secrets.token_urlsafe(32)
        ctx.db.add(
            PlatformSession(
                account_id=found.id,
                token_hash=digest(raw),
                last_seen_at=ctx.now,
                expires_at=ctx.now + ABSOLUTE,
            )
        )
        await ctx.db.flush()
        await events.note(ctx, "platform.signed_in", None, {"account": str(found.id)})
        return raw


async def locate(engine: AsyncEngine, raw: str, poll: bool) -> tuple[UUID, UUID]:
    async with transaction(engine, platform_context("tenants.session")) as ctx:
        row = (
            await ctx.db.execute(
                select(PlatformSession, PlatformAccount.status)
                .join(PlatformAccount, PlatformAccount.id == PlatformSession.account_id)
                .where(
                    PlatformSession.token_hash == digest(raw),
                    PlatformSession.revoked_at.is_(None),
                )
            )
        ).one_or_none()
        if row is None or row.status is not PlatformStatus.ACTIVE:
            raise Unauthorized("auth.signed_out", SIGNED_OUT)
        session = row[0]
        state = SessionState(session.last_seen_at, session.expires_at)
        if ended(state, ctx.now):
            raise Unauthorized("auth.session_expired", "Your session has ended; sign in again.")
        if idle(state, ctx.now):
            raise Unauthorized("auth.session_idle", "You have been away; sign in again.")
        if due_for_touch(state, ctx.now) and not poll:
            session.last_seen_at = ctx.now
        return session.id, session.account_id


async def sign_out(engine: AsyncEngine, raw: str | None) -> None:
    if not raw:
        return
    async with transaction(engine, platform_context("tenants.sign_out")) as ctx:
        await ctx.db.execute(
            update(PlatformSession)
            .where(PlatformSession.token_hash == digest(raw), PlatformSession.revoked_at.is_(None))
            .values(revoked_at=ctx.now)
        )


async def whoami(ctx: RequestContext) -> PlatformAccount:
    ctx.require_platform()
    return (
        await ctx.db.scalars(select(PlatformAccount).where(PlatformAccount.id == ctx.user_id))
    ).one()
