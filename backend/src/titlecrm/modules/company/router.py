from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.company import queries, service
from titlecrm.modules.company.schemas import (
    CompanyOut,
    CompanyUpdate,
    HolidayCreate,
    HolidayFilter,
    HolidayOut,
)

router = APIRouter(prefix="/api/company", tags=["company"])


@router.get("")
async def company(ctx: Query) -> CompanyOut:
    return await queries.company(ctx)


@router.post("/change")
async def change_company(body: CompanyUpdate, ctx: Command) -> CompanyOut:
    return await service.change_company(ctx, body)


@router.get("/holidays")
async def holidays(
    wanted: Annotated[HolidayFilter, fastapi.Query()], ctx: Query
) -> list[HolidayOut]:
    return await queries.holidays(ctx, wanted)


@router.post("/holidays/add", status_code=201)
async def add_holiday(body: HolidayCreate, ctx: Command) -> HolidayOut:
    return await service.add_holiday(ctx, body)


@router.post("/holidays/{holiday_id}/remove", status_code=204)
async def remove_holiday(holiday_id: UUID, ctx: Command) -> None:
    await service.remove_holiday(ctx, holiday_id)
