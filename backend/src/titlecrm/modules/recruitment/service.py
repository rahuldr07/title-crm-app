from uuid import UUID

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound, refused
from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.recruitment import rules
from titlecrm.modules.recruitment.loading import (
    candidate_or_404,
    candidate_outs,
    filled,
    opening_or_404,
    opening_out,
)
from titlecrm.modules.recruitment.models import Candidate, Event, Opening
from titlecrm.modules.recruitment.schemas import (
    CandidateCreate,
    CandidateOut,
    JoinCreate,
    JoinedOut,
    OpeningCreate,
    OpeningOut,
    RejectCreate,
    WithdrawCreate,
)
from titlecrm.modules.staff import StaffCreate, department_names, hire_staff


async def _event(
    ctx: RequestContext,
    candidate: UUID,
    before: str | None,
    after: str,
    note: str | None = None,
) -> None:
    ctx.db.add(
        Event(
            tenant_id=ctx.tenant_id,
            candidate_id=candidate,
            from_stage=before,
            to_stage=after,
            actor_id=ctx.user_id,
            note=note,
            occurred_at=ctx.now,
        )
    )
    await ctx.db.flush()


async def create_opening(ctx: RequestContext, body: OpeningCreate) -> OpeningOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.create_opening")
    if body.department_id is not None and not await department_names(ctx, [body.department_id]):
        raise NotFound("recruitment.department_not_found", "There is no such department.")
    made = Opening(
        tenant_id=ctx.tenant_id,
        title=body.title,
        department_id=body.department_id,
        seats=body.seats,
        employment_type=body.employment_type,
        reason=body.reason,
        requested_by_id=ctx.user_id,
        status=rules.OpeningStatus.OPEN,
        opened_at=ctx.now,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return opening_out(made, 0)


async def close_opening(ctx: RequestContext, opening_id: UUID) -> None:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.close_opening")
    found = await opening_or_404(ctx, opening_id, lock=True)
    if found.status is rules.OpeningStatus.OPEN:
        found.status = rules.OpeningStatus.CLOSED
        found.closed_at = ctx.now
        await ctx.db.flush()


async def create_candidate(ctx: RequestContext, body: CandidateCreate) -> CandidateOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.create_candidate")
    opening = await opening_or_404(ctx, body.opening_id)
    if opening.status is rules.OpeningStatus.CLOSED:
        raise refused(
            Refusal(
                RefusalKind.CONFLICT,
                "recruitment.opening_closed",
                "This opening is closed.",
            )
        )
    made = Candidate(
        tenant_id=ctx.tenant_id,
        opening_id=opening.id,
        full_name=body.full_name,
        experience_years=body.experience_years,
        source=body.source,
        note=body.note,
        stage=rules.Stage.APPLIED,
        applied_at=ctx.now,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await _event(ctx, made.id, None, rules.Stage.APPLIED.value)
    [shown] = await candidate_outs(ctx, [made])
    return shown


async def advance_candidate(ctx: RequestContext, candidate_id: UUID) -> CandidateOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.advance_candidate")
    found = await candidate_or_404(ctx, candidate_id, lock=True)
    opening = await opening_or_404(ctx, found.opening_id)
    before = found.stage
    after = rules.advance(before, opening.status, found.withdrawn_at is not None)
    if isinstance(after, Refusal):
        raise refused(after)
    found.stage = after
    await ctx.db.flush()
    await _event(ctx, found.id, before.value, after.value)
    [shown] = await candidate_outs(ctx, [found])
    return shown


async def move_back_candidate(ctx: RequestContext, candidate_id: UUID) -> CandidateOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.move_back_candidate")
    found = await candidate_or_404(ctx, candidate_id, lock=True)
    before = found.stage
    after = rules.move_back(before, found.withdrawn_at is not None)
    if isinstance(after, Refusal):
        raise refused(after)
    found.stage = after
    await ctx.db.flush()
    await _event(ctx, found.id, before.value, after.value)
    [shown] = await candidate_outs(ctx, [found])
    return shown


async def _close_out(
    ctx: RequestContext, candidate_id: UUID, withdrawing: bool, reason: str
) -> CandidateOut:
    found = await candidate_or_404(ctx, candidate_id, lock=True)
    check = rules.check_withdraw if withdrawing else rules.check_reject
    problem = check(found.stage, found.withdrawn_at is not None)
    if problem is not None:
        raise refused(problem)
    before = found.stage
    found.stage = rules.Stage.REJECTED
    found.left_stage = before
    found.rejected_reason = reason
    if withdrawing:
        found.withdrawn_at = ctx.now
        found.withdrawn_by_id = ctx.user_id
    await ctx.db.flush()
    after = rules.standing(rules.Stage.REJECTED, withdrawing)
    await _event(ctx, found.id, before.value, after, reason)
    [shown] = await candidate_outs(ctx, [found])
    return shown


async def reject_candidate(
    ctx: RequestContext, candidate_id: UUID, body: RejectCreate
) -> CandidateOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.reject_candidate")
    return await _close_out(ctx, candidate_id, False, body.reason)


async def withdraw_candidate(
    ctx: RequestContext, candidate_id: UUID, body: WithdrawCreate
) -> CandidateOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.withdraw_candidate")
    return await _close_out(ctx, candidate_id, True, body.reason)


async def reopen_candidate(ctx: RequestContext, candidate_id: UUID) -> CandidateOut:
    ctx.require("recruitment.manage")
    await ctx.set_command("recruitment.reopen_candidate")
    found = await candidate_or_404(ctx, candidate_id, lock=True)
    problem = rules.check_reopen(found.stage)
    if problem is not None:
        raise refused(problem)
    before = rules.standing(found.stage, found.withdrawn_at is not None)
    after = rules.reopen_at(found.left_stage)
    found.stage = after
    found.left_stage = None
    found.rejected_reason = None
    found.withdrawn_at = None
    found.withdrawn_by_id = None
    await ctx.db.flush()
    await _event(ctx, found.id, before, after.value)
    [shown] = await candidate_outs(ctx, [found])
    return shown


async def join_candidate(ctx: RequestContext, candidate_id: UUID, body: JoinCreate) -> JoinedOut:
    ctx.require("recruitment.manage")
    ctx.require("people.manage")
    await ctx.set_command("recruitment.join_candidate")
    found = await candidate_or_404(ctx, candidate_id, lock=True)
    opening = await opening_or_404(ctx, found.opening_id, lock=True)
    problem = rules.check_join(
        found.stage,
        found.withdrawn_at is not None,
        opening.status,
        await filled(ctx, opening.id),
        opening.seats,
    )
    if problem is not None:
        raise refused(problem)
    departments: list[UUID] = []
    if body.department_ids is not None:
        departments = body.department_ids
    elif opening.department_id is not None:
        departments = [opening.department_id]
    person = await hire_staff(
        ctx,
        StaffCreate.model_validate(
            {
                "full_name": found.full_name,
                "work_email": body.work_email,
                "employee_code": body.employee_code,
                "phone_e164": body.phone_e164,
                "born_on": body.born_on.isoformat() if body.born_on else None,
                "joined_on": body.joined_on.isoformat(),
                "department_ids": departments,
            }
        ),
        candidate=found.id,
    )
    found.stage = rules.Stage.JOINED
    found.staff_member_id = person.id
    found.joined_at = ctx.now
    await ctx.db.flush()
    await _event(ctx, found.id, rules.Stage.VERIFICATION.value, rules.Stage.JOINED.value)
    [shown] = await candidate_outs(ctx, [found])
    return JoinedOut(candidate=shown, staff=person)
