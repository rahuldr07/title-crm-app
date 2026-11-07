from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.recruitment import queries, service
from titlecrm.modules.recruitment.schemas import (
    CandidateCreate,
    CandidateDetailOut,
    CandidateFilter,
    CandidateOut,
    JoinCreate,
    JoinedOut,
    OpeningCreate,
    OpeningFilter,
    OpeningOut,
    RejectCreate,
    WithdrawCreate,
)

router = APIRouter(prefix="/api/recruitment", tags=["recruitment"])


@router.get("/openings")
async def list_openings(
    wanted: Annotated[OpeningFilter, fastapi.Query()], ctx: Query
) -> list[OpeningOut]:
    return await queries.openings(ctx, wanted)


@router.post("/openings/add", status_code=201)
async def create_opening(body: OpeningCreate, ctx: Command) -> OpeningOut:
    return await service.create_opening(ctx, body)


@router.post("/openings/{opening_id:uuid}/close", status_code=204)
async def close_opening(opening_id: UUID, ctx: Command) -> None:
    await service.close_opening(ctx, opening_id)


@router.get("/candidates")
async def list_candidates(
    wanted: Annotated[CandidateFilter, fastapi.Query()], ctx: Query
) -> list[CandidateOut]:
    return await queries.candidates(ctx, wanted)


@router.post("/candidates/add", status_code=201)
async def create_candidate(body: CandidateCreate, ctx: Command) -> CandidateOut:
    return await service.create_candidate(ctx, body)


@router.get("/candidates/{candidate_id:uuid}")
async def get_candidate(candidate_id: UUID, ctx: Query) -> CandidateDetailOut:
    return await queries.candidate(ctx, candidate_id)


@router.post("/candidates/{candidate_id:uuid}/advance")
async def advance_candidate(candidate_id: UUID, ctx: Command) -> CandidateOut:
    return await service.advance_candidate(ctx, candidate_id)


@router.post("/candidates/{candidate_id:uuid}/reject")
async def reject_candidate(candidate_id: UUID, body: RejectCreate, ctx: Command) -> CandidateOut:
    return await service.reject_candidate(ctx, candidate_id, body)


@router.post("/candidates/{candidate_id:uuid}/back")
async def move_back_candidate(candidate_id: UUID, ctx: Command) -> CandidateOut:
    return await service.move_back_candidate(ctx, candidate_id)


@router.post("/candidates/{candidate_id:uuid}/withdraw")
async def withdraw_candidate(
    candidate_id: UUID, body: WithdrawCreate, ctx: Command
) -> CandidateOut:
    return await service.withdraw_candidate(ctx, candidate_id, body)


@router.post("/candidates/{candidate_id:uuid}/reopen")
async def reopen_candidate(candidate_id: UUID, ctx: Command) -> CandidateOut:
    return await service.reopen_candidate(ctx, candidate_id)


@router.post("/candidates/{candidate_id:uuid}/join", status_code=201)
async def join_candidate(candidate_id: UUID, body: JoinCreate, ctx: Command) -> JoinedOut:
    return await service.join_candidate(ctx, candidate_id, body)
