from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.privacy import queries, service
from titlecrm.modules.privacy.schemas import (
    ExportOut,
    ProcessCreate,
    ProcessOut,
    RequestCreate,
    RequestFilter,
    RequestOut,
    RetentionOut,
    RetentionUpdate,
    RunOut,
)

router = APIRouter(prefix="/api/privacy", tags=["privacy"])


@router.get("/retention")
async def retention(ctx: Query) -> list[RetentionOut]:
    return await queries.retention(ctx)


@router.post("/retention/change")
async def change_retention(body: RetentionUpdate, ctx: Command) -> list[RetentionOut]:
    return await service.change_retention(ctx, body)


@router.get("/retention/runs")
async def retention_runs(ctx: Query) -> list[RunOut]:
    return await queries.retention_runs(ctx)


@router.post("/retention/run", status_code=204)
async def run_retention(ctx: Command) -> None:
    await service.run_retention_now(ctx)


@router.get("/requests")
async def requests(
    wanted: Annotated[RequestFilter, fastapi.Query()], ctx: Query
) -> list[RequestOut]:
    return await queries.requests(ctx, wanted)


@router.post("/requests/add", status_code=201)
async def file_request(body: RequestCreate, ctx: Command) -> RequestOut:
    return await service.file_request(ctx, body)


@router.get("/requests/{request_id:uuid}")
async def get_request(request_id: UUID, ctx: Query) -> RequestOut:
    return await queries.request(ctx, request_id)


@router.post("/requests/{request_id:uuid}/download")
async def download_request(request_id: UUID, ctx: Command) -> ExportOut:
    return await queries.request_export(ctx, request_id)


@router.post("/requests/{request_id:uuid}/cancel")
async def cancel_request(request_id: UUID, ctx: Command) -> RequestOut:
    return await service.cancel_request(ctx, request_id)


@router.post("/requests/{request_id:uuid}/process")
async def process_request(request_id: UUID, body: ProcessCreate, ctx: Command) -> ProcessOut:
    return await service.process_request(ctx, request_id, body)
