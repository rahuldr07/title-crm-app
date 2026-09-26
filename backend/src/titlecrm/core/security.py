import json
from typing import Any
from uuid import UUID

from sqlalchemy import text

from titlecrm.core.context import RequestContext

RECORD = text("SELECT record_security_event(:tenant, :account, :kind, CAST(:detail AS jsonb))")


async def record(
    ctx: RequestContext, kind: str, account: UUID | None, detail: dict[str, Any] | None = None
) -> None:
    await ctx.db.execute(
        RECORD,
        {
            "tenant": ctx.tenant_id,
            "account": account,
            "kind": kind,
            "detail": json.dumps(detail or {}),
        },
    )
