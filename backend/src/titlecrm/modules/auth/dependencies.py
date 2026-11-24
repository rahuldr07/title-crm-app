import hashlib
import hmac
from typing import Annotated
from uuid import UUID

from fastapi import Depends, Request
from sqlalchemy import text

from titlecrm.core.config import settings
from titlecrm.core.context import Impersonation, RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Forbidden, Unauthorized
from titlecrm.core.middleware import client_key
from titlecrm.modules.auth.flows import LOOKUP, SIGNED_OUT, digest
from titlecrm.modules.auth.guards import ClientFailures
from titlecrm.modules.auth.proofs import Gate
from titlecrm.modules.auth.rules import (
    IDLE,
    PASSKEY_METHOD,
    SessionState,
    due_for_touch,
    ended,
    idle,
)
from titlecrm.modules.auth.sign_in import Caller

COOKIE = "__Host-Http-tcrm_sid"
CHALLENGE_COOKIE = "__Host-Http-tcrm_login"
DEVICE_COOKIE = "__Host-Http-tcrm_device"
CSRF_LABEL = b"titlecrm.csrf"
SAFE = {"GET", "HEAD", "OPTIONS"}
TOUCH = text("SELECT touch_session(:id)")
Who = Annotated[Identity, Depends(identity)]


def csrf_token(session: UUID) -> str:
    secret = settings().session_secret
    if secret is None:
        raise RuntimeError("TITLECRM_SESSION_SECRET is not set")
    key = hmac.new(secret.get_secret_value().encode(), CSRF_LABEL, hashlib.sha256).digest()
    return hmac.new(key, session.bytes, hashlib.sha256).hexdigest()


def client_failures(request: Request) -> ClientFailures:
    return request.app.state.client_failures


def proof_gate(request: Request) -> Gate:
    return request.app.state.proof_gate


def caller(request: Request) -> Caller:
    return Caller(client_key(request.scope), client_failures(request), proof_gate(request))


def device_hash(request: Request) -> bytes | None:
    raw = request.cookies.get(DEVICE_COOKIE)
    return digest(raw) if raw else None


def impersonation_of(found: dict[str, str] | None) -> Impersonation | None:
    if not found:
        return None
    return Impersonation(UUID(found["by"]), UUID(found["tenant"]), found["name"], found["reason"])


async def identify(request: Request, *, touch: bool = True) -> Identity:
    raw = request.cookies.get(COOKIE)
    if not raw:
        raise Unauthorized("auth.signed_out", SIGNED_OUT)
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.session"))
    async with transaction(request.app.state.engine, anonymous) as ctx:
        found = (await ctx.db.execute(LOOKUP, {"hash": digest(raw)})).one_or_none()
        if found is None:
            raise Unauthorized("auth.signed_out", SIGNED_OUT)
        state = SessionState(last_seen_at=found.last_seen_at, expires_at=found.expires_at)
        if ended(state, ctx.now):
            raise Unauthorized("auth.session_expired", "Your session has ended; sign in again.")
        if idle(state, ctx.now):
            raise Unauthorized("auth.session_idle", "You have been away; unlock to continue.")
        touched = (
            touch
            and due_for_touch(state, ctx.now)
            and request.headers.get("x-poll") != "1"
            and request.headers.get("accept") != "text/event-stream"
        )
        if touched:
            await ctx.db.execute(TOUCH, {"id": found.session_id})
        seen = ctx.now if touched else found.last_seen_at
    if request.method not in SAFE and not hmac.compare_digest(
        request.headers.get("x-csrf-token", "").encode("latin-1"),
        csrf_token(found.session_id).encode(),
    ):
        raise Forbidden("auth.csrf", "This request lacks its cross-site token; reload the page.")
    return Identity(
        found.tenant_id,
        UserActor(found.account_id),
        frozenset(),
        session_id=found.session_id,
        stepped_up_at=found.step_up_at,
        passkey_session=found.method == PASSKEY_METHOD,
        second_factor_required=found.second_factor_required,
        impersonation=impersonation_of(found.impersonation),
        ends_at=min(found.expires_at, seen + IDLE),
    )
