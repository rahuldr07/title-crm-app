from typing import Annotated

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Query
from titlecrm.modules.search import queries
from titlecrm.modules.search.schemas import SearchFilter, SearchOut

router = APIRouter(prefix="/api/search", tags=["search"])


@router.get("")
async def search(wanted: Annotated[SearchFilter, fastapi.Query()], ctx: Query) -> SearchOut:
    return await queries.search(ctx, wanted)
