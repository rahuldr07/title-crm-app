from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.appearance import queries, service
from titlecrm.modules.appearance.schemas import AppearanceChange, AppearanceOut

router = APIRouter(prefix="/api/appearance", tags=["appearance"])


@router.get("")
async def get_appearance(ctx: Query) -> AppearanceOut:
    return await queries.appearance(ctx)


@router.post("/change")
async def change_appearance(body: AppearanceChange, ctx: Command) -> AppearanceOut:
    return await service.change(ctx, body)
