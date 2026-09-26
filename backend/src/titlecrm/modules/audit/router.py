from typing import Annotated

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Query
from titlecrm.modules.audit import queries
from titlecrm.modules.audit.schemas import AuditEntryOut, AuditFilter

router = APIRouter(prefix="/api/audit", tags=["audit"])


@router.get("/entries")
async def entries(
    wanted: Annotated[AuditFilter, fastapi.Query()], ctx: Query
) -> list[AuditEntryOut]:
    return await queries.list_entries(ctx, wanted)
