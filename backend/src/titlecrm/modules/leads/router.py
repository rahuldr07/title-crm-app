from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Response

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.leads import queries, service
from titlecrm.modules.leads.schemas import (
    ActivityCreate,
    ContactIn,
    ContactOut,
    ContactUpdate,
    DuplicateFilter,
    DuplicatesOut,
    FollowUpCount,
    ImportReport,
    ImportRequest,
    LeadCreate,
    LeadDetail,
    LeadExportFilter,
    LeadFilter,
    LeadLose,
    LeadOut,
    LeadSettingsOut,
    LeadSettingsUpdate,
    LeadUpdate,
    LeadWin,
    PipelineOut,
)

leads_router = APIRouter(prefix="/api/leads", tags=["leads"])


@leads_router.get("")
async def list_leads(wanted: Annotated[LeadFilter, fastapi.Query()], ctx: Query) -> list[LeadOut]:
    return await queries.leads(ctx, wanted)


@leads_router.post("/add", status_code=201)
async def create_lead(body: LeadCreate, ctx: Command) -> LeadDetail:
    return await service.create_lead(ctx, body)


@leads_router.get(
    "/export.csv",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
async def export_leads(
    wanted: Annotated[LeadExportFilter, fastapi.Query()], ctx: Query
) -> Response:
    body = await queries.export_csv(ctx, wanted)
    return Response(
        body,
        media_type="text/csv",
        headers={"content-disposition": 'attachment; filename="leads.csv"'},
    )


@leads_router.get("/duplicates")
async def find_duplicates(
    wanted: Annotated[DuplicateFilter, fastapi.Query()], ctx: Query
) -> DuplicatesOut:
    return await queries.duplicates(ctx, wanted)


@leads_router.get("/pipeline")
async def pipeline(ctx: Query) -> list[PipelineOut]:
    return await queries.pipeline(ctx)


@leads_router.get("/follow-ups/count")
async def follow_up_count(ctx: Query) -> FollowUpCount:
    return await queries.follow_up_count(ctx)


@leads_router.get("/settings")
async def get_settings(ctx: Query) -> LeadSettingsOut:
    return await queries.settings(ctx)


@leads_router.post("/settings/change")
async def change_settings(body: LeadSettingsUpdate, ctx: Command) -> LeadSettingsOut:
    return await service.change_settings(ctx, body)


@leads_router.post("/import")
async def import_leads(body: ImportRequest, ctx: Command) -> ImportReport:
    return await service.import_leads(ctx, body)


@leads_router.get("/{lead_id:uuid}")
async def get_lead(lead_id: UUID, ctx: Query) -> LeadDetail:
    return await queries.lead(ctx, lead_id)


@leads_router.post("/{lead_id:uuid}/change")
async def change_lead(lead_id: UUID, body: LeadUpdate, ctx: Command) -> LeadDetail:
    return await service.change_lead(ctx, lead_id, body)


@leads_router.post("/{lead_id:uuid}/activities/add", status_code=201)
async def add_activity(lead_id: UUID, body: ActivityCreate, ctx: Command) -> LeadDetail:
    return await service.add_activity(ctx, lead_id, body)


@leads_router.post("/{lead_id:uuid}/contacts/add", status_code=201)
async def add_contact(lead_id: UUID, body: ContactIn, ctx: Command) -> ContactOut:
    return await service.add_contact(ctx, lead_id, body)


@leads_router.post("/{lead_id:uuid}/contacts/{contact_id:uuid}/change")
async def change_contact(
    lead_id: UUID, contact_id: UUID, body: ContactUpdate, ctx: Command
) -> ContactOut:
    return await service.change_contact(ctx, lead_id, contact_id, body)


@leads_router.post("/{lead_id:uuid}/contacts/{contact_id:uuid}/remove", status_code=204)
async def remove_contact(lead_id: UUID, contact_id: UUID, ctx: Command) -> None:
    await service.remove_contact(ctx, lead_id, contact_id)


@leads_router.post("/{lead_id:uuid}/win")
async def win_lead(lead_id: UUID, body: LeadWin, ctx: Command) -> LeadDetail:
    return await service.win_lead(ctx, lead_id, body)


@leads_router.post("/{lead_id:uuid}/lose")
async def lose_lead(lead_id: UUID, body: LeadLose, ctx: Command) -> LeadDetail:
    return await service.lose_lead(ctx, lead_id, body)
