import hashlib
import hmac
from uuid import UUID

from fastapi import Request
from sqlalchemy import text

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity
from titlecrm.core.errors import Forbidden, Unauthorized
from titlecrm.modules.auth.flows import digest
from titlecrm.modules.auth.rules import SessionState, due_for_touch, expired

COOKIE = "__Host-Http-tcrm_sid"
CHALLENGE_COOKIE = "__Host-Http-tcrm_login"
SAFE = {"GET", "HEAD", "OPTIONS"}
LOOKUP = text("SELECT * FROM session_by_token(:hash)")
TOUCH = text("SELECT touch_session(:id)")


def csrf_token(session: UUID) -> str:
    secret = settings().session_secret
    if secret is None:
        raise RuntimeError("TITLECRM_SESSION_SECRET is not set")
    return hmac.new(secret.get_secret_value().encode(), session.bytes, hashlib.sha256).hexdigest()


async def identify(request: Request) -> Identity:
    raw = request.cookies.get(COOKIE)
    if not raw:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("auth.session"))
    async with transaction(request.app.state.engine, anonymous) as ctx:
        found = (await ctx.db.execute(LOOKUP, {"hash": digest(raw)})).one_or_none()
        if found is None:
            raise Unauthorized("auth.signed_out", "Sign in to continue.")
        state = SessionState(last_seen_at=found.last_seen_at, expires_at=found.expires_at)
        if expired(state, ctx.now):
            raise Unauthorized("auth.session_expired", "Your session has ended; sign in again.")
        if due_for_touch(state, ctx.now) and request.headers.get("x-poll") != "1":
            await ctx.db.execute(TOUCH, {"id": found.session_id})
    if request.method not in SAFE and not hmac.compare_digest(
        request.headers.get("x-csrf-token", "").encode("latin-1"),
        csrf_token(found.session_id).encode(),
    ):
        raise Forbidden("auth.csrf", "This request lacks its cross-site token; reload the page.")
    return Identity(
        found.tenant_id, UserActor(found.account_id), frozenset(), session_id=found.session_id
    )
