from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Response

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.schemas import Page
from titlecrm.modules.reports import queries, service, setup
from titlecrm.modules.reports.rules import ReportKind
from titlecrm.modules.reports.schemas import (
    AlertOut,
    BadgesOut,
    DashboardOut,
    ExportCreate,
    ExportOut,
    ReportFilter,
    ReportOut,
    SetupStepOut,
)

router = APIRouter(prefix="/api", tags=["reports"])


@router.get("/dashboard")
async def get_dashboard(ctx: Query) -> DashboardOut:
    return await queries.dashboard(ctx)


@router.get("/setup")
async def get_setup(ctx: Query) -> list[SetupStepOut]:
    return await setup.setup_steps(ctx)


@router.get("/alerts")
async def get_alerts(ctx: Query) -> list[AlertOut]:
    return await queries.alerts(ctx)


@router.get("/badges")
async def get_badges(ctx: Query) -> BadgesOut:
    return await queries.badges(ctx)


@router.get("/reports/exports")
async def list_exports(wanted: Annotated[Page, fastapi.Query()], ctx: Query) -> list[ExportOut]:
    return await queries.exports(ctx, wanted)


@router.post("/reports/exports/add", status_code=202)
async def add_export(body: ExportCreate, ctx: Command) -> ExportOut:
    return await service.create_export(ctx, body)


@router.get("/reports/exports/{export_id:uuid}")
async def get_export(export_id: UUID, ctx: Query) -> ExportOut:
    return await queries.export(ctx, export_id)


@router.post("/reports/exports/{export_id:uuid}/download")
async def download_export(export_id: UUID, ctx: Command) -> Response:
    name, media, content = await queries.export_file(ctx, export_id)
    return Response(
        content,
        media_type=media,
        headers={
            "content-disposition": f'attachment; filename="{name}"',
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
        },
    )


@router.get("/reports/{kind}")
async def get_report(
    kind: ReportKind, wanted: Annotated[ReportFilter, fastapi.Query()], ctx: Query
) -> ReportOut:
    return await queries.report(ctx, kind, wanted)
