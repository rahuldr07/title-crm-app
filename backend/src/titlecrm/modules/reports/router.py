from fastapi import APIRouter

from titlecrm.core.dependencies import Query
from titlecrm.modules.reports import queries
from titlecrm.modules.reports.schemas import AlertOut, BadgesOut, DashboardOut

router = APIRouter(prefix="/api", tags=["reports"])


@router.get("/dashboard")
async def get_dashboard(ctx: Query) -> DashboardOut:
    return await queries.dashboard(ctx)


@router.get("/alerts")
async def get_alerts(ctx: Query) -> list[AlertOut]:
    return await queries.alerts(ctx)


@router.get("/badges")
async def get_badges(ctx: Query) -> BadgesOut:
    return await queries.badges(ctx)
