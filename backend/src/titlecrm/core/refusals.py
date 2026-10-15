import logging

from fastapi import Request
from limits import parse
from limits.storage import MemoryStorage
from limits.strategies import MovingWindowRateLimiter
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.core.middleware import request_id
from titlecrm.core.security import record

log = logging.getLogger("titlecrm.refusals")

REFUSED_PERMISSION = "permission.refused"
REFUSED_STEP_UP = "step_up.required"
REFUSED_IMPERSONATING = "impersonation.blocked"
LOGGED = {
    "permissions.missing": REFUSED_PERMISSION,
    "auth.passkey_required": REFUSED_PERMISSION,
    "auth.step_up_required": REFUSED_STEP_UP,
    "auth.impersonation_blocked": REFUSED_IMPERSONATING,
}
PER_ACCOUNT = parse("20/10 minutes")
limiter = MovingWindowRateLimiter(MemoryStorage())


def route_of(request: Request) -> str:
    route = request.scope.get("route")
    return str(getattr(route, "path", request.url.path))


async def log_refusal(
    engine: AsyncEngine, request: Request, who: RequestContext, refusal: Problem
) -> None:
    kind = LOGGED.get(refusal.code)
    if kind is None or who.user_id is None or who.tenant_id is None:
        return
    if not limiter.hit(PER_ACCOUNT, f"{who.tenant_id}:{who.user_id}"):
        return
    detail = {
        "code": refusal.code,
        "capability": refusal.subject,
        "route": route_of(request),
        "method": request.method,
    }
    own = RequestContext(
        scope=Scope.TENANT,
        actor=who.actor,
        tenant_id=who.tenant_id,
        session_id=who.session_id,
        request_id=request_id(request) or who.request_id,
        impersonation=who.impersonation,
    )
    try:
        async with transaction(engine, own) as ctx:
            await record(ctx, kind, who.user_id, detail)
    except Exception:
        log.exception("could not log the refused request %s", own.request_id)


def support_detail(request: Request) -> dict[str, str]:
    return {"route": route_of(request), "method": request.method}


async def record_impersonated(ctx: RequestContext, request: Request) -> None:
    if ctx.user_id is None:
        return
    await record(ctx, "impersonation.action", ctx.user_id, support_detail(request))


async def log_impersonated(engine: AsyncEngine, request: Request, who: RequestContext) -> None:
    if who.user_id is None or who.tenant_id is None:
        return
    own = RequestContext(
        scope=Scope.TENANT,
        actor=who.actor,
        tenant_id=who.tenant_id,
        session_id=who.session_id,
        request_id=request_id(request) or who.request_id,
        impersonation=who.impersonation,
    )
    async with transaction(engine, own) as ctx:
        await record_impersonated(ctx, request)
