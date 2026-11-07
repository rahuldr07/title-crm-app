from collections.abc import Sequence
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.recruitment.models import Candidate, Event, Opening
from titlecrm.modules.recruitment.rules import Stage
from titlecrm.modules.recruitment.schemas import CandidateOut, OpeningOut


async def opening_or_404(ctx: RequestContext, opening_id: UUID, lock: bool = False) -> Opening:
    query = select(Opening).where(Opening.id == opening_id)
    if lock:
        query = query.with_for_update()
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("recruitment.opening_not_found", "There is no such opening.")
    return found


async def candidate_or_404(
    ctx: RequestContext, candidate_id: UUID, lock: bool = False
) -> Candidate:
    query = select(Candidate).where(Candidate.id == candidate_id)
    if lock:
        query = query.with_for_update()
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("recruitment.candidate_not_found", "There is no such candidate.")
    return found


async def filled_counts(ctx: RequestContext) -> dict[UUID, int]:
    rows = await ctx.db.execute(
        select(Candidate.opening_id, func.count())
        .where(Candidate.stage == Stage.JOINED)
        .group_by(Candidate.opening_id)
    )
    return dict(rows.tuples().all())


async def filled(ctx: RequestContext, opening_id: UUID) -> int:
    return (await filled_counts(ctx)).get(opening_id, 0)


def opening_out(row: Opening, filled_: int) -> OpeningOut:
    return OpeningOut(
        id=row.id,
        title=row.title,
        department_id=row.department_id,
        seats=row.seats,
        filled=filled_,
        employment_type=row.employment_type,
        reason=row.reason,
        status=row.status,
        opened_at=row.opened_at,
        closed_at=row.closed_at,
    )


async def stage_times(ctx: RequestContext, ids: Sequence[UUID]) -> dict[UUID, datetime]:
    if not ids:
        return {}
    rows = await ctx.db.execute(
        select(Event.candidate_id, func.max(Event.occurred_at))
        .where(Event.candidate_id.in_(ids))
        .group_by(Event.candidate_id)
    )
    return dict(rows.tuples().all())


async def candidate_outs(ctx: RequestContext, rows: Sequence[Candidate]) -> list[CandidateOut]:
    titles = dict((await ctx.db.execute(select(Opening.id, Opening.title))).tuples().all())
    since = await stage_times(ctx, [r.id for r in rows])
    return [
        CandidateOut(
            id=r.id,
            opening_id=r.opening_id,
            opening_title=titles.get(r.opening_id, ""),
            full_name=r.full_name,
            experience_years=r.experience_years,
            source=r.source,
            note=r.note,
            stage=r.stage,
            stage_since=since.get(r.id, r.applied_at),
            rejected_reason=r.rejected_reason,
            left_stage=r.left_stage,
            withdrawn_at=r.withdrawn_at,
            withdrawn_by_id=r.withdrawn_by_id,
            staff_member_id=r.staff_member_id,
            applied_at=r.applied_at,
            joined_at=r.joined_at,
        )
        for r in rows
    ]
