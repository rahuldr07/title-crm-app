from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select, text

from titlecrm.core.context import RequestContext
from titlecrm.core.export import plain_all, trim
from titlecrm.modules.audit.models import AuditEntry

PURGE = text("SELECT purge_logs(:kind, :before, :limit)")
ACTIVITY_LIMIT = 1000


async def purge_before(ctx: RequestContext, before: datetime, limit: int) -> int:
    return (
        await ctx.db.execute(PURGE, {"kind": "audit_log", "before": before, "limit": limit})
    ).scalar_one()


async def export_activity(ctx: RequestContext, account: UUID) -> dict[str, Any]:
    rows = await ctx.db.scalars(
        select(AuditEntry)
        .where(AuditEntry.actor_id == account)
        .order_by(AuditEntry.at.desc(), AuditEntry.id.desc())
        .limit(ACTIVITY_LIMIT + 1)
    )
    kept, cut = trim(rows, ACTIVITY_LIMIT)
    return {
        "entries": plain_all(kept, ("at", "table_name", "operation", "command", "reason")),
        "truncated": ["entries"] if cut else [],
    }
