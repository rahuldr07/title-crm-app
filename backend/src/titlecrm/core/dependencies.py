from collections.abc import AsyncIterator, Awaitable, Callable, Mapping
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace
from datetime import datetime
from typing import Annotated
from uuid import UUID, uuid7

import structlog
from fastapi import Depends, Request, Response

from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.context import (
    HeldRole,
    Impersonation,
    RequestContext,
    Resolved,
    Scope,
    UserActor,
)
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem, Unauthorized
from titlecrm.core.middleware import request_id
from titlecrm.core.refusals import log_impersonated, log_refusal, record_impersonated


@dataclass(frozen=True, slots=True)
class Identity:
    tenant_id: UUID
    actor: UserActor
    capabilities: frozenset[str]
    session_id: UUID | None = None
    stepped_up_at: datetime | None = None
    passkey_session: bool = False
    withheld: frozenset[str] = frozenset()
    second_factor_required: bool = True
    impersonation: Impersonation | None = None
    granted: Mapping[str, PermissionScope] | None = None
    access_version: str | None = None
    roles: tuple[HeldRole, ...] = ()
    ends_at: datetime | None = None


ACCESS_VERSION = "X-Access-Version"

type Resolve = Callable[[RequestContext], Awaitable[Resolved]]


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
        passkey_session=who.passkey_session,
        second_factor_required=who.second_factor_required,
        withheld=who.withheld,
        impersonation=who.impersonation,
        granted=who.granted,
        access_version=who.access_version,
        roles=who.roles,
        request_id=request_id(request) or f"req_{uuid7().hex}",
    )


async def identity(request: Request, response: Response) -> Identity:
    identify = getattr(request.app.state, "identify", None)
    if identify is None:
        raise Unauthorized("auth.signed_out", "Sign in to continue.")
    who: Identity = await identify(request)
    resolve: Resolve | None = getattr(request.app.state, "resolve", None)
    if resolve is None:
        return replace(who, capabilities=frozenset(), withheld=frozenset())
    async with transaction(request.app.state.engine, _context(request, who), read_only=True) as ctx:
        found = await resolve(ctx)
    if found.version is not None:
        response.headers[ACCESS_VERSION] = found.version
    return replace(
        who,
        capabilities=found.held,
        withheld=found.withheld,
        granted=found.grants,
        access_version=found.version,
        roles=found.roles,
    )


def _resolver(request: Request) -> Resolve:
    found: Resolve | None = getattr(request.app.state, "resolve", None)
    if found is None:
        raise RuntimeError("app.state.resolve is not bound, so privilege cannot be checked")
    return found


@asynccontextmanager
async def _scoped(
    request: Request, who: Identity, *, read_only: bool
) -> AsyncIterator[RequestContext]:
    opened = _context(request, who)
    inside = opened.impersonation is not None and not read_only
    logged = False
    try:
        async with transaction(request.app.state.engine, opened, read_only=read_only) as ctx:
            yield ctx
            if inside:
                await record_impersonated(ctx, request)
                logged = True
    except Problem as refusal:
        await log_refusal(request.app.state.engine, request, opened, refusal)
        raise
    finally:
        if opened.impersonation is not None and not logged:
            await log_impersonated(request.app.state.engine, request, opened)


async def _command(
    request: Request, who: Annotated[Identity, Depends(identity)]
) -> AsyncIterator[RequestContext]:
    async with _scoped(request, who, read_only=False) as ctx:
        yield ctx


async def _query(
    request: Request, who: Annotated[Identity, Depends(identity)]
) -> AsyncIterator[RequestContext]:
    async with _scoped(request, who, read_only=True) as ctx:
        yield ctx


Command = Annotated[RequestContext, Depends(_command, scope="function")]
Query = Annotated[RequestContext, Depends(_query, scope="function")]
Resolver = Annotated[Resolve, Depends(_resolver)]
