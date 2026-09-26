from sqlalchemy import literal, select, tuple_

from titlecrm.core.context import RequestContext
from titlecrm.modules.audit.models import AuditEntry
from titlecrm.modules.audit.schemas import AuditEntryOut, AuditFilter


async def list_entries(ctx: RequestContext, wanted: AuditFilter) -> list[AuditEntryOut]:
    ctx.require("audit.view")
    query = select(AuditEntry).order_by(AuditEntry.at.desc(), AuditEntry.id.desc())
    if wanted.table is not None:
        query = query.where(AuditEntry.table_name == wanted.table)
    if wanted.row_id is not None:
        query = query.where(AuditEntry.row_id == wanted.row_id)
    if wanted.actor_id is not None:
        query = query.where(AuditEntry.actor_id == wanted.actor_id)
    if wanted.before_at is not None and wanted.before_id is not None:
        query = query.where(
            tuple_(AuditEntry.at, AuditEntry.id)
            < tuple_(literal(wanted.before_at), literal(wanted.before_id))
        )
    rows = await ctx.db.scalars(query.limit(wanted.limit))
    return [AuditEntryOut.model_validate(row) for row in rows]
