import hmac
from collections.abc import AsyncIterator
from typing import Annotated
from uuid import uuid7

import structlog
from fastapi import Depends, Request

from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Forbidden, Unauthorized
from titlecrm.core.middleware import request_id
from titlecrm.modules.tenants import access

COOKIE = "__Host-Http-tcrm_platform"
SAFE = {"GET", "HEAD", "OPTIONS"}


async def _refuse_company_session(request: Request) -> None:
    identify = getattr(request.app.state, "identify", None)
    if identify is not None:
        try:
            await identify(request)
        except Unauthorized:
            pass
        else:
            raise Forbidden("platform.only", "This is for platform staff only.")


async def _context(request: Request) -> RequestContext:
    raw = request.cookies.get(COOKIE)
    if not raw:
        await _refuse_company_session(request)
        raise Unauthorized("auth.signed_out", access.SIGNED_OUT)
    engine = request.app.state.engine
    session, account = await access.locate(engine, raw, request.headers.get("x-poll") == "1")
    if request.method not in SAFE and not hmac.compare_digest(
        request.headers.get("x-csrf-token", "").encode("latin-1"),
        access.csrf_token(session).encode(),
    ):
        raise Forbidden("auth.csrf", "This request lacks its cross-site token; reload the page.")
    structlog.contextvars.bind_contextvars(platform_user_id=str(account))
    return RequestContext(
        scope=Scope.PLATFORM,
        actor=UserActor(account),
        session_id=session,
        passkey_session=True,
        request_id=request_id(request) or f"req_{uuid7().hex}",
    )


async def _command(request: Request) -> AsyncIterator[RequestContext]:
    async with transaction(request.app.state.engine, await _context(request)) as ctx:
        yield ctx


async def _query(request: Request) -> AsyncIterator[RequestContext]:
    async with transaction(
        request.app.state.engine, await _context(request), read_only=True
    ) as ctx:
        yield ctx


PlatformCommand = Annotated[RequestContext, Depends(_command, scope="function")]
PlatformQuery = Annotated[RequestContext, Depends(_query, scope="function")]
