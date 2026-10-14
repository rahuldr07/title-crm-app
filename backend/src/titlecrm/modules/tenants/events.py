from typing import Any
from uuid import UUID

from titlecrm.core.context import RequestContext
from titlecrm.modules.tenants.models import PlatformEvent


async def note(
    ctx: RequestContext, kind: str, tenant: UUID | None = None, detail: dict[str, Any] | None = None
) -> None:
    ctx.db.add(
        PlatformEvent(
            actor_id=ctx.user_id,
            kind=kind,
            subject_tenant=tenant,
            detail=detail or {},
            request_id=ctx.request_id,
        )
    )
    await ctx.db.flush()
