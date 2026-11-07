from collections import defaultdict
from collections.abc import Collection, Sequence
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

from sqlalchemy import ColumnElement, select, text, tuple_

from titlecrm.core.catalogue import PermissionScope, widest
from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.core.orm import paged
from titlecrm.modules.company import staff_holidays, staff_zone
from titlecrm.modules.leave import rules
from titlecrm.modules.leave.models import (
    Adjustment,
    CompOff,
    CoverRule,
    LeaveRequest,
    LeaveType,
    Policy,
)
from titlecrm.modules.leave.schemas import (
    BalanceOut,
    CompOffOut,
    CoverOut,
    PolicyOut,
    PreviewOut,
    ProblemItem,
    RequestFilter,
    RequestOut,
    TypeOut,
)
from titlecrm.modules.permissions import departments_of
from titlecrm.modules.staff import Colleague, colleagues, department_names, member_of_account

NO_RECORD = "Your account has no staff record, so there is no leave book for it."
LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
LIVE = (rules.Status.WAITING, rules.Status.APPROVED)


@dataclass(frozen=True, slots=True)
class Look:
    exclude: UUID | None = None
    count_waiting: bool = True
    before: date | None = None


@dataclass(frozen=True, slots=True)
class Ask:
    starts_on: date
    ends_on: date
    half: rules.HalfDay | None
    has_cover_reason: bool
    has_document: bool


@dataclass(frozen=True, slots=True)
class Viewer:
    decider: rules.Decider | None
    owner: UUID | None
    today: date


@dataclass(frozen=True, slots=True)
class Scene:
    kind: rules.TypeSpec
    inputs: rules.RequestInputs
    department_names: dict[UUID, str]


async def zone_and_today(ctx: RequestContext) -> tuple[ZoneInfo, date]:
    tz = zone(await staff_zone(ctx))
    return tz, local_date(ctx.now, tz)


async def my_member(ctx: RequestContext) -> UUID:
    found = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    if found is None:
        raise Invalid("leave.no_staff_record", NO_RECORD)
    return found


async def lock_person(ctx: RequestContext, member: UUID) -> None:
    await ctx.db.execute(LOCK, {"key": f"leave:{ctx.tenant_id}:{member}"})


async def person(ctx: RequestContext, member: UUID) -> Colleague:
    found = await colleagues(ctx, [member])
    if not found:
        raise NotFound("leave.person_not_found", "There is no such person here.")
    return found[0]


COMPANY = PermissionScope.COMPANY


async def decider_of(ctx: RequestContext) -> rules.Decider:
    account = ctx.user_id
    if account is None:
        raise Invalid("leave.no_actor", "Only a signed-in person can decide this.")
    return rules.Decider(
        account_id=account,
        member_id=await member_of_account(ctx, account),
        is_admin=COMPANY in (ctx.scope_of("leave.approve"), ctx.scope_of("leave.manage")),
        departments=await departments_of(ctx, account),
    )


async def visible_people(ctx: RequestContext) -> list[Colleague]:
    everyone = [p for p in await colleagues(ctx) if p.status != "left"]
    seen = widest(
        scope
        for scope in (
            ctx.scope_of("leave.view"),
            ctx.scope_of("leave.approve"),
            ctx.scope_of("leave.manage"),
        )
        if scope is not None
    )
    if seen is COMPANY:
        return everyone
    mine = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    if seen is not None:
        decider = await decider_of(ctx)
        return [p for p in everyone if p.id == mine or p.department_ids & decider.departments]
    return [p for p in everyone if p.id == mine]


async def policy_row(ctx: RequestContext) -> Policy | None:
    return await ctx.db.scalar(select(Policy))


def policy_spec_of(row: Policy | None) -> rules.PolicySpec:
    if row is None:
        return rules.PolicySpec()
    return rules.PolicySpec(
        year_start_month=row.year_start_month,
        notice_days=row.notice_days,
        longest_request_days=row.longest_request_days,
        allows_half_days=row.allows_half_days,
        minimum_cover=row.minimum_cover,
        cover_mode=row.cover_mode,
        weekly_off_mask=row.weekly_off_mask,
        exclude_weekly_offs=row.exclude_weekly_offs,
        exclude_holidays=row.exclude_holidays,
        backdate_days=row.backdate_days,
        pattern_threshold=row.pattern_threshold,
        pattern_window_days=row.pattern_window_days,
        pattern_max_days=row.pattern_max_days,
        comp_half_minutes=row.comp_half_minutes,
        comp_full_minutes=row.comp_full_minutes,
    )


async def policy_spec(ctx: RequestContext) -> rules.PolicySpec:
    return policy_spec_of(await policy_row(ctx))


def policy_out(row: Policy | None) -> PolicyOut:
    spec = policy_spec_of(row)
    return PolicyOut(
        version=row.version if row else 0,
        year_start_month=spec.year_start_month,
        notice_days=spec.notice_days,
        longest_request_days=spec.longest_request_days,
        allows_half_days=spec.allows_half_days,
        minimum_cover=spec.minimum_cover,
        cover_mode=spec.cover_mode,
        weekly_off_mask=spec.weekly_off_mask,
        exclude_weekly_offs=spec.exclude_weekly_offs,
        exclude_holidays=spec.exclude_holidays,
        backdate_days=spec.backdate_days,
        pattern_threshold=spec.pattern_threshold,
        pattern_window_days=spec.pattern_window_days,
        pattern_max_days=spec.pattern_max_days,
        comp_half_minutes=spec.comp_half_minutes,
        comp_full_minutes=spec.comp_full_minutes,
    )


def spec_of(row: LeaveType) -> rules.TypeSpec:
    return rules.TypeSpec(
        id=row.id,
        code=row.code,
        name=row.name,
        paid=row.paid,
        half_day_allowed=row.half_day_allowed,
        requires_document=row.requires_document,
        document_after_days=row.document_after_days,
        days_per_year=row.days_per_year,
        accrual=row.accrual,
        carry_forward_cap=row.carry_forward_cap,
        is_comp_off=row.is_comp_off,
        expires_after_days=row.expires_after_days,
    )


async def live_type(ctx: RequestContext, type_id: UUID) -> LeaveType:
    found = await ctx.db.scalar(
        select(LeaveType).where(LeaveType.id == type_id, LeaveType.retired_at.is_(None))
    )
    if found is None:
        raise NotFound("leave.type_not_found", "There is no such kind of leave.")
    return found


async def type_in_use(ctx: RequestContext, type_id: UUID) -> bool:
    for model in (LeaveRequest, Adjustment):
        used = await ctx.db.scalar(select(model.id).where(model.leave_type_id == type_id).limit(1))
        if used is not None:
            return True
    return False


def type_out(row: LeaveType, in_use: bool) -> TypeOut:
    return TypeOut(
        id=row.id,
        code=row.code,
        name=row.name,
        description=row.description,
        paid=row.paid,
        half_day_allowed=row.half_day_allowed,
        requires_document=row.requires_document,
        document_after_days=row.document_after_days,
        days_per_year=row.days_per_year,
        accrual=row.accrual,
        carry_forward_cap=row.carry_forward_cap,
        is_comp_off=row.is_comp_off,
        expires_after_days=row.expires_after_days,
        encashable=row.encashable,
        in_use=in_use,
    )


async def uses_of(
    ctx: RequestContext, member: UUID, type_id: UUID, look: Look
) -> list[rules.Taken]:
    query = select(LeaveRequest).where(
        LeaveRequest.staff_member_id == member,
        LeaveRequest.leave_type_id == type_id,
        LeaveRequest.status.in_(LIVE if look.count_waiting else (rules.Status.APPROVED,)),
    )
    if look.exclude is not None:
        query = query.where(LeaveRequest.id != look.exclude)
    found: list[rules.Taken] = []
    if look.before is not None:
        query = query.where(
            tuple_(LeaveRequest.starts_on, LeaveRequest.id) < (look.before, look.exclude)
        )
    for row in await ctx.db.scalars(query):
        charged = row.days - (row.unpaid_days or Decimal(0))
        found.append(rules.Taken(row.starts_on, charged, row.status is rules.Status.WAITING))
    return found


async def balance_of(
    ctx: RequestContext,
    who: Colleague,
    spec: tuple[rules.TypeSpec, rules.PolicySpec],
    day: tuple[date, date],
    look: Look | None = None,
) -> rules.Balance:
    kind, policy = spec
    look = look or Look()
    as_of, year_of = day
    uses = await uses_of(ctx, who.id, kind.id, look)
    if kind.is_comp_off:
        earned = [
            rules.Earned(row.work_on, row.days, row.expires_on)
            for row in await ctx.db.scalars(
                select(CompOff).where(
                    CompOff.staff_member_id == who.id,
                    CompOff.status == "approved",
                    CompOff.work_on <= as_of,
                )
            )
        ]
        return rules.comp_balance(earned, uses, as_of)
    adjustments = [
        rules.Adjust(row.effective_on, row.days)
        for row in await ctx.db.scalars(
            select(Adjustment).where(
                Adjustment.staff_member_id == who.id, Adjustment.leave_type_id == kind.id
            )
        )
    ]
    return rules.balance_for(
        kind, rules.Book(who.joined_on, uses, adjustments), policy.year_start_month, year_of, as_of
    )


def balance_out(row: LeaveType, found: rules.Balance) -> BalanceOut:
    return BalanceOut(
        leave_type_id=row.id,
        code=row.code,
        name=row.name,
        paid=row.paid,
        is_comp_off=row.is_comp_off,
        year_start=found.year_start,
        year_end=found.year_end,
        opening=found.opening,
        earned=found.earned,
        taken=found.taken,
        pending=found.pending,
        expired=found.expired,
        left=found.left,
    )


async def cover_rules(ctx: RequestContext) -> dict[UUID, CoverRule]:
    return {row.department_id: row for row in await ctx.db.scalars(select(CoverRule))}


async def cover_findings(
    ctx: RequestContext,
    who: Colleague,
    days: Sequence[date],
    away: tuple[Decimal, rules.PolicySpec],
    look: Look,
) -> tuple[rules.CoverFinding, ...]:
    weight, policy = away
    if not days or not who.department_ids:
        return ()
    everyone = [p for p in await colleagues(ctx) if p.status != "left" or p.id == who.id]
    names = await department_names(ctx, who.department_ids)
    overrides = await cover_rules(ctx)
    statuses = LIVE if look.count_waiting else (rules.Status.APPROVED,)
    query = select(LeaveRequest).where(
        LeaveRequest.status.in_(statuses),
        LeaveRequest.starts_on <= days[-1],
        LeaveRequest.ends_on >= days[0],
        LeaveRequest.staff_member_id != who.id,
    )
    if look.exclude is not None:
        query = query.where(LeaveRequest.id != look.exclude)
    spans = list(await ctx.db.scalars(query))
    absences = [
        rules.Absence(row.staff_member_id, day, rules.HALF if row.half_day else rules.ONE)
        for row in spans
        for day in days
        if row.starts_on <= day <= row.ends_on
    ]
    found: list[rules.CoverFinding] = []
    for department_id in sorted(who.department_ids, key=str):
        override = overrides.get(department_id)
        minimum = (
            override.minimum_cover
            if override is not None and override.minimum_cover is not None
            else policy.minimum_cover
        )
        mode = (
            override.cover_mode
            if override is not None and override.cover_mode is not None
            else policy.cover_mode
        )
        members = [
            rules.Teammate(p.id, p.joined_on) for p in everyone if department_id in p.department_ids
        ]
        team = rules.Team(department_id, names.get(department_id, ""), members, minimum, mode)
        found.append(rules.cover_for(team, days, absences, rules.Away(who.id, weight)))
    return tuple(found)


async def scene(
    ctx: RequestContext, who: Colleague, kind_row: LeaveType, ask: Ask, look: Look | None = None
) -> Scene:
    look = look or Look()
    _, today = await zone_and_today(ctx)
    policy = await policy_spec(ctx)
    kind = spec_of(kind_row)
    first, last = ask.starts_on, ask.ends_on
    ordered = first <= last and (last - first).days < rules.MOST_SPAN_DAYS
    holidays = await staff_holidays(ctx, first, last) if ordered else frozenset()
    counted = rules.counted_days(first, last, holidays, policy) if ordered else ()
    available: Decimal | None = None
    if kind.tracked and counted:
        found = await balance_of(
            ctx, who, (kind, policy), (counted[0], counted[0]), replace(look, before=counted[0])
        )
        available = found.available
    weight = rules.HALF if ask.half is not None else rules.ONE
    cover = await cover_findings(ctx, who, counted, (weight, policy), look)
    inputs = rules.RequestInputs(
        kind=kind,
        policy=policy,
        first=first,
        last=last,
        half=ask.half,
        today=today,
        holidays=holidays,
        available=available,
        cover=cover,
        has_document=ask.has_document,
        has_cover_reason=ask.has_cover_reason,
    )
    names = await department_names(ctx, who.department_ids) if who.department_ids else {}
    return Scene(kind, inputs, names)


def preview_out(plan: rules.Plan, names: dict[UUID, str]) -> PreviewOut:
    return PreviewOut(
        days=plan.days,
        counted_days=list(plan.counted),
        unpaid_days=plan.unpaid_days,
        available=plan.available,
        remaining=plan.remaining,
        notice_days=plan.notice_days,
        short_notice=plan.short_notice,
        too_long=plan.too_long,
        needs_document=plan.needs_document,
        needs_cover_reason=plan.needs_cover_reason,
        blocked=plan.blocked,
        cover=[
            CoverOut(
                department_id=f.department_id,
                department_name=names.get(f.department_id, f.name),
                team=f.team,
                off=f.off,
                left=f.left,
                minimum=f.minimum,
                mode=f.mode,
                short=f.short,
                others=list(f.others),
            )
            for f in plan.cover
        ],
        problems=[ProblemItem(code=p.code, detail=p.detail) for p in plan.problems],
        allowed=not plan.problems,
    )


async def request_rows(
    ctx: RequestContext,
    members: Collection[UUID],
    wanted: RequestFilter,
    *conditions: ColumnElement[bool],
) -> list[LeaveRequest]:
    query = select(LeaveRequest).where(LeaveRequest.staff_member_id.in_(list(members)), *conditions)
    found = paged(query, LeaveRequest.created_at, LeaveRequest.id, wanted.cursor, wanted.limit)
    return list(await ctx.db.scalars(found))


async def type_names(ctx: RequestContext) -> dict[UUID, str]:
    return {row.id: row.name for row in await ctx.db.scalars(select(LeaveType))}


def parties_of(who: Colleague) -> list[UUID]:
    return [who.id, *([who.account_id] if who.account_id else [])]


def comp_off_out(row: CompOff, who: Colleague, decider: rules.Decider | None) -> CompOffOut:
    allowed = (
        decider is not None
        and rules.check_decider(decider, parties_of(who), who.department_ids) is None
    )
    return CompOffOut(
        id=row.id,
        staff_member_id=who.id,
        full_name=who.full_name,
        work_on=row.work_on,
        kind=row.kind,
        worked_minutes=row.worked_minutes,
        days=row.days,
        reason=row.reason,
        status=row.status,
        expires_on=row.expires_on,
        decided_at=row.decided_at,
        decision_note=row.decision_note,
        can_decide=row.status == "waiting" and allowed,
    )


def request_out(row: LeaveRequest, who: Colleague, type_name: str, viewer: Viewer) -> RequestOut:
    decider = viewer.decider
    allowed = (
        decider is not None
        and rules.check_decider(decider, parties_of(who), who.department_ids) is None
    )
    live = row.status in LIVE and row.starts_on >= viewer.today
    return RequestOut(
        id=row.id,
        staff_member_id=row.staff_member_id,
        full_name=who.full_name,
        leave_type_id=row.leave_type_id,
        type_name=type_name,
        starts_on=row.starts_on,
        ends_on=row.ends_on,
        half_day=row.half_day,
        days=row.days,
        unpaid_days=row.unpaid_days,
        reason=row.reason,
        cover_reason=row.cover_reason,
        document_ref=row.document_ref,
        short_notice=row.short_notice,
        status=row.status,
        decided_at=row.decided_at,
        decided_by_id=row.decided_by_id,
        decision_note=row.decision_note,
        cancelled_at=row.cancelled_at,
        created_at=row.created_at,
        can_decide=row.status is rules.Status.WAITING and allowed,
        can_cancel=live and (row.staff_member_id == viewer.owner or allowed),
    )


async def approved_by_day(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> dict[tuple[UUID, date], Decimal]:
    found: dict[tuple[UUID, date], Decimal] = defaultdict(lambda: Decimal(0))
    if not members:
        return found
    rows = await ctx.db.scalars(
        select(LeaveRequest).where(
            LeaveRequest.staff_member_id.in_(list(members)),
            LeaveRequest.status == rules.Status.APPROVED,
            LeaveRequest.starts_on <= last,
            LeaveRequest.ends_on >= first,
        )
    )
    holidays = await staff_holidays(ctx, first, last)
    policy = await policy_spec(ctx)
    for row in rows:
        weight = rules.HALF if row.half_day else rules.ONE
        for day in rules.counted_days(
            max(row.starts_on, first), min(row.ends_on, last), holidays, policy
        ):
            key = (row.staff_member_id, day)
            found[key] = min(rules.ONE, found[key] + weight)
    return found


def new_id() -> UUID:
    return uuid7()


async def booked_for(
    ctx: RequestContext, member: UUID, first: date, last: date, exclude: UUID | None = None
) -> list[rules.Booked]:
    query = select(LeaveRequest).where(
        LeaveRequest.staff_member_id == member,
        LeaveRequest.status.in_(LIVE),
        LeaveRequest.starts_on <= last,
        LeaveRequest.ends_on >= first,
    )
    if exclude is not None:
        query = query.where(LeaveRequest.id != exclude)
    return [
        rules.Booked(row.starts_on, row.ends_on, row.half_day)
        for row in await ctx.db.scalars(query)
    ]


async def resequence_unpaid(ctx: RequestContext, who: Colleague, kind_row: LeaveType) -> None:
    policy = await policy_spec(ctx)
    kind = spec_of(kind_row)
    if not kind.tracked:
        return
    rows = list(
        await ctx.db.scalars(
            select(LeaveRequest)
            .where(
                LeaveRequest.staff_member_id == who.id,
                LeaveRequest.leave_type_id == kind_row.id,
                LeaveRequest.status == rules.Status.APPROVED,
            )
            .order_by(LeaveRequest.starts_on, LeaveRequest.id)
        )
    )
    for row in rows:
        holidays = await staff_holidays(ctx, row.starts_on, row.ends_on)
        counted = rules.counted_days(row.starts_on, row.ends_on, holidays, policy)
        if not counted:
            continue
        look = Look(exclude=row.id, count_waiting=False, before=row.starts_on)
        found = await balance_of(ctx, who, (kind, policy), (counted[0], counted[0]), look)
        row.unpaid_days = rules.decision_unpaid(kind, row.days, found.available)
        await ctx.db.flush()
