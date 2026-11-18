from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.company import queries, service, workflow
from titlecrm.modules.company.schemas import (
    CompanyOut,
    CompanyUpdate,
    HolidayCreate,
    HolidayFilter,
    HolidayOut,
    StatusOut,
    StatusUpdate,
    WorkflowChange,
    WorkflowOut,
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


@router.post("/holidays/{holiday_id:uuid}/remove", status_code=204)
async def remove_holiday(holiday_id: UUID, ctx: Command) -> None:
    await service.remove_holiday(ctx, holiday_id)


statuses_router = APIRouter(prefix="/api/statuses", tags=["company"])


@statuses_router.get("")
async def statuses(ctx: Query) -> list[StatusOut]:
    return await queries.statuses(ctx)


@statuses_router.post("/{status_id:uuid}/change")
async def change_status(status_id: UUID, body: StatusUpdate, ctx: Command) -> StatusOut:
    return await service.change_status(ctx, status_id, body)


workflow_router = APIRouter(prefix="/api/workflow", tags=["company"])


@workflow_router.get("")
async def current_workflow(ctx: Query) -> WorkflowOut:
    return await workflow.workflow(ctx)


@workflow_router.post("/change")
async def change_workflow(body: WorkflowChange, ctx: Command) -> WorkflowOut:
    return await service.change_workflow(ctx, body)
