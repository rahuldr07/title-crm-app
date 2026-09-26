from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Annotated
from uuid import UUID, uuid7

import structlog
from fastapi import Depends, Request

from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Unauthorized
from titlecrm.core.middleware import request_id


@dataclass(frozen=True, slots=True)
class Identity:
    tenant_id: UUID
    actor: UserActor
    capabilities: frozenset[str]
    session_id: UUID | None = None
    stepped_up_at: datetime | None = None


type Resolve = Callable[[RequestContext], Awaitable[frozenset[str]]]


def _context(request: Request, who: Identity) -> RequestContext:
    structlog.contextvars.bind_contextvars(
        tenant_id=str(who.tenant_id), user_id=str(who.actor.user_id)
    )
    return RequestContext(
        scope=Scope.TENANT,
        actor=who.actor,
        tenant_id=who.tenant_id,
        capabilities=who.capabilities,
        session_id=who.session_id,
        stepped_up_at=who.stepped_up_at,
        request_id=request_id(request) or f"req_{uuid7().hex}",
    )


async def identity(request: Request) -> Identity:
    identify = getattr(request.app.state, "identify", None)
    if identify is None:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    who: Identity = await identify(request)
    resolve: Resolve | None = getattr(request.app.state, "resolve", None)
    if resolve is None:
        return replace(who, capabilities=frozenset())
    async with transaction(request.app.state.engine, _context(request, who), read_only=True) as ctx:
        return replace(who, capabilities=await resolve(ctx))


async def _command(
    request: Request, who: Annotated[Identity, Depends(identity)]
) -> AsyncIterator[RequestContext]:
    async with transaction(request.app.state.engine, _context(request, who)) as ctx:
        yield ctx


async def _query(
    request: Request, who: Annotated[Identity, Depends(identity)]
) -> AsyncIterator[RequestContext]:
    async with transaction(request.app.state.engine, _context(request, who), read_only=True) as ctx:
        yield ctx


Command = Annotated[RequestContext, Depends(_command, scope="function")]
Query = Annotated[RequestContext, Depends(_query, scope="function")]
