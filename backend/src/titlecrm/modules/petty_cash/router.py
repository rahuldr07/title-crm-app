from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.schemas import Page
from titlecrm.modules.petty_cash import queries, service
from titlecrm.modules.petty_cash.schemas import (
    BoxCreate,
    BoxOut,
    BoxUpdate,
    CountCreate,
    CountOut,
    EntryCreate,
    LedgerFilter,
    LedgerRowOut,
)

router = APIRouter(prefix="/api/petty-cash", tags=["petty_cash"])


@router.get("/boxes")
async def list_boxes(ctx: Query) -> list[BoxOut]:
    return await queries.boxes(ctx)


@router.post("/boxes/add", status_code=201)
async def create_box(body: BoxCreate, ctx: Command) -> BoxOut:
    return await service.create_box(ctx, body)


@router.get("/boxes/{box_id:uuid}")
async def get_box(box_id: UUID, ctx: Query) -> BoxOut:
    return await queries.box(ctx, box_id)


@router.post("/boxes/{box_id:uuid}/change", status_code=204)
async def change_box(box_id: UUID, body: BoxUpdate, ctx: Command) -> None:
    await service.change_box(ctx, box_id, body)


@router.post("/boxes/{box_id:uuid}/retire", status_code=204)
async def retire_box(box_id: UUID, ctx: Command) -> None:
    await service.retire_box(ctx, box_id)


@router.get("/boxes/{box_id:uuid}/ledger")
async def get_ledger(
    box_id: UUID, wanted: Annotated[LedgerFilter, fastapi.Query()], ctx: Query
) -> list[LedgerRowOut]:
    return await queries.ledger(ctx, box_id, wanted)


@router.post("/boxes/{box_id:uuid}/entries/add", status_code=201)
async def record_entry(box_id: UUID, body: EntryCreate, ctx: Command) -> LedgerRowOut:
    return await service.record_entry(ctx, box_id, body)


@router.get("/boxes/{box_id:uuid}/counts")
async def list_counts(
    box_id: UUID, wanted: Annotated[Page, fastapi.Query()], ctx: Query
) -> list[CountOut]:
    return await queries.counts(ctx, box_id, wanted)


@router.post("/boxes/{box_id:uuid}/counts/add", status_code=201)
async def record_count(box_id: UUID, body: CountCreate, ctx: Command) -> CountOut:
    return await service.record_count(ctx, box_id, body)
