from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.loans import queries, service
from titlecrm.modules.loans.rules import Kind, Move
from titlecrm.modules.loans.schemas import (
    LimitOut,
    LoanDetailOut,
    LoanFilter,
    LoanOut,
    MoveCreate,
    PreviewCreate,
    PreviewOut,
    RequestCreate,
    SettingsOut,
    SettingsUpdate,
)

router = APIRouter(prefix="/api/loans", tags=["loans"])


@router.get("")
async def list_loans(wanted: Annotated[LoanFilter, fastapi.Query()], ctx: Query) -> list[LoanOut]:
    return await queries.loans(ctx, wanted)


@router.get("/limit")
async def get_limit(kind: Kind, ctx: Query, staff_member_id: UUID | None = None) -> LimitOut:
    return await queries.limit(ctx, kind, staff_member_id)


@router.post("/preview")
async def preview_request(body: PreviewCreate, ctx: Query) -> PreviewOut:
    return await queries.preview(ctx, body)


@router.post("/add", status_code=201)
async def create_request(body: RequestCreate, ctx: Command) -> LoanOut:
    return await service.create_request(ctx, body)


@router.get("/settings")
async def get_settings(ctx: Query) -> SettingsOut:
    return await queries.settings(ctx)


@router.post("/settings/change")
async def change_settings(body: SettingsUpdate, ctx: Command) -> SettingsOut:
    return await service.change_settings(ctx, body)


@router.get("/{loan_id:uuid}")
async def get_loan(loan_id: UUID, ctx: Query) -> LoanDetailOut:
    return await queries.detail(ctx, loan_id)


@router.post("/{loan_id:uuid}/move", status_code=204)
async def move_loan(loan_id: UUID, body: MoveCreate, ctx: Command) -> None:
    if body.move is Move.CANCEL:
        await service.withdraw_loan(ctx, loan_id, body)
    else:
        await service.move_loan(ctx, loan_id, body)
