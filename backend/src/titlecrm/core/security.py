import json
from typing import Any
from uuid import UUID

from sqlalchemy import text

from titlecrm.core.context import RequestContext, Scope
from titlecrm.core.devices import device_label
from titlecrm.core.jobs import app, defer
from titlecrm.core.middleware import ORIGIN

RECORD = text(
    "SELECT record_security_event(:tenant, :account, :kind, CAST(:detail AS jsonb),"
    " CAST(:ip AS inet), :device, :session, :request)"
)


WATCHED = frozenset(
    {
        "sign_in.failed",
        "permission.refused",
        "sessions.revoked_all",
        "sessions.revoked_others",
        "sessions.revoked_by_admin",
        "impersonation.started",
        "password.disabled",
    }
)
WATCH_JOB = "notifications.watch_security"


async def watch(ctx: RequestContext) -> None:
    if ctx.scope is Scope.TENANT and WATCH_JOB in app.tasks:
        await defer(
            ctx, "notifications.watch_security", queueing_lock=f"{WATCH_JOB}:{ctx.tenant_id}"
        )


async def record(
    ctx: RequestContext,
    kind: str,
    account: UUID | None,
    detail: dict[str, Any] | None = None,
    session: UUID | None = None,
) -> None:
    origin = ORIGIN.get()
    if ctx.impersonation is not None:
        detail = {**(detail or {}), "impersonator": str(ctx.impersonation.by)}
    await ctx.db.execute(
        RECORD,
        {
            "tenant": ctx.tenant_id,
            "account": account,
            "kind": kind,
            "detail": json.dumps(detail or {}),
            "ip": origin.ip_address if origin else None,
            "device": device_label(origin.user_agent) if origin else None,
            "session": session or ctx.session_id,
            "request": origin.request_id if origin else ctx.request_id,
        },
    )
    if kind in WATCHED:
        await watch(ctx)
