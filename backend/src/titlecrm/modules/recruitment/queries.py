from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.orm import paged
from titlecrm.modules.recruitment.loading import (
    candidate_or_404,
    candidate_outs,
    filled_counts,
    opening_out,
)
from titlecrm.modules.recruitment.models import Candidate, Event, Opening
from titlecrm.modules.recruitment.schemas import (
    CandidateDetailOut,
    CandidateFilter,
    CandidateOut,
    EventOut,
    OpeningFilter,
    OpeningOut,
)


async def openings(ctx: RequestContext, wanted: OpeningFilter) -> list[OpeningOut]:
    ctx.require("recruitment.view")
    query = select(Opening)
    if wanted.status is not None:
        query = query.where(Opening.status == wanted.status)
    query = paged(query, Opening.opened_at, Opening.id, wanted.cursor, wanted.limit)
    counts = await filled_counts(ctx)
    return [opening_out(r, counts.get(r.id, 0)) for r in await ctx.db.scalars(query)]


async def candidates(ctx: RequestContext, wanted: CandidateFilter) -> list[CandidateOut]:
    ctx.require("recruitment.view")
    query = select(Candidate)
    if wanted.opening_id is not None:
        query = query.where(Candidate.opening_id == wanted.opening_id)
    if wanted.stage is not None:
        query = query.where(Candidate.stage == wanted.stage)
    query = paged(query, Candidate.applied_at, Candidate.id, wanted.cursor, wanted.limit)
    return await candidate_outs(ctx, list(await ctx.db.scalars(query)))


async def candidate(ctx: RequestContext, candidate_id: UUID) -> CandidateDetailOut:
    ctx.require("recruitment.view")
    found = await candidate_or_404(ctx, candidate_id)
    [shown] = await candidate_outs(ctx, [found])
    rows = await ctx.db.scalars(
        select(Event).where(Event.candidate_id == found.id).order_by(Event.occurred_at, Event.id)
    )
    return CandidateDetailOut(
        candidate=shown,
        events=[
            EventOut(
                from_stage=e.from_stage,
                to_stage=e.to_stage,
                at=e.occurred_at,
                actor_id=e.actor_id,
                note=e.note,
            )
            for e in rows
        ],
    )
