import logging
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound, refused
from titlecrm.core.jobs import app, defer
from titlecrm.modules.attendance import (
    extra_work,
    lock_person,
    overtime_claimed,
    parties,
    zone_and_today,
)
from titlecrm.modules.leave import rules
from titlecrm.modules.leave.loading import (
    Ask,
    Look,
    Viewer,
    check_request,
    comp_off_out,
    decider_of,
    follow_monthly_days,
    live_type,
    my_member,
    person,
    policy_out,
    policy_row,
    policy_spec,
    record_rate,
    request_out,
    resequence_unpaid,
    scene,
    spec_of,
    type_out,
    used_types,
)
from titlecrm.modules.leave.models import (
    Adjustment,
    CompOff,
    CoverRule,
    LeaveRequest,
    LeaveType,
    Policy,
    RateChange,
)
from titlecrm.modules.leave.schemas import (
    AdjustmentCreate,
    AdjustmentOut,
    AllowanceSet,
    CompClaim,
    CompOffOut,
    CoverRuleSet,
    DecisionCreate,
    PolicyOut,
    PolicyUpdate,
    RequestCreate,
    RequestOut,
    TypeCreate,
    TypeOut,
    TypeUpdate,
)
from titlecrm.modules.staff import Colleague, lock_departments

log = logging.getLogger("titlecrm.leave")
JOB = "orders.replace_unavailable_staff"
ALREADY = "That request has already been decided."
STALE = "Someone else changed the policy. Reload it and try again."
DEFAULT_TYPES: tuple[dict[str, Any], ...] = (
    {
        "code": "paid",
        "name": "Paid leave",
        "description": "Earned monthly. Up to 9 days carry into next year; the rest lapses.",
        "days_per_year": Decimal(12),
        "accrual": rules.Accrual.MONTHLY,
        "carry_forward_cap": Decimal(9),
        "encashable": True,
    },
    {
        "code": "casual",
        "name": "Casual leave",
        "description": "For the short unplanned things. Does not carry forward.",
        "days_per_year": Decimal(8),
        "accrual": rules.Accrual.MONTHLY,
    },
    {
        "code": "sick",
        "name": "Sick leave",
        "description": "A medical note is asked for beyond two consecutive days.",
        "days_per_year": Decimal(8),
        "accrual": rules.Accrual.MONTHLY,
        "requires_document": True,
        "document_after_days": 2,
    },
    {
        "code": "comp_off",
        "name": "Compensatory off",
        "description": "Earned by working a rest day. Expires 60 days after it is earned.",
        "is_comp_off": True,
        "expires_after_days": 60,
    },
    {
        "code": "unpaid",
        "name": "Unpaid leave",
        "description": "Shows on the payslip as a deduction.",
        "paid": False,
    },
)


async def _flush(ctx: RequestContext, code: str, detail: str) -> None:
    try:
        await ctx.db.flush()
    except IntegrityError as error:
        raise Conflict(code, detail) from error


async def _queue_replacement(ctx: RequestContext, member: UUID, first: date, last: date) -> None:
    if JOB not in app.tasks:
        log.warning("%s is not registered, so leave for %s was not re-placed", JOB, member)
        return
    await defer(ctx, JOB, staff_id=member, from_date=first, to_date=last)


async def create_type(ctx: RequestContext, body: TypeCreate) -> TypeOut:
    ctx.require("leave.manage")
    await ctx.set_command("leave.create_type")
    made = LeaveType(tenant_id=ctx.tenant_id, **body.model_dump())
    if spec_of(made).follows_monthly_days:
        made.days_per_year = (await policy_spec(ctx)).days_per_month * 12
    ctx.db.add(made)
    await _flush(
        ctx,
        "leave.type_exists",
        "There is already a kind of leave with that code, or a compensatory one.",
    )
    return type_out(made, False)


async def install_default_types(ctx: RequestContext) -> list[TypeOut]:
    ctx.require("leave.manage")
    await ctx.set_command("leave.install_default_types")
    have = set(await ctx.db.scalars(select(LeaveType.code)))
    comp = await ctx.db.scalar(
        select(LeaveType.id).where(LeaveType.is_comp_off, LeaveType.retired_at.is_(None))
    )
    added: list[LeaveType] = []
    for spec in DEFAULT_TYPES:
        if spec["code"] in have or (spec.get("is_comp_off") and comp is not None):
            continue
        made = LeaveType(tenant_id=ctx.tenant_id, **spec)
        if spec["code"] == rules.PAID:
            made.days_per_year = (await policy_spec(ctx)).days_per_month * 12
        ctx.db.add(made)
        added.append(made)
    await ctx.db.flush()
    return [type_out(row, False) for row in added]


async def change_type(ctx: RequestContext, type_id: UUID, body: TypeUpdate) -> TypeOut:
    ctx.require("leave.manage")
    await ctx.set_command("leave.change_type")
    found = await live_type(ctx, type_id)
    changes = body.model_dump(exclude_unset=True)
    if "days_per_year" in changes and spec_of(found).follows_monthly_days:
        raise Invalid(
            "leave.type_quota_follows_policy",
            "This kind of leave is earned by the monthly figure. Change Leave days per month.",
        )
    for key, value in changes.items():
        if value is None and key not in {"description", "expires_after_days"}:
            raise Invalid("leave.type_field", f"{key} cannot be cleared.")
        setattr(found, key, value)
    if found.is_comp_off and (found.accrual is not rules.Accrual.NONE or found.days_per_year != 0):
        raise Invalid("leave.comp_off_quota", "Compensatory leave is earned by work, not granted.")
    if (found.accrual is rules.Accrual.NONE) != (found.days_per_year == 0):
        raise Invalid(
            "leave.type_quota", "A yearly quota and an accrual go together: set both or neither."
        )
    if spec_of(found).follows_monthly_days:
        found.days_per_year = (await policy_spec(ctx)).days_per_month * 12
    await ctx.db.flush()
    return type_out(found, found.id in await used_types(ctx))


async def retire_type(ctx: RequestContext, type_id: UUID) -> None:
    ctx.require("leave.manage")
    await ctx.set_command("leave.retire_type")
    (await live_type(ctx, type_id)).retired_at = ctx.now
    await ctx.db.flush()


async def change_policy(ctx: RequestContext, body: PolicyUpdate) -> PolicyOut:
    ctx.require("leave.manage")
    await ctx.set_command("leave.change_policy")
    values = body.model_dump(exclude={"version"}, exclude_none=True)
    before = (await policy_spec(ctx)).days_per_month
    wanted = body.days_per_month
    if body.version == 0:
        made = Policy(tenant_id=ctx.tenant_id, version=1, **values)
        ctx.db.add(made)
        await _flush(ctx, "leave.policy_stale", STALE)
    else:
        result = await ctx.db.execute(
            update(Policy)
            .where(Policy.version == body.version)
            .values(version=body.version + 1, **values)
        )
        if getattr(result, "rowcount", 0) != 1:
            raise Conflict("leave.policy_stale", STALE)
        ctx.db.expire_all()
    if wanted is not None and wanted != before:
        await _record_company_rate(ctx, before, wanted)
    if wanted is not None:
        await follow_monthly_days(ctx, wanted)
    return policy_out(await policy_row(ctx))


async def _record_company_rate(ctx: RequestContext, before: Decimal, after: Decimal) -> None:
    started = await ctx.db.scalar(
        select(RateChange.id).where(RateChange.staff_member_id.is_(None)).limit(1)
    )
    if started is None:
        ctx.db.add(
            RateChange(
                tenant_id=ctx.tenant_id,
                staff_member_id=None,
                effective_from=date.min,
                days_per_month=before,
            )
        )
        await ctx.db.flush()
    await record_rate(ctx, None, after)


async def set_cover_rule(ctx: RequestContext, body: CoverRuleSet) -> None:
    ctx.require("leave.manage")
    await ctx.set_command("leave.set_cover_rule")
    if not await lock_departments(ctx, [body.department_id]):
        raise NotFound("leave.department_not_found", "There is no such department.")
    if body.minimum_cover is None and body.cover_mode is None:
        existing = await ctx.db.scalar(
            select(CoverRule).where(CoverRule.department_id == body.department_id)
        )
        if existing is not None:
            await ctx.db.delete(existing)
        return
    values = {"minimum_cover": body.minimum_cover, "cover_mode": body.cover_mode}
    await ctx.db.execute(
        insert(CoverRule)
        .values(id=uuid7(), tenant_id=ctx.tenant_id, department_id=body.department_id, **values)
        .on_conflict_do_update(index_elements=["tenant_id", "department_id"], set_=values)
    )


async def set_allowance(ctx: RequestContext, body: AllowanceSet) -> None:
    ctx.require("leave.manage")
    await ctx.set_command("leave.set_allowance")
    who = await person(ctx, body.staff_member_id)
    await lock_person(ctx, who.id)
    await record_rate(ctx, who.id, body.days_per_month)


async def add_adjustment(ctx: RequestContext, body: AdjustmentCreate) -> AdjustmentOut:
    ctx.require("leave.manage")
    await ctx.set_command("leave.add_adjustment")
    who = await person(ctx, body.staff_member_id)
    kind = await live_type(ctx, body.leave_type_id)
    if kind.is_comp_off or kind.accrual is rules.Accrual.NONE:
        raise Invalid(
            "leave.adjust_untracked", "Only a kind of leave with a yearly quota can be adjusted."
        )
    made = Adjustment(
        tenant_id=ctx.tenant_id,
        staff_member_id=who.id,
        leave_type_id=kind.id,
        effective_on=body.effective_on,
        days=body.days,
        reason=body.reason,
        created_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return AdjustmentOut.model_validate(made, from_attributes=True)


async def _lock_for(ctx: RequestContext, who: Colleague) -> None:
    if who.department_ids:
        await lock_departments(ctx, sorted(who.department_ids, key=str))
    await lock_person(ctx, who.id)


async def create_request(ctx: RequestContext, body: RequestCreate) -> RequestOut:
    ctx.require("leave.request")
    await ctx.set_command("leave.create_request")
    mine = await person(ctx, await my_member(ctx))
    kind = await live_type(ctx, body.leave_type_id)
    await _lock_for(ctx, mine)
    _, plan, clash = await check_request(ctx, mine, kind, body)
    problem = plan.problems[0] if plan.problems else clash
    if problem is not None:
        raise refused(problem)
    made = LeaveRequest(
        tenant_id=ctx.tenant_id,
        staff_member_id=mine.id,
        leave_type_id=kind.id,
        starts_on=body.starts_on,
        ends_on=body.ends_on,
        half_day=body.half_day,
        days=plan.days,
        reason=body.reason,
        cover_reason=body.cover_reason,
        document_ref=body.document_ref,
        short_notice=plan.short_notice,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    _, today = await zone_and_today(ctx)
    return request_out(made, mine, kind.name, Viewer(None, mine.id, today))


async def _decidable(
    ctx: RequestContext, request_id: UUID
) -> tuple[LeaveRequest, Colleague, rules.Decider]:
    found = await ctx.db.scalar(
        select(LeaveRequest).where(LeaveRequest.id == request_id).with_for_update()
    )
    if found is None:
        raise NotFound("leave.request_not_found", "There is no such leave request.")
    subject = await person(ctx, found.staff_member_id)
    decider = await decider_of(ctx)
    return found, subject, decider


async def decide_request(ctx: RequestContext, request_id: UUID, body: DecisionCreate) -> None:
    ctx.require("leave.approve")
    await ctx.set_command("leave.decide_request")
    found, subject, decider = await _decidable(ctx, request_id)
    problem = rules.check_decider(decider, parties(subject), subject.department_ids)
    if problem is not None:
        raise refused(problem)
    if found.status is not rules.Status.WAITING:
        raise Conflict("leave.already_decided", ALREADY)
    if body.decision is rules.Decision.DECLINED:
        found.status = rules.Status.DECLINED
        found.decided_at = ctx.now
        found.decided_by_id = ctx.user_id
        found.decision_note = body.note
        await ctx.db.flush()
        return
    await _lock_for(ctx, subject)
    kind = await ctx.db.get_one(LeaveType, found.leave_type_id)
    seen = await scene(
        ctx,
        subject,
        kind,
        Ask(found.starts_on, found.ends_on, found.half_day, True, True),
        Look(exclude=found.id, count_waiting=False, balance=False),
    )
    cover = rules.check_approval_cover(seen.inputs.cover)
    if cover is not None:
        raise refused(cover)
    found.unpaid_days = rules.decision_unpaid(seen.kind, found.days, None)
    found.status = rules.Status.APPROVED
    found.decided_at = ctx.now
    found.decided_by_id = ctx.user_id
    found.decision_note = body.note
    await ctx.db.flush()
    await resequence_unpaid(ctx, subject, kind)
    await _queue_replacement(ctx, subject.id, found.starts_on, found.ends_on)


async def cancel_request(ctx: RequestContext, request_id: UUID) -> None:
    ctx.require("leave.request")
    await ctx.set_command("leave.cancel_request")
    found, subject, decider = await _decidable(ctx, request_id)
    owner = decider.member_id == found.staff_member_id
    may_decide = (
        "leave.approve" in ctx.capabilities
        and rules.check_decider(decider, parties(subject), subject.department_ids) is None
    )
    _, today = await zone_and_today(ctx)
    problem = rules.check_cancel(owner, may_decide, found.status, found.starts_on, today)
    if problem is not None:
        raise refused(problem)
    await lock_person(ctx, subject.id)
    was_approved = found.status is rules.Status.APPROVED
    found.status = rules.Status.CANCELLED
    found.cancelled_at = ctx.now
    found.cancelled_by_id = ctx.user_id
    await ctx.db.flush()
    if was_approved:
        await resequence_unpaid(ctx, subject, await ctx.db.get_one(LeaveType, found.leave_type_id))
        await _queue_replacement(ctx, subject.id, found.starts_on, found.ends_on)


async def _refuse_overtime(ctx: RequestContext, member: UUID, on: date) -> None:
    if await overtime_claimed(ctx, member, on):
        raise Conflict(
            "leave.comp_overtime_claimed", "That day is already claimed as overtime pay."
        )


async def claim_comp_off(ctx: RequestContext, body: CompClaim) -> CompOffOut:
    ctx.require("leave.request")
    await ctx.set_command("leave.claim_comp_off")
    mine = await person(ctx, await my_member(ctx))
    _, today = await zone_and_today(ctx)
    if body.work_on > today or (today - body.work_on).days > rules.MOST_BACK_DAYS:
        raise Invalid(
            "leave.comp_window",
            f"Claim a day from the last {rules.MOST_BACK_DAYS} days, up to today.",
        )
    kind = await ctx.db.scalar(
        select(LeaveType).where(LeaveType.is_comp_off, LeaveType.retired_at.is_(None))
    )
    if kind is None:
        raise Invalid("leave.no_comp_off", "This company has no compensatory leave set up.")
    await lock_person(ctx, mine.id)
    worked = await extra_work(ctx, [mine.id], body.work_on, body.work_on)
    if not worked:
        raise Invalid(
            "leave.comp_not_earned",
            "There is no holiday, rest-day or approved overtime work on that day.",
        )
    chosen = min(worked, key=lambda w: rules.EXTRA_ORDER[w.kind])
    policy = await policy_spec(ctx)
    days = rules.comp_days(chosen.minutes, policy)
    if days == 0:
        raise Invalid(
            "leave.comp_too_short",
            f"A compensatory day needs at least {policy.comp_half_minutes} minutes of work.",
        )
    await _refuse_overtime(ctx, mine.id, body.work_on)
    taken = await ctx.db.scalar(
        select(CompOff.id).where(
            CompOff.staff_member_id == mine.id,
            CompOff.work_on == body.work_on,
            CompOff.status != rules.Status.DECLINED,
        )
    )
    if taken is not None:
        raise Conflict("leave.comp_claimed", "That day is already claimed.")
    made = CompOff(
        tenant_id=ctx.tenant_id,
        staff_member_id=mine.id,
        work_on=body.work_on,
        kind=rules.ExtraKind(chosen.kind),
        worked_minutes=chosen.minutes,
        days=days,
        reason=body.reason,
        expires_on=(
            body.work_on + timedelta(days=kind.expires_after_days)
            if kind.expires_after_days
            else None
        ),
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return comp_off_out(made, mine, None)


async def decide_comp_off(ctx: RequestContext, comp_id: UUID, body: DecisionCreate) -> None:
    ctx.require("leave.approve")
    await ctx.set_command("leave.decide_comp_off")
    found = await ctx.db.scalar(select(CompOff).where(CompOff.id == comp_id).with_for_update())
    if found is None:
        raise NotFound("leave.comp_off_not_found", "There is no such compensatory claim.")
    subject = await person(ctx, found.staff_member_id)
    problem = rules.check_decider(await decider_of(ctx), parties(subject), subject.department_ids)
    if problem is not None:
        raise refused(problem)
    if found.status != rules.Status.WAITING:
        raise Conflict("leave.already_decided", ALREADY)
    if body.decision is rules.Decision.APPROVED:
        await lock_person(ctx, subject.id)
        await _refuse_overtime(ctx, subject.id, found.work_on)
    found.status = body.decision.value
    found.decided_at = ctx.now
    found.decided_by_id = ctx.user_id
    found.decision_note = body.note
    await ctx.db.flush()
