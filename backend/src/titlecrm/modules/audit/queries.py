from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.orm import paged
from titlecrm.modules.audit.models import AuditEntry
from titlecrm.modules.audit.schemas import AuditEntryOut, AuditFilter


async def list_entries(ctx: RequestContext, wanted: AuditFilter) -> list[AuditEntryOut]:
    ctx.require("audit.view")
    query = select(AuditEntry)
    if wanted.table is not None:
        query = query.where(AuditEntry.table_name == wanted.table)
    if wanted.row_id is not None:
        query = query.where(AuditEntry.row_id == wanted.row_id)
    if wanted.actor_id is not None:
        query = query.where(AuditEntry.actor_id == wanted.actor_id)
    cursor = None if wanted.before_at is None else (wanted.before_at, wanted.before_id)
    rows = await ctx.db.scalars(paged(query, AuditEntry.at, AuditEntry.id, cursor, wanted.limit))
    return [AuditEntryOut.model_validate(row) for row in rows]
