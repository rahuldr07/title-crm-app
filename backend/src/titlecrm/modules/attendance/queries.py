from collections.abc import Collection
from dataclasses import dataclass
from datetime import date, timedelta
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden
from titlecrm.modules.attendance import rules
from titlecrm.modules.attendance.loading import (
    compute_days,
    day_out,
    decider_of,
    late_reviews,
    live_sites,
    my_member,
    people_by_id,
    punch_out,
    shift_out,
    site_out,
    slots_for,
    visible_people,
    zone_and_today,
)
from titlecrm.modules.attendance.loading import config as load_config
from titlecrm.modules.attendance.models import (
    Correction,
    Decision,
    OvertimeClaim,
    Punch,
    RosterDay,
    RosterEntry,
    Shift,
    ShiftSwap,
)
from titlecrm.modules.attendance.schemas import (
    CorrectionOut,
    DayFilter,
    DayOut,
    LateOut,
    OvertimeOut,
    PunchOut,
    RosterDayOut,
    RosterFilter,
    RosterRowOut,
    SettingsOut,
    ShiftOut,
    SiteOut,
    SwapOut,
    TodayOut,
)
from titlecrm.modules.company import staff_holidays
from titlecrm.modules.staff import Colleague, colleagues, members_in_departments

OTHERS = "You can see only your own attendance."


async def sites(ctx: RequestContext) -> list[SiteOut]:
    ctx.require("attendance.punch")
    return [site_out(s) for s in await live_sites(ctx)]


async def shifts(ctx: RequestContext) -> list[ShiftOut]:
    ctx.require("attendance.punch")
    rows = await ctx.db.scalars(
        select(Shift).where(Shift.retired_at.is_(None)).order_by(Shift.starts_time, Shift.code)
    )
    return [shift_out(s) for s in rows]


async def settings(ctx: RequestContext) -> SettingsOut:
    ctx.require("attendance.punch")
    found = await load_config(ctx)
    return SettingsOut(
        late_grace_minutes=found.late_grace_minutes,
        overtime_min_minutes=found.overtime_min_minutes,
        overtime_monthly_cap_minutes=found.overtime_monthly_cap_minutes,
        overtime_needs_approval=found.overtime_needs_approval,
        overtime_rate_bps=found.overtime_rate_bps,
    )


async def today(ctx: RequestContext) -> TodayOut:
    ctx.require("attendance.punch")
    member = await my_member(ctx)
    tz, day = await zone_and_today(ctx)
    yesterday, current = await compute_days(ctx, [member], day - timedelta(days=1), day)
    pick = yesterday if yesterday.record.status is rules.DayStatus.IN_PROGRESS else current
    rows = await ctx.db.scalars(
        select(Punch)
        .where(Punch.staff_member_id == member, Punch.work_on == pick.record.work_on)
        .order_by(Punch.punched_at, Punch.id)
    )
    return TodayOut(
        day=day_out(pick),
        punches=[punch_out(p) for p in rows],
        on_the_clock=pick.record.status is rules.DayStatus.IN_PROGRESS,
        staff_tz=tz.key,
    )


async def _scope(ctx: RequestContext, wanted: UUID | None) -> list[Colleague]:
    if wanted is not None:
        mine = await my_member(ctx)
        if wanted == mine:
            return await _only(ctx, [mine])
    ctx.require("attendance.view")
    people = await visible_people(ctx)
    if wanted is not None:
        people = [p for p in people if p.id == wanted]
        if not people:
            raise Forbidden("attendance.not_yours_to_see", OTHERS)
    return people


async def _only(ctx: RequestContext, ids: Collection[UUID]) -> list[Colleague]:
    return await colleagues(ctx, set(ids))


async def days(ctx: RequestContext, wanted: DayFilter) -> list[DayOut]:
    ctx.require("attendance.punch")
    people = await _scope(ctx, wanted.staff_member_id)
    computed = await compute_days(ctx, [p.id for p in people], wanted.first, wanted.last)
    return [day_out(c) for c in computed]


async def punches(ctx: RequestContext, wanted: DayFilter) -> list[PunchOut]:
    ctx.require("attendance.punch")
    people = await _scope(ctx, wanted.staff_member_id)
    rows = await ctx.db.scalars(
        select(Punch)
        .where(
            Punch.staff_member_id.in_([p.id for p in people]),
            Punch.work_on >= wanted.first,
            Punch.work_on <= wanted.last,
        )
        .order_by(Punch.punched_at.desc(), Punch.id)
    )
    return [punch_out(p) for p in rows]


async def roster(ctx: RequestContext, wanted: RosterFilter) -> list[RosterRowOut]:
    ctx.require("attendance.view")
    people = await visible_people(ctx)
    if wanted.department_id is not None:
        inside = set(await members_in_departments(ctx, [wanted.department_id]))
        people = [p for p in people if p.id in inside]
    ids = [p.id for p in people]
    slots = await slots_for(ctx, ids, wanted.first, wanted.last)
    holidays = await staff_holidays(ctx, wanted.first, wanted.last)
    patterns: dict[UUID, dict[int, UUID | None]] = {i: {} for i in ids}
    for row in await ctx.db.scalars(select(RosterDay).where(RosterDay.staff_member_id.in_(ids))):
        patterns[row.staff_member_id][row.weekday] = row.shift_id
    sources = {
        (e.staff_member_id, e.work_on): e.source
        for e in await ctx.db.scalars(
            select(RosterEntry).where(
                RosterEntry.staff_member_id.in_(ids),
                RosterEntry.work_on >= wanted.first,
                RosterEntry.work_on <= wanted.last,
            )
        )
    }
    out: list[RosterRowOut] = []
    for p in people:
        cells: list[RosterDayOut] = []
        day = wanted.first
        while day <= wanted.last:
            slot = slots.get((p.id, day))
            cells.append(
                RosterDayOut(
                    work_on=day,
                    shift_id=slot.shift_id if slot else None,
                    source=sources.get((p.id, day)),
                    holiday=day in holidays,
                )
            )
            day += timedelta(days=1)
        out.append(
            RosterRowOut(
                staff_member_id=p.id, full_name=p.full_name, pattern=patterns[p.id], days=cells
            )
        )
    return out


async def late_logins(ctx: RequestContext, wanted: DayFilter) -> list[LateOut]:
    ctx.require("attendance.punch")
    people = await _scope(ctx, wanted.staff_member_id)
    names = {p.id: p.full_name for p in people}
    computed = await compute_days(ctx, list(names), wanted.first, wanted.last)
    late = [c for c in computed if c.record.late_minutes and c.record.first_in is not None]
    reviews = await late_reviews(ctx, list(names), wanted.first, wanted.last)
    out: list[LateOut] = []
    for c in sorted(late, key=lambda c: (c.record.work_on, c.staff_member_id), reverse=True):
        review = reviews.get((c.staff_member_id, c.record.work_on))
        first = c.record.first_in
        if first is None:
            continue
        out.append(
            LateOut(
                staff_member_id=c.staff_member_id,
                full_name=names[c.staff_member_id],
                work_on=c.record.work_on,
                shift_name=c.slot.name if c.slot else None,
                due=c.slot.spec.starts.strftime("%H:%M") if c.slot else None,
                arrived=first,
                late_minutes=c.record.late_minutes,
                reason=review.reason if review else None,
                waived=review.waived if review else False,
            )
        )
    return out


async def _can_decide(ctx: RequestContext, capability: str) -> tuple[rules.Decider | None, bool]:
    if capability not in ctx.capabilities:
        return None, False
    return await decider_of(ctx), True


def _allowed(decider: rules.Decider | None, parties: list[UUID], subject: Colleague | None) -> bool:
    if decider is None or subject is None:
        return False
    return rules.check_decider(decider, parties, subject.department_ids) is None


async def _own_or_all(
    ctx: RequestContext, capability: str
) -> tuple[list[UUID], rules.Decider | None]:
    ctx.require("attendance.punch")
    mine = await my_member(ctx)
    if "attendance.view" in ctx.capabilities or capability in ctx.capabilities:
        people = await visible_people(ctx)
        return [p.id for p in people], (
            await decider_of(ctx) if capability in ctx.capabilities else None
        )
    return [mine], None


async def corrections(ctx: RequestContext, pending: bool = False) -> list[CorrectionOut]:
    ctx.require("attendance.punch")
    ids, decider = await _own_or_all(ctx, "attendance.approve_corrections")
    query = select(Correction).where(Correction.staff_member_id.in_(ids))
    if pending:
        query = query.where(Correction.decision.is_(None))
    rows = list(await ctx.db.scalars(query.order_by(Correction.created_at.desc(), Correction.id)))
    people = await people_by_id(ctx, {r.staff_member_id for r in rows})
    out: list[CorrectionOut] = []
    for r in rows:
        who = people[r.staff_member_id]
        parties = [who.id, *([who.account_id] if who.account_id else [])]
        out.append(
            CorrectionOut(
                id=r.id,
                staff_member_id=r.staff_member_id,
                full_name=who.full_name,
                work_on=r.work_on,
                kind=r.kind,
                claimed_in_at=r.claimed_in_at,
                claimed_out_at=r.claimed_out_at,
                reason=r.reason,
                decision=r.decision,
                decided_at=r.decided_at,
                decided_by_id=r.decided_by_id,
                decision_note=r.decision_note,
                can_decide=r.decision is None and _allowed(decider, parties, who),
            )
        )
    return out


async def overtime(ctx: RequestContext, pending: bool = False) -> list[OvertimeOut]:
    ctx.require("attendance.punch")
    ids, decider = await _own_or_all(ctx, "attendance.approve_overtime")
    query = select(OvertimeClaim).where(OvertimeClaim.staff_member_id.in_(ids))
    if pending:
        query = query.where(OvertimeClaim.decision.is_(None))
    rows = list(
        await ctx.db.scalars(query.order_by(OvertimeClaim.created_at.desc(), OvertimeClaim.id))
    )
    people = await people_by_id(ctx, {r.staff_member_id for r in rows})
    out: list[OvertimeOut] = []
    for r in rows:
        who = people[r.staff_member_id]
        parties = [who.id, *([who.account_id] if who.account_id else [])]
        out.append(
            OvertimeOut(
                id=r.id,
                staff_member_id=r.staff_member_id,
                full_name=who.full_name,
                work_on=r.work_on,
                minutes=r.minutes,
                computed_minutes=r.computed_minutes,
                reason=r.reason,
                decision=r.decision,
                decided_at=r.decided_at,
                decided_by_id=r.decided_by_id,
                decision_note=r.decision_note,
                can_decide=r.decision is None and _allowed(decider, parties, who),
            )
        )
    return out


async def swaps(ctx: RequestContext, pending: bool = False) -> list[SwapOut]:
    ctx.require("attendance.punch")
    ids, decider = await _own_or_all(ctx, "attendance.approve_swaps")
    mine = await my_member(ctx)
    query = select(ShiftSwap).where(
        ShiftSwap.requester_staff_member_id.in_(ids)
        | ShiftSwap.cover_staff_member_id.in_(ids)
        | (ShiftSwap.cover_staff_member_id == mine)
    )
    if pending:
        query = query.where(ShiftSwap.decision.is_(None))
    rows = list(await ctx.db.scalars(query.order_by(ShiftSwap.created_at.desc(), ShiftSwap.id)))
    wanted = {r.requester_staff_member_id for r in rows} | {r.cover_staff_member_id for r in rows}
    people = await people_by_id(ctx, wanted)
    out: list[SwapOut] = []
    for r in rows:
        who, cover = people[r.requester_staff_member_id], people[r.cover_staff_member_id]
        parties = [who.id, cover.id]
        parties += [p.account_id for p in (who, cover) if p.account_id]
        out.append(
            SwapOut(
                id=r.id,
                requester_staff_member_id=who.id,
                requester_name=who.full_name,
                cover_staff_member_id=cover.id,
                cover_name=cover.full_name,
                work_on=r.work_on,
                reason=r.reason,
                cover_response=r.cover_response.value if r.cover_response else None,
                cover_responded_at=r.cover_responded_at,
                decision=r.decision,
                decided_at=r.decided_at,
                decided_by_id=r.decided_by_id,
                decision_note=r.decision_note,
                can_decide=r.decision is None
                and r.cover_response is not None
                and r.cover_response.value == "agreed"
                and _allowed(decider, parties, who),
            )
        )
    return out


async def available_on(
    ctx: RequestContext, members: Collection[UUID], on: date
) -> dict[UUID, bool]:
    ids = list(members)
    if not ids:
        return {}
    slots = await slots_for(ctx, ids, on, on)
    holiday = bool(await staff_holidays(ctx, on, on))
    people = {p.id: p for p in await colleagues(ctx, set(ids))}
    return {
        i: (
            i in people
            and people[i].status != "left"
            and not holiday
            and slots.get((i, on)) is not None
        )
        for i in ids
    }


@dataclass(frozen=True, slots=True)
class ExtraWork:
    staff_member_id: UUID
    work_on: date
    kind: str
    minutes: int


async def extra_work(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> list[ExtraWork]:
    ids = list(members)
    if not ids:
        return []
    found: list[ExtraWork] = []
    for item in await compute_days(ctx, ids, first, last):
        record = item.record
        if record.status is not rules.DayStatus.PRESENT or record.worked_minutes <= 0:
            continue
        if item.holiday:
            found.append(
                ExtraWork(item.staff_member_id, record.work_on, "holiday", record.worked_minutes)
            )
        elif item.slot is None:
            found.append(
                ExtraWork(item.staff_member_id, record.work_on, "rest_day", record.worked_minutes)
            )
    approved = await ctx.db.scalars(
        select(OvertimeClaim).where(
            OvertimeClaim.staff_member_id.in_(ids),
            OvertimeClaim.work_on >= first,
            OvertimeClaim.work_on <= last,
            OvertimeClaim.decision == Decision.APPROVED,
        )
    )
    found.extend(
        ExtraWork(claim.staff_member_id, claim.work_on, "overtime", claim.minutes)
        for claim in approved
    )
    return sorted(found, key=lambda w: (w.work_on, w.staff_member_id, w.kind))


@dataclass(frozen=True, slots=True)
class MonthFacts:
    staff_member_id: UUID
    present_days: int
    absent_days: frozenset[date]
    missing_punch_days: int
    claims: tuple[tuple[date, int], ...]
    overtime_rate_bps: int


async def pay_facts(
    ctx: RequestContext, members: Collection[UUID], first: date, last: date
) -> dict[UUID, MonthFacts]:
    ids = list(members)
    if not ids:
        return {}
    settings = await load_config(ctx)
    present: dict[UUID, int] = dict.fromkeys(ids, 0)
    absent: dict[UUID, set[date]] = {i: set() for i in ids}
    missing: dict[UUID, int] = dict.fromkeys(ids, 0)
    for item in await compute_days(ctx, ids, first, last):
        status = item.record.status
        who = item.staff_member_id
        if status is rules.DayStatus.PRESENT:
            present[who] += 1
        elif status is rules.DayStatus.MISSING_PUNCH:
            missing[who] += 1
        elif status is rules.DayStatus.ABSENT and not item.holiday:
            absent[who].add(item.record.work_on)
    claims: dict[UUID, list[tuple[date, int]]] = {i: [] for i in ids}
    rows = await ctx.db.scalars(
        select(OvertimeClaim).where(
            OvertimeClaim.staff_member_id.in_(ids),
            OvertimeClaim.work_on >= first,
            OvertimeClaim.work_on <= last,
            OvertimeClaim.decision == Decision.APPROVED,
        )
    )
    for claim in rows:
        claims[claim.staff_member_id].append((claim.work_on, claim.minutes))
    return {
        i: MonthFacts(
            i,
            present[i],
            frozenset(absent[i]),
            missing[i],
            tuple(sorted(claims[i])),
            settings.overtime_rate_bps,
        )
        for i in ids
    }


async def overtime_claimed(ctx: RequestContext, member: UUID, on: date) -> bool:
    found = await ctx.db.scalar(
        select(OvertimeClaim.id).where(
            OvertimeClaim.staff_member_id == member,
            OvertimeClaim.work_on == on,
            OvertimeClaim.decision.is_distinct_from(Decision.REFUSED),
        )
    )
    return found is not None
