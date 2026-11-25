from collections.abc import Collection
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ColumnElement, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden
from titlecrm.core.orm import paged
from titlecrm.modules.attendance import available_on as attendance_available_on
from titlecrm.modules.attendance import extra_work, zone_and_today
from titlecrm.modules.company import staff_holidays
from titlecrm.modules.leave import rules
from titlecrm.modules.leave.loading import (
    LIVE,
    Viewer,
    approved_by_day,
    balance_of,
    balance_out,
    check_request,
    comp_off_out,
    cover_rules,
    decider_of,
    live_type,
    my_member,
    off_for,
    override_of,
    person,
    policy_out,
    policy_row,
    policy_spec,
    preview_out,
    request_out,
    request_rows,
    spec_of,
    type_names,
    type_out,
    used_types,
    visible_people,
)
from titlecrm.modules.leave.models import CompOff, LeaveRequest, LeaveType
from titlecrm.modules.leave.schemas import (
    BalancesOut,
    CalendarEntry,
    CalendarOut,
    CompOffFilter,
    CompOffOut,
    CoverRuleOut,
    DayFilter,
    EligibleOut,
    LeaveDayOut,
    PatternOut,
    PolicyOut,
    PreviewCreate,
    PreviewOut,
    ProblemItem,
    RangeFilter,
    RequestFilter,
    RequestOut,
    TypeOut,
)
from titlecrm.modules.staff import Colleague, department_names, member_of_account

OTHERS = "You can see only your own leave."


async def types(ctx: RequestContext) -> list[TypeOut]:
    ctx.require("leave.request")
    rows = await ctx.db.scalars(
        select(LeaveType)
        .where(LeaveType.retired_at.is_(None))
        .order_by(LeaveType.name, LeaveType.id)
    )
    used = await used_types(ctx)
    return [type_out(row, row.id in used) for row in rows]


async def policy(ctx: RequestContext) -> PolicyOut:
    ctx.require("leave.request")
    return policy_out(await policy_row(ctx))


async def cover_rule_list(ctx: RequestContext) -> list[CoverRuleOut]:
    ctx.require("leave.view")
    spec = await policy_spec(ctx)
    overrides = await cover_rules(ctx)
    names = await department_names(ctx, overrides.keys()) if overrides else {}
    return [
        CoverRuleOut(
            department_id=department,
            department_name=names.get(department, ""),
            minimum_cover=row.minimum_cover
            if row.minimum_cover is not None
            else spec.minimum_cover,
            cover_mode=row.cover_mode if row.cover_mode is not None else spec.cover_mode,
            overridden=True,
        )
        for department, row in sorted(overrides.items(), key=lambda pair: str(pair[0]))
    ]


async def _subject(ctx: RequestContext, wanted: UUID | None) -> Colleague:
    if wanted is None:
        return await person(ctx, await my_member(ctx))
    if ctx.user_id and wanted == await member_of_account(ctx, ctx.user_id):
        return await person(ctx, wanted)
    ctx.require("leave.view")
    allowed = {p.id for p in await visible_people(ctx)}
    if wanted not in allowed:
        raise Forbidden("leave.not_yours_to_see", OTHERS)
    return await person(ctx, wanted)


async def balances(
    ctx: RequestContext, staff_member_id: UUID | None = None, on: date | None = None
) -> BalancesOut:
    ctx.require("leave.request")
    who = await _subject(ctx, staff_member_id)
    _, today = await zone_and_today(ctx)
    year_of = on or today
    spec = await policy_spec(ctx)
    rows = await ctx.db.scalars(
        select(LeaveType)
        .where(LeaveType.retired_at.is_(None))
        .order_by(LeaveType.name, LeaveType.id)
    )
    found = [
        balance_out(row, await balance_of(ctx, who, (spec_of(row), spec), (today, year_of)))
        for row in rows
        if row.accrual is not rules.Accrual.NONE or row.is_comp_off
    ]
    override = await override_of(ctx, who.id)
    return BalancesOut(
        staff_member_id=who.id,
        full_name=who.full_name,
        days_per_month=spec.days_per_month if override is None else override,
        days_per_month_override=override,
        balances=found,
    )


async def preview(ctx: RequestContext, body: PreviewCreate) -> PreviewOut:
    ctx.require("leave.request")
    mine = await person(ctx, await my_member(ctx))
    kind = await live_type(ctx, body.leave_type_id)
    seen, plan, clash = await check_request(ctx, mine, kind, body)
    shown = preview_out(plan, seen.department_names)
    if clash is not None:
        shown.problems.append(ProblemItem(code=clash.code, detail=clash.detail))
        shown.allowed = False
    return shown


async def requests(ctx: RequestContext, wanted: RequestFilter) -> list[RequestOut]:
    ctx.require("leave.request")
    mine = await my_member(ctx)
    if wanted.staff_member_id is not None and wanted.staff_member_id != mine:
        ctx.require("leave.view")
    sees_team = "leave.view" in ctx.capabilities
    people = await visible_people(ctx) if sees_team else [await person(ctx, mine)]
    if wanted.staff_member_id is not None:
        people = [p for p in people if p.id == wanted.staff_member_id]
        if not people:
            raise Forbidden("leave.not_yours_to_see", OTHERS)
    conditions: list[ColumnElement[bool]] = []
    if wanted.status is not None:
        conditions.append(LeaveRequest.status == wanted.status)
    if wanted.pending:
        conditions.append(LeaveRequest.status == rules.Status.WAITING)
    if wanted.first is not None:
        conditions.append(LeaveRequest.ends_on >= wanted.first)
    if wanted.last is not None:
        conditions.append(LeaveRequest.starts_on <= wanted.last)
    rows = await request_rows(ctx, [p.id for p in people], wanted, *conditions)
    by_id = {p.id: p for p in people}
    names = await type_names(ctx)
    decider = await decider_of(ctx) if "leave.approve" in ctx.capabilities else None
    _, today = await zone_and_today(ctx)
    viewer = Viewer(decider, mine, today)
    return [request_out(r, by_id[r.staff_member_id], names[r.leave_type_id], viewer) for r in rows]


async def calendar(ctx: RequestContext, wanted: RangeFilter) -> CalendarOut:
    ctx.require("leave.request")
    mine = await my_member(ctx)
    people = await visible_people(ctx)
    ids = [p.id for p in people] if "leave.view" in ctx.capabilities else [mine]
    by_id = {p.id: p for p in people if p.id in ids}
    names = await type_names(ctx)
    rows = await ctx.db.scalars(
        select(LeaveRequest)
        .where(
            LeaveRequest.staff_member_id.in_(ids),
            LeaveRequest.status.in_(LIVE),
            LeaveRequest.starts_on <= wanted.last,
            LeaveRequest.ends_on >= wanted.first,
        )
        .order_by(LeaveRequest.starts_on, LeaveRequest.id)
    )
    holidays = await staff_holidays(ctx, wanted.first, wanted.last)
    return CalendarOut(
        entries=[
            CalendarEntry(
                request_id=r.id,
                staff_member_id=r.staff_member_id,
                full_name=by_id[r.staff_member_id].full_name if r.staff_member_id in by_id else "",
                leave_type_id=r.leave_type_id,
                type_name=names[r.leave_type_id],
                starts_on=r.starts_on,
                ends_on=r.ends_on,
                half_day=r.half_day,
                days=r.days,
                status=r.status,
            )
            for r in rows
        ],
        holidays=sorted(holidays),
    )


async def patterns(ctx: RequestContext) -> list[PatternOut]:
    ctx.require("leave.view")
    spec = await policy_spec(ctx)
    _, today = await zone_and_today(ctx)
    since = today - timedelta(days=spec.pattern_window_days)
    people = await visible_people(ctx)
    rows = list(
        await ctx.db.scalars(
            select(LeaveRequest).where(
                LeaveRequest.staff_member_id.in_([p.id for p in people]),
                LeaveRequest.status == rules.Status.APPROVED,
                LeaveRequest.ends_on >= since,
                LeaveRequest.starts_on <= today + timedelta(days=60),
            )
        )
    )
    window = (
        min([since - timedelta(days=7), *(r.starts_on for r in rows)]),
        max([today + timedelta(days=70), *(r.ends_on for r in rows)]),
    )
    holidays = await staff_holidays(ctx, *window)
    off = await off_for(ctx, [p.id for p in people], window, spec)
    spans: dict[UUID, list[tuple[date, date]]] = {}
    for r in rows:
        spans.setdefault(r.staff_member_id, []).append((r.starts_on, r.ends_on))
    out: list[PatternOut] = []
    for p in people:
        found = rules.absence_pattern(spans.get(p.id, []), holidays, off[p.id], spec, today)
        if found.total:
            out.append(
                PatternOut(
                    staff_member_id=p.id,
                    full_name=p.full_name,
                    total=found.total,
                    mondays=found.mondays,
                    fridays=found.fridays,
                    holiday_bridges=found.holiday_bridges,
                    flagged=found.flagged,
                    dates=list(found.dates),
                )
            )
    return sorted(out, key=lambda o: (not o.flagged, -o.total, o.full_name))


async def comp_offs(ctx: RequestContext, wanted: CompOffFilter) -> list[CompOffOut]:
    ctx.require("leave.request")
    mine = await my_member(ctx)
    people = (
        await visible_people(ctx) if "leave.view" in ctx.capabilities else [await person(ctx, mine)]
    )
    by_id = {p.id: p for p in people}
    query = select(CompOff).where(CompOff.staff_member_id.in_(list(by_id)))
    if wanted.pending:
        query = query.where(CompOff.status == rules.Status.WAITING)
    cursor = None if wanted.before_work_on is None else (wanted.before_work_on, wanted.before_id)
    found = paged(query, CompOff.work_on, CompOff.id, cursor, wanted.limit)
    rows = list(await ctx.db.scalars(found))
    decider = await decider_of(ctx) if "leave.approve" in ctx.capabilities else None
    return [comp_off_out(r, by_id[r.staff_member_id], decider) for r in rows]


async def comp_off_eligible(ctx: RequestContext) -> list[EligibleOut]:
    ctx.require("leave.request")
    mine = await my_member(ctx)
    _, today = await zone_and_today(ctx)
    spec = await policy_spec(ctx)
    first = today - timedelta(days=rules.MOST_BACK_DAYS)
    worked = await extra_work(ctx, [mine], first, today)
    claimed = set(
        await ctx.db.scalars(
            select(CompOff.work_on).where(
                CompOff.staff_member_id == mine, CompOff.status != rules.Status.DECLINED
            )
        )
    )
    best: dict[date, EligibleOut] = {}
    for w in sorted(worked, key=lambda w: rules.EXTRA_ORDER[w.kind]):
        days = rules.comp_days(w.minutes, spec)
        if days > Decimal(0) and w.work_on not in claimed and w.work_on not in best:
            best[w.work_on] = EligibleOut(
                work_on=w.work_on, kind=rules.ExtraKind(w.kind), worked_minutes=w.minutes, days=days
            )
    return sorted(best.values(), key=lambda e: e.work_on, reverse=True)


async def available_on(
    ctx: RequestContext, members: Collection[UUID], on: date
) -> dict[UUID, bool]:
    ids = list(members)
    present = await attendance_available_on(ctx, ids, on)
    if not ids:
        return present
    away = await approved_by_day(ctx, ids, on, on)
    return {i: present.get(i, False) and away.get((i, on), Decimal(0)) < rules.ONE for i in ids}


@dataclass(frozen=True, slots=True)
class LeaveOnDay:
    staff_member_id: UUID
    day: date
    weight: Decimal
    unpaid: Decimal
    leave_type_id: UUID


async def on_leave(ctx: RequestContext, members: Collection[UUID], on: date) -> dict[UUID, Decimal]:
    away = await approved_by_day(ctx, list(members), on, on)
    return {member: weight for (member, _), weight in away.items() if weight > 0}


async def on_leave_seen(
    ctx: RequestContext, members: Collection[UUID], on: date
) -> dict[UUID, bool]:
    seen = {p.id for p in await visible_people(ctx)}
    away = await on_leave(ctx, [m for m in members if m in seen], on)
    return {m: m in away for m in members if m in seen}


async def leave_days(ctx: RequestContext, wanted: DayFilter) -> list[LeaveDayOut]:
    ctx.require("leave.request")
    if wanted.staff_member_id is not None:
        ids = [(await _subject(ctx, wanted.staff_member_id)).id]
    elif "leave.view" in ctx.capabilities:
        ids = [p.id for p in await visible_people(ctx)]
    else:
        ids = [await my_member(ctx)]
    names = await type_names(ctx)
    return [
        LeaveDayOut(
            staff_member_id=item.staff_member_id,
            day=item.day,
            leave_type_id=item.leave_type_id,
            type_name=names.get(item.leave_type_id, ""),
            weight=item.weight,
            unpaid=item.unpaid,
        )
        for item in await pay_leave(ctx, ids, wanted.first, wanted.last)
    ]


async def comp_off_days(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> set[tuple[UUID, date]]:
    rows = await ctx.db.execute(
        select(CompOff.staff_member_id, CompOff.work_on).where(
            CompOff.staff_member_id.in_(list(members)),
            CompOff.work_on.between(first, last),
            CompOff.status == rules.Status.APPROVED,
        )
    )
    return set(rows.tuples())


async def pay_leave(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> list[LeaveOnDay]:
    ids = list(members)
    if not ids:
        return []
    rows = list(
        await ctx.db.scalars(
            select(LeaveRequest)
            .where(
                LeaveRequest.staff_member_id.in_(ids),
                LeaveRequest.status == rules.Status.APPROVED,
                LeaveRequest.starts_on <= last,
                LeaveRequest.ends_on >= first,
            )
            .order_by(LeaveRequest.starts_on, LeaveRequest.id)
        )
    )
    if not rows:
        return []
    window = (rows[0].starts_on, max(row.ends_on for row in rows))
    off = await off_for(ctx, ids, window, await policy_spec(ctx))
    found: list[LeaveOnDay] = []
    for row in rows:
        days = rules.counted_days(row.starts_on, row.ends_on, off[row.staff_member_id])
        weight = rules.HALF if row.half_day else rules.ONE
        shares = rules.allocate_unpaid([weight] * len(days), row.unpaid_days or rules.ZERO)
        found.extend(
            LeaveOnDay(row.staff_member_id, day, weight, share, row.leave_type_id)
            for day, share in zip(days, shares, strict=True)
            if first <= day <= last
        )
    return found


async def encashable_days(ctx: RequestContext, member: UUID, on: date) -> Decimal:
    who = await person(ctx, member)
    policy = await policy_spec(ctx)
    total = rules.ZERO
    rows = await ctx.db.scalars(
        select(LeaveType).where(
            LeaveType.retired_at.is_(None),
            LeaveType.encashable.is_(True),
            LeaveType.paid.is_(True),
        )
    )
    for row in rows:
        found = await balance_of(ctx, who, (spec_of(row), policy), (on, on))
        total += found.left
    return total
