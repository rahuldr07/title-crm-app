import asyncio
from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from pydantic import ValidationError
from sqlalchemy import Engine, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, hire, holiday, moment, roster, shift
from tests.attendance.test_attendance import punch_at
from tests.conftest import provision
from tests.leave.conftest import (
    NOW,
    TODAY,
    World,
    ask,
    at,
    cover,
    decide,
    dept,
    policy_body,
    set_policy,
    type_ids,
    who,
)
from titlecrm.core import jobs
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound
from titlecrm.modules.attendance import available_on
from titlecrm.modules.attendance import service as attendance
from titlecrm.modules.attendance.schemas import DecisionCreate as AttendanceDecision
from titlecrm.modules.attendance.schemas import EntrySet, OvertimeCreate
from titlecrm.modules.leave import available_on as leave_available_on
from titlecrm.modules.leave import on_leave, pay_leave, queries, service
from titlecrm.modules.leave.jobs import CANCEL_AFTER_LEAVING, cancel_after_leaving
from titlecrm.modules.leave.models import LeaveRequest, LeaveType
from titlecrm.modules.leave.schemas import (
    AdjustmentCreate,
    AllowanceSet,
    BalanceOut,
    CompClaim,
    CompOffFilter,
    DayFilter,
    DecisionCreate,
    PreviewCreate,
    PreviewOut,
    RangeFilter,
    RequestCreate,
    RequestFilter,
    TypeCreate,
    TypeOut,
    TypeUpdate,
)
from titlecrm.modules.permissions.models import BuiltinRole

D = Decimal
MONDAY = date(2026, 10, 5)
TUESDAY = MONDAY + timedelta(days=1)
WEDNESDAY = MONDAY + timedelta(days=2)
FRIDAY = date(2026, 10, 9)
SUNDAY = date(2026, 10, 11)
NEXT_MONDAY = date(2026, 10, 12)


async def balance(
    engine: AsyncEngine, tenant: UUID, viewer: Someone, owner: Someone, code: str
) -> BalanceOut:
    async with transaction(engine, at(tenant, viewer), read_only=True) as ctx:
        found = await queries.balances(ctx, owner.member)
    return next(b for b in found.balances if b.code == code)


async def preview(
    engine: AsyncEngine, tenant: UUID, who_: Someone, kind: TypeOut, first: date, **extra: Any
) -> PreviewOut:
    last = extra.pop("last", None)
    body = PreviewCreate(leave_type_id=kind.id, starts_on=first, ends_on=last or first, **extra)
    async with transaction(engine, at(tenant, who_), read_only=True) as ctx:
        return await queries.preview(ctx, body)


async def test_balances_are_accrued_less_taken_with_carry_forward(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    first = await balance(company_engine, tenant, asha, asha, "paid")
    assert (first.opening, first.earned, first.taken, first.left) == (
        D(9),
        D("10.50"),
        D(0),
        D("19.50"),
    )
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, last=WEDNESDAY)
    pending = await balance(company_engine, tenant, asha, asha, "paid")
    assert (pending.pending, pending.taken, pending.left) == (D(3), D(0), D("16.50"))
    await decide(company_engine, tenant, who(world, "lead"), request)
    taken = await balance(company_engine, tenant, asha, asha, "paid")
    assert (taken.pending, taken.taken, taken.left) == (D(0), D(3), D("16.50"))


async def test_a_new_request_comes_back_whole(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    body = RequestCreate(
        leave_type_id=kinds["paid"].id, starts_on=MONDAY, ends_on=TUESDAY, reason="Trip"
    )
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        made = await service.create_request(ctx, body)
    assert (made.type_name, made.days, made.status, made.can_cancel, made.can_decide) == (
        kinds["paid"].name,
        D(2),
        "waiting",
        True,
        False,
    )


async def test_the_balance_follows_the_quota_and_the_year_start_setting(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin, moment(date(2021, 1, 1), 10))) as ctx:
        current = await queries.policy(ctx)
        await service.change_policy(ctx, policy_body(current, days_per_month="2"))
    higher = await balance(company_engine, tenant, asha, asha, "casual")
    assert higher.earned == D(14)
    await set_policy(company_engine, tenant, admin, year_start_month=1)
    calendar = await balance(company_engine, tenant, asha, asha, "casual")
    assert (calendar.year_start, calendar.earned, calendar.opening) == (
        date(2026, 1, 1),
        D(20),
        D(0),
    )


async def test_adjustments_are_append_only_and_change_the_balance(
    company_engine: AsyncEngine, tenant: UUID, world: World, owner: Engine
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    kinds = await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        made = await service.add_adjustment(
            ctx,
            AdjustmentCreate(
                staff_member_id=asha.member,
                leave_type_id=kinds["paid"].id,
                effective_on=date(2026, 6, 1),
                days=D("2.5"),
                reason="Joining bonus",
            ),
        )
    assert (made.staff_member_id, made.days, made.created_by_id) == (
        asha.member,
        D("2.5"),
        admin.account,
    )
    assert (await balance(company_engine, tenant, asha, asha, "paid")).earned == D(13)
    with owner.connect() as db:
        grants = db.execute(
            text(
                "SELECT privilege_type FROM information_schema.role_table_grants"
                " WHERE table_name = 'leave_adjustments' AND grantee = 'titlecrm_app'"
            )
        ).scalars()
        assert set(grants) == {"SELECT", "INSERT"}


async def test_half_days_count_half_and_need_the_type_to_allow_them(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    found = await preview(company_engine, tenant, asha, kinds["paid"], MONDAY, half_day="first")
    assert (found.days, found.remaining, found.allowed) == (D("0.5"), D("19.00"), True)
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, half_day="first")
    await decide(company_engine, tenant, who(world, "lead"), request)
    assert (await balance(company_engine, tenant, asha, asha, "paid")).taken == D("0.50")
    other = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, half_day="second")
    assert other
    with pytest.raises(Conflict) as refused:
        await ask(company_engine, tenant, asha, kinds["short"], MONDAY, half_day="first")
    assert refused.value.code == "leave.overlap"
    await set_policy(company_engine, tenant, who(world, "admin"), allows_half_days=False)
    with pytest.raises(Invalid) as no_half:
        await ask(company_engine, tenant, asha, kinds["paid"], TUESDAY, half_day="first")
    assert no_half.value.code == "leave.half_day_not_allowed"


async def test_weekly_offs_and_staff_holidays_are_not_counted(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    await holiday(company_engine, tenant, date(2026, 10, 13))
    found = await preview(
        company_engine, tenant, asha, kinds["paid"], date(2026, 10, 10), last=date(2026, 10, 14)
    )
    assert found.counted_days == [date(2026, 10, 10), date(2026, 10, 12), date(2026, 10, 14)]
    assert found.days == D(3)
    with pytest.raises(Invalid) as refused:
        await ask(company_engine, tenant, asha, kinds["paid"], SUNDAY)
    assert refused.value.code == "leave.no_working_days"
    request = await ask(
        company_engine, tenant, asha, kinds["paid"], date(2026, 10, 10), last=date(2026, 10, 14)
    )
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        mine = await queries.requests(ctx, RequestFilter())
    assert [(r.id, r.days) for r in mine] == [(request, D(3))]


async def test_a_rostered_person_takes_only_the_days_they_work(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    filed = await ask(company_engine, tenant, asha, kinds["paid"], FRIDAY, last=NEXT_MONDAY)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    await roster(company_engine, tenant, admin, asha, day)
    await holiday(company_engine, tenant, date(2026, 10, 14))
    weekend = await preview(company_engine, tenant, asha, kinds["paid"], FRIDAY, last=NEXT_MONDAY)
    assert (weekend.counted_days, weekend.days) == ([FRIDAY, NEXT_MONDAY], D(2))
    holi = await preview(
        company_engine, tenant, asha, kinds["paid"], date(2026, 10, 13), last=date(2026, 10, 15)
    )
    assert (holi.counted_days, holi.days) == ([date(2026, 10, 13), date(2026, 10, 15)], D(2))
    half = await preview(company_engine, tenant, asha, kinds["paid"], NEXT_MONDAY, half_day="first")
    assert half.days == D("0.5")
    with pytest.raises(Invalid) as refused:
        await ask(company_engine, tenant, asha, kinds["paid"], date(2026, 10, 10), last=SUNDAY)
    assert refused.value.code == "leave.no_working_days"
    with pytest.raises(Invalid) as half_off:
        await ask(company_engine, tenant, asha, kinds["paid"], SUNDAY, half_day="first")
    assert half_off.value.code == "leave.no_working_days"
    await decide(company_engine, tenant, lead, filed)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert row.days == D(2)
    left = await balance(company_engine, tenant, asha, asha, "paid")
    assert left.taken == D(2)


async def test_filing_attendance_and_payroll_count_one_leave_alike_over_any_range(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha, ben = (who(world, k) for k in ("admin", "lead", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        for on in (NEXT_MONDAY, NEXT_MONDAY + timedelta(days=1)):
            await attendance.set_entry(
                ctx, EntrySet(staff_member_id=ben.member, work_on=on, shift_id=day)
            )
    last = NEXT_MONDAY + timedelta(days=1)
    expected = {
        asha.member: [FRIDAY, FRIDAY + timedelta(days=1), NEXT_MONDAY, last],
        ben.member: [NEXT_MONDAY, last],
    }
    for person in (asha, ben):
        filed = await ask(company_engine, tenant, person, kinds["unpaid"], FRIDAY, last=last)
        await decide(company_engine, tenant, lead, filed)
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        rows = {r.staff_member_id: r for r in await queries.requests(ctx, RequestFilter())}
        daily = {
            m: [d for d in expected[asha.member] + [SUNDAY] if (await on_leave(ctx, [m], d))]
            for m in expected
        }
        month = {
            m: [
                item.day
                for item in await queries.leave_days(
                    ctx,
                    DayFilter(first=date(2026, 10, 1), last=date(2026, 10, 31), staff_member_id=m),
                )
            ]
            for m in expected
        }
        pay = await pay_leave(ctx, list(expected), date(2026, 10, 10), date(2026, 11, 30))
    for member, days in expected.items():
        assert rows[member].days == rows[member].unpaid_days == len(days)
        assert sorted(daily[member]) == days
        assert month[member] == days
        mine = [i for i in pay if i.staff_member_id == member]
        assert [i.day for i in mine] == [d for d in days if d >= date(2026, 10, 10)]
        assert all(i.unpaid == 1 for i in mine)


async def test_days_beyond_the_balance_are_recorded_as_unpaid_at_approval(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    kinds = await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.change_type(ctx, kinds["short"].id, TypeUpdate(days_per_year=D(2)))
    found = await preview(company_engine, tenant, asha, kinds["short"], MONDAY, last=FRIDAY)
    assert (found.days, found.available, found.unpaid_days, found.remaining) == (
        D(5),
        D(1),
        D(4),
        D(0),
    )
    request = await ask(company_engine, tenant, asha, kinds["short"], MONDAY, last=FRIDAY)
    await decide(company_engine, tenant, who(world, "lead"), request)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert (row.days, row.unpaid_days) == (D(5), D(4))
    left = await balance(company_engine, tenant, asha, asha, "short")
    assert (left.taken, left.left) == (D(1), D(0))


async def test_the_preview_equals_what_the_request_stores(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    kinds = await type_ids(company_engine, tenant, admin)
    await holiday(company_engine, tenant, date(2026, 10, 7))
    shown = await preview(company_engine, tenant, asha, kinds["paid"], MONDAY, last=FRIDAY)
    assert shown.allowed
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, last=FRIDAY)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
        after = await queries.balances(ctx, asha.member)
    assert row.id == request
    assert row.days == shown.days == D(4)
    assert row.short_notice == shown.short_notice
    pending = next(b for b in after.balances if b.code == "paid")
    assert shown.available is not None
    assert shown.remaining is not None
    assert pending.left == shown.available - shown.days
    assert shown.available - shown.days == shown.remaining - shown.unpaid_days
    await decide(company_engine, tenant, who(world, "lead"), request)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (decided,) = await queries.requests(ctx, RequestFilter())
    assert decided.unpaid_days == shown.unpaid_days


async def test_the_preview_reports_the_same_refusals_the_command_raises(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    found = await preview(company_engine, tenant, asha, kinds["sick"], MONDAY, last=WEDNESDAY)
    assert [p.code for p in found.problems] == ["leave.document_required"]
    with pytest.raises(Invalid) as refused:
        await ask(company_engine, tenant, asha, kinds["sick"], MONDAY, last=WEDNESDAY)
    assert refused.value.code == "leave.document_required"
    assert await ask(
        company_engine, tenant, asha, kinds["sick"], MONDAY, last=WEDNESDAY, document_ref="note.pdf"
    )


async def test_short_notice_and_long_requests_are_flagged_but_allowed(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    found = await preview(
        company_engine, tenant, asha, kinds["paid"], date(2026, 10, 2), last=date(2026, 10, 20)
    )
    assert found.short_notice
    assert found.too_long
    assert found.allowed


async def test_approval_is_scoped_to_the_department_and_never_to_oneself(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, other_lead, asha = (who(world, k) for k in ("admin", "lead", "other_lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    own_lead = await ask(company_engine, tenant, lead, kinds["paid"], MONDAY)
    with pytest.raises(Forbidden) as self_approval:
        await decide(company_engine, tenant, lead, own_lead)
    assert self_approval.value.code == "permissions.own_request"
    own_admin = await ask(company_engine, tenant, admin, kinds["paid"], MONDAY)
    with pytest.raises(Forbidden) as admin_self:
        await decide(company_engine, tenant, admin, own_admin)
    assert admin_self.value.code == "permissions.own_request"
    await decide(company_engine, tenant, admin, own_lead)
    request = await ask(company_engine, tenant, asha, kinds["paid"], TUESDAY)
    with pytest.raises(Forbidden) as outside:
        await decide(company_engine, tenant, other_lead, request)
    assert outside.value.code == "leave.other_department"
    with pytest.raises(Forbidden) as plain:
        await decide(company_engine, tenant, who(world, "ben"), request)
    assert plain.value.code == "permissions.missing"
    async with transaction(company_engine, at(tenant, lead), read_only=True) as ctx:
        seen = await queries.requests(ctx, RequestFilter(pending=True))
    assert [(r.id, r.can_decide) for r in seen if r.staff_member_id == asha.member] == [
        (request, True)
    ]
    assert all(not r.can_decide for r in seen if r.staff_member_id == lead.member)
    await decide(company_engine, tenant, lead, request)
    with pytest.raises(Conflict) as again:
        await decide(company_engine, tenant, lead, request, "declined")
    assert again.value.code == "leave.already_decided"


async def test_a_decline_keeps_the_balance_and_the_cancel_rules_hold(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha, ben = (who(world, k) for k in ("admin", "lead", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    declined = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    await decide(company_engine, tenant, lead, declined, "declined")
    assert (await balance(company_engine, tenant, asha, asha, "paid")).left == D("19.50")
    kept = await ask(company_engine, tenant, asha, kinds["paid"], TUESDAY)
    await decide(company_engine, tenant, lead, kept)
    async with transaction(company_engine, at(tenant, ben)) as ctx:
        with pytest.raises(NotFound) as stranger:
            await service.cancel_request(ctx, kept)
    assert stranger.value.code == "leave.request_not_found"
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await service.cancel_request(ctx, kept)
    assert (await balance(company_engine, tenant, asha, asha, "paid")).left == D("19.50")
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Conflict) as closed:
            await service.cancel_request(ctx, kept)
    assert closed.value.code == "leave.closed"
    started = await ask(
        company_engine, tenant, asha, kinds["paid"], date(2026, 9, 30), last=date(2026, 10, 2)
    )
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Conflict) as late:
            await service.cancel_request(ctx, started)
    assert late.value.code == "leave.started"


async def test_a_lead_can_cancel_for_their_department(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        await service.cancel_request(ctx, request)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert row.status == "cancelled"


async def test_cover_in_ask_mode_needs_a_reason_and_warn_mode_does_not(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha, ben = (who(world, k) for k in ("admin", "lead", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    await cover(company_engine, tenant, admin, dept(world, "search"), (3, "ask_reason"))
    found = await preview(company_engine, tenant, asha, kinds["paid"], MONDAY)
    assert found.needs_cover_reason
    assert found.cover[0].short
    assert (found.cover[0].team, found.cover[0].left) == (3, D(2))
    with pytest.raises(Invalid) as refused:
        await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    assert refused.value.code == "leave.cover_reason_required"
    assert await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, cover_reason="Ben covers")
    await cover(company_engine, tenant, admin, dept(world, "search"), (3, "warn"))
    assert await ask(company_engine, tenant, ben, kinds["paid"], MONDAY)
    other = await preview(company_engine, tenant, lead, kinds["paid"], MONDAY)
    assert other.cover[0].short
    assert other.cover[0].others
    assert other.allowed


async def test_block_mode_refuses_the_request_and_the_approval(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha, ben = (who(world, k) for k in ("admin", "lead", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    await cover(company_engine, tenant, admin, dept(world, "search"), (2, "warn"))
    first = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    second = await ask(company_engine, tenant, ben, kinds["paid"], MONDAY)
    await cover(company_engine, tenant, admin, dept(world, "search"), (2, "block"))
    await decide(company_engine, tenant, lead, first)
    with pytest.raises(Conflict) as blocked:
        await decide(company_engine, tenant, lead, second)
    assert blocked.value.code == "leave.cover_short"
    with pytest.raises(Conflict) as filing:
        await ask(company_engine, tenant, who(world, "lead"), kinds["paid"], MONDAY)
    assert filing.value.code == "leave.cover_short"
    async with transaction(company_engine, at(tenant, ben), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert row.status == "waiting"
    await ask(company_engine, tenant, ben, kinds["paid"], TUESDAY)


@pytest.mark.concurrency
async def test_two_approvals_racing_cannot_both_pass_the_minimum_cover(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha, ben = (who(world, k) for k in ("admin", "lead", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    await cover(company_engine, tenant, admin, dept(world, "search"), (2, "warn"))
    first = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    second = await ask(company_engine, tenant, ben, kinds["paid"], MONDAY)
    await cover(company_engine, tenant, admin, dept(world, "search"), (2, "block"))
    barrier = asyncio.Barrier(2)

    async def approve(request: UUID) -> str:
        try:
            async with transaction(company_engine, at(tenant, lead)) as ctx:
                await barrier.wait()
                await service.decide_request(ctx, request, DecisionCreate(decision="approved"))
        except Conflict as refused:
            return refused.code
        return "approved"

    outcomes = await asyncio.gather(approve(first), approve(second))
    assert sorted(outcomes) == ["approved", "leave.cover_short"]
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        rows = await ctx.db.scalars(
            select(LeaveRequest.status).where(LeaveRequest.starts_on == MONDAY)
        )
        assert sorted(s.value for s in rows) == ["approved", "waiting"]


@pytest.mark.concurrency
async def test_two_people_filing_at_once_in_block_mode_cannot_both_pass(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha, ben = (who(world, k) for k in ("admin", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    await cover(company_engine, tenant, admin, dept(world, "search"), (2, "block"))
    barrier = asyncio.Barrier(2)

    async def file(person: Someone) -> str:
        try:
            async with transaction(company_engine, at(tenant, person)) as ctx:
                await barrier.wait()
                await service.create_request(
                    ctx,
                    RequestCreate(
                        leave_type_id=kinds["paid"].id,
                        starts_on=MONDAY,
                        ends_on=MONDAY,
                        reason="Trip",
                    ),
                )
        except Conflict as refused:
            return refused.code
        return "filed"

    outcomes = await asyncio.gather(file(asha), file(ben))
    assert sorted(outcomes) == ["filed", "leave.cover_short"]


async def test_approved_leave_makes_a_person_unavailable_and_queues_replacement(
    company_engine: AsyncEngine, tenant: UUID, world: World, owner: Engine
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    await roster(company_engine, tenant, admin, asha, day)
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        assert (await leave_available_on(ctx, [asha.member], MONDAY)) == {asha.member: True}
    await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        assert (await leave_available_on(ctx, [asha.member], MONDAY)) == {asha.member: False}
        assert (await leave_available_on(ctx, [asha.member], TUESDAY)) == {asha.member: True}
        assert (await available_on(ctx, [asha.member], MONDAY)) == {asha.member: True}
    half = await ask(company_engine, tenant, asha, kinds["paid"], TUESDAY, half_day="first")
    await decide(company_engine, tenant, lead, half)
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        assert (await leave_available_on(ctx, [asha.member], TUESDAY)) == {asha.member: True}


async def test_approval_and_cancellation_defer_the_replacement_job_when_it_exists(
    company_engine: AsyncEngine,
    tenant: UUID,
    world: World,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    calls: list[tuple[str, dict[str, object]]] = []

    async def record(ctx: RequestContext, name: str, **facts: Any) -> None:
        calls.append((name, facts))

    monkeypatch.setattr(service, "defer", record)
    monkeypatch.setitem(jobs.app.tasks, service.JOB, object())
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, last=TUESDAY)
    await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await service.cancel_request(ctx, request)
    assert [(n, f["staff_id"], f["from_date"], f["to_date"]) for n, f in calls] == [
        (service.JOB, asha.member, MONDAY, TUESDAY)
    ] * 2


async def test_without_the_replacement_job_nothing_is_queued_and_nothing_fails(
    company_engine: AsyncEngine, tenant: UUID, world: World, monkeypatch: pytest.MonkeyPatch
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    monkeypatch.delitem(jobs.app.tasks, service.JOB, raising=False)
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    await decide(company_engine, tenant, lead, request)


async def test_comp_offs_are_earned_from_rest_day_work_and_spent_by_requests(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    await roster(company_engine, tenant, admin, asha, day)
    worked_on = date(2026, 9, 27)
    await punch_at(company_engine, tenant, asha, moment(worked_on, 10), "in")
    await punch_at(company_engine, tenant, asha, moment(worked_on, 19), "out")
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        eligible = await queries.comp_off_eligible(ctx)
    assert [(e.work_on, e.kind, e.worked_minutes, e.days) for e in eligible] == [
        (worked_on, "rest_day", 540, D(1))
    ]
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        claimed = await service.claim_comp_off(ctx, CompClaim(work_on=worked_on))
    claim = claimed.id
    assert (claimed.status, claimed.days, claimed.can_decide) == ("waiting", D(1), False)
    assert (await balance(company_engine, tenant, asha, asha, "comp_off")).left == D(0)
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Conflict) as twice:
            await service.claim_comp_off(ctx, CompClaim(work_on=worked_on))
    assert twice.value.code == "leave.comp_claimed"
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Forbidden):
            await service.decide_comp_off(ctx, claim, DecisionCreate(decision="approved"))
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        await service.decide_comp_off(ctx, claim, DecisionCreate(decision="approved"))
    earned = await balance(company_engine, tenant, asha, asha, "comp_off")
    assert (earned.earned, earned.left) == (D(1), D(1))
    request = await ask(company_engine, tenant, asha, kinds["comp_off"], MONDAY)
    spent = await balance(company_engine, tenant, asha, asha, "comp_off")
    assert (spent.pending, spent.left) == (D(1), D(0))
    over = await preview(company_engine, tenant, asha, kinds["comp_off"], TUESDAY)
    assert (over.unpaid_days, over.remaining) == (D(1), D(0))
    await decide(company_engine, tenant, lead, request)
    assert (await balance(company_engine, tenant, asha, asha, "comp_off")).taken == D(1)


async def test_comp_offs_come_from_holidays_and_approved_overtime_and_lapse(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 360))
    await roster(company_engine, tenant, admin, asha, day)
    overtime_on = date(2026, 9, 29)
    await punch_at(company_engine, tenant, asha, moment(overtime_on, 9, 30), "in")
    await punch_at(company_engine, tenant, asha, moment(overtime_on, 19), "out")
    holiday_on = date(2026, 9, 30)
    await holiday(company_engine, tenant, holiday_on)
    await punch_at(company_engine, tenant, asha, moment(holiday_on, 10), "in")
    await punch_at(company_engine, tenant, asha, moment(holiday_on, 15), "out")
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        claim = await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=overtime_on, minutes=210, reason="Rush")
        )
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        before = await queries.comp_off_eligible(ctx)
    assert [(e.work_on, e.kind, e.days) for e in before] == [(holiday_on, "holiday", D("0.5"))]
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        await attendance.decide_overtime(ctx, claim.id, AttendanceDecision(decision="approved"))
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        after = await queries.comp_off_eligible(ctx)
    assert [(e.work_on, e.kind) for e in after] == [(holiday_on, "holiday")]
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        made = await service.claim_comp_off(ctx, CompClaim(work_on=holiday_on))
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        await service.decide_comp_off(ctx, made.id, DecisionCreate(decision="approved"))
    later = NOW + timedelta(days=70)
    async with transaction(company_engine, at(tenant, asha, later), read_only=True) as ctx:
        lapsed = await queries.balances(ctx, asha.member)
    comp = next(b for b in lapsed.balances if b.code == "comp_off")
    assert (comp.earned, comp.expired, comp.left) == (D("0.5"), D("0.5"), D(0))


async def test_a_short_rest_day_visit_earns_nothing(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    await type_ids(company_engine, tenant, admin)
    worked_on = date(2026, 9, 27)
    await punch_at(company_engine, tenant, asha, moment(worked_on, 10), "in")
    await punch_at(company_engine, tenant, asha, moment(worked_on, 12), "out")
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Invalid) as short:
            await service.claim_comp_off(ctx, CompClaim(work_on=worked_on))
    assert short.value.code == "leave.comp_too_short"
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Invalid) as none:
            await service.claim_comp_off(ctx, CompClaim(work_on=date(2026, 9, 28)))
    assert none.value.code == "leave.comp_not_earned"


async def test_repeated_mondays_and_fridays_are_flagged_for_the_team(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha, ben = (who(world, k) for k in ("admin", "lead", "asha", "ben"))
    kinds = await type_ids(company_engine, tenant, admin)
    await set_policy(company_engine, tenant, admin, backdate_days=366)
    for day in (date(2026, 8, 3), date(2026, 8, 14), date(2026, 9, 14)):
        request = await ask(company_engine, tenant, asha, kinds["paid"], day)
        await decide(company_engine, tenant, lead, request)
    request = await ask(company_engine, tenant, ben, kinds["paid"], date(2026, 9, 2))
    await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, lead), read_only=True) as ctx:
        found = await queries.patterns(ctx)
    assert [(p.staff_member_id, p.total, p.mondays, p.fridays, p.flagged) for p in found] == [
        (asha.member, 3, 2, 1, True)
    ]
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        with pytest.raises(Forbidden):
            await queries.patterns(ctx)


async def test_visibility_is_own_for_staff_department_for_leads_and_all_for_admins(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, other_lead, asha, cara = (
        who(world, k) for k in ("admin", "lead", "other_lead", "asha", "cara")
    )
    kinds = await type_ids(company_engine, tenant, admin)
    mine = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    theirs = await ask(company_engine, tenant, cara, kinds["paid"], MONDAY)

    async def listed(person: Someone) -> set[UUID]:
        async with transaction(company_engine, at(tenant, person), read_only=True) as ctx:
            return {r.id for r in await queries.requests(ctx, RequestFilter())}

    assert await listed(asha) == {mine}
    assert await listed(lead) == {mine}
    assert await listed(other_lead) == {theirs}
    assert await listed(admin) == {mine, theirs}
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        with pytest.raises(Forbidden):
            await queries.requests(ctx, RequestFilter(staff_member_id=cara.member))
        with pytest.raises(Forbidden):
            await queries.balances(ctx, cara.member)
    async with transaction(company_engine, at(tenant, lead), read_only=True) as ctx:
        with pytest.raises(Forbidden):
            await queries.balances(ctx, cara.member)
        calendar = await queries.calendar(ctx, RangeFilter(first=MONDAY, last=MONDAY))
    assert [e.request_id for e in calendar.entries] == [mine]


async def test_types_are_managed_by_leave_manage_and_used_types_stay_in_history(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    body = TypeCreate(code="study", name="Study leave")
    for person in (lead, asha):
        async with transaction(company_engine, at(tenant, person)) as ctx:
            with pytest.raises(Forbidden):
                await service.create_type(ctx, body)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        made = await service.create_type(ctx, body)
        assert not made.in_use
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        with pytest.raises(Conflict) as duplicate:
            await service.create_type(ctx, body)
    assert duplicate.value.code == "leave.type_exists"
    await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        listed = {t.code: t.in_use for t in await queries.types(ctx)}
    assert listed["paid"]
    assert not listed["study"]
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.retire_type(ctx, kinds["paid"].id)
    with pytest.raises(Exception, match="no such kind"):
        await ask(company_engine, tenant, asha, kinds["paid"], TUESDAY)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert row.type_name == "Paid leave"


async def test_a_second_compensatory_type_is_refused(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin = who(world, "admin")
    await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        with pytest.raises(Conflict):
            await service.create_type(
                ctx, TypeCreate(code="comp2", name="Comp two", is_comp_off=True)
            )


async def test_the_policy_is_saved_whole_with_a_version(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin = who(world, "admin")
    first = await set_policy(company_engine, tenant, admin, notice_days=5)
    assert (first.version, first.notice_days) == (1, 5)
    second = await set_policy(company_engine, tenant, admin, notice_days=6, cover_mode="block")
    assert (second.version, second.cover_mode) == (2, "block")
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        with pytest.raises(Conflict) as stale:
            await service.change_policy(ctx, policy_body(first, notice_days=1))
    assert stale.value.code == "leave.policy_stale"
    async with transaction(company_engine, at(tenant, who(world, "lead"))) as ctx:
        with pytest.raises(Forbidden):
            await service.change_policy(ctx, policy_body(second, notice_days=1))


async def test_a_second_company_sees_none_of_it(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    kinds = await type_ids(company_engine, tenant, admin)
    await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    elsewhere = await provision(company_engine)
    stranger = await hire(company_engine, elsewhere, BuiltinRole.ADMIN)
    async with transaction(company_engine, at(elsewhere, stranger), read_only=True) as ctx:
        assert await queries.types(ctx) == []
        assert await queries.requests(ctx, RequestFilter()) == []
        assert (await queries.policy(ctx)).version == 0
        calendar = await queries.calendar(ctx, RangeFilter(first=MONDAY, last=MONDAY))
        assert calendar.entries == []
    async with transaction(company_engine, at(elsewhere, stranger)) as ctx:
        with pytest.raises(Exception, match="no such"):
            await service.decide_request(ctx, UUID(int=1), DecisionCreate(decision="approved"))
    async with transaction(company_engine, at(elsewhere, stranger), read_only=True) as ctx:
        assert await ctx.db.scalar(select(LeaveRequest.id)) is None


async def test_every_leave_capability_is_checked(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    asha = who(world, "asha")
    bare = replace(at(tenant, asha), capabilities=frozenset())
    async with transaction(company_engine, bare, read_only=True) as ctx:
        for call in (
            queries.types(ctx),
            queries.policy(ctx),
            queries.balances(ctx),
            queries.comp_offs(ctx, CompOffFilter()),
            queries.comp_off_eligible(ctx),
            queries.patterns(ctx),
            queries.cover_rule_list(ctx),
        ):
            with pytest.raises(Forbidden):
                await call
    async with transaction(company_engine, bare) as ctx:
        for call in (
            service.cancel_request(ctx, UUID(int=1)),
            service.decide_request(ctx, UUID(int=1), DecisionCreate(decision="approved")),
            service.claim_comp_off(ctx, CompClaim(work_on=TODAY)),
        ):
            with pytest.raises(Forbidden):
                await call


async def test_unpaid_days_follow_the_leave_dates_not_the_approval_date(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    await set_policy(company_engine, tenant, admin, year_start_month=1)
    kinds = await type_ids(company_engine, tenant, admin)
    december = date(2026, 12, 14)
    far = await ask(company_engine, tenant, asha, kinds["short"], december, last=date(2026, 12, 22))
    await decide(company_engine, tenant, lead, far)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert (row.days, row.unpaid_days) == (D(8), D(0))


async def test_approving_a_later_request_first_does_not_make_the_earlier_one_unpaid(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    await set_policy(company_engine, tenant, admin, year_start_month=1)
    kinds = await type_ids(company_engine, tenant, admin)
    later = await ask(
        company_engine, tenant, asha, kinds["short"], date(2026, 12, 14), last=date(2026, 12, 18)
    )
    sooner = await ask(
        company_engine, tenant, asha, kinds["short"], date(2026, 10, 12), last=date(2026, 10, 16)
    )
    await decide(company_engine, tenant, lead, later)
    await decide(company_engine, tenant, lead, sooner)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        rows = {r.id: r for r in await queries.requests(ctx, RequestFilter())}
        owed = await queries.pay_leave(ctx, [asha.member], date(2026, 10, 1), date(2026, 12, 31))
    assert rows[sooner].unpaid_days == D(0)
    assert rows[later].unpaid_days == D(2)
    assert sum((item.unpaid for item in owed), D(0)) == D(2)
    assert {item.day for item in owed if item.unpaid > 0} <= {
        date(2026, 12, 14) + timedelta(days=n) for n in range(5)
    }


async def test_cancelling_an_earlier_approval_frees_balance_for_a_later_one(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    await set_policy(company_engine, tenant, admin, year_start_month=1)
    kinds = await type_ids(company_engine, tenant, admin)
    sooner = await ask(
        company_engine, tenant, asha, kinds["short"], date(2026, 10, 12), last=date(2026, 10, 16)
    )
    later = await ask(
        company_engine, tenant, asha, kinds["short"], date(2026, 12, 14), last=date(2026, 12, 18)
    )
    await decide(company_engine, tenant, lead, sooner)
    await decide(company_engine, tenant, lead, later)
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await service.cancel_request(ctx, sooner)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        rows = {r.id: r for r in await queries.requests(ctx, RequestFilter())}
    assert rows[later].unpaid_days == D(0)


async def test_comp_off_grants_that_expire_before_the_leave_date_do_not_count(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    await roster(company_engine, tenant, admin, asha, day)
    worked_on = date(2026, 9, 27)
    await punch_at(company_engine, tenant, asha, moment(worked_on, 10), "in")
    await punch_at(company_engine, tenant, asha, moment(worked_on, 19), "out")
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        claim = await service.claim_comp_off(ctx, CompClaim(work_on=worked_on))
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        await service.decide_comp_off(ctx, claim.id, DecisionCreate(decision="approved"))
    inside = await preview(company_engine, tenant, asha, kinds["comp_off"], date(2026, 11, 2))
    outside = await preview(company_engine, tenant, asha, kinds["comp_off"], date(2026, 12, 14))
    assert (inside.available, inside.unpaid_days) == (D(1), D(0))
    assert (outside.available, outside.unpaid_days) == (D(0), D(1))
    request = await ask(company_engine, tenant, asha, kinds["comp_off"], date(2026, 12, 14))
    await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert row.unpaid_days == D(1)


async def test_a_day_claimed_as_overtime_pay_cannot_also_be_claimed_as_comp_off(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 360))
    await roster(company_engine, tenant, admin, asha, day)
    worked_on = date(2026, 9, 29)
    await punch_at(company_engine, tenant, asha, moment(worked_on, 9, 30), "in")
    await punch_at(company_engine, tenant, asha, moment(worked_on, 19), "out")
    holiday_on = date(2026, 9, 30)
    await holiday(company_engine, tenant, holiday_on)
    await punch_at(company_engine, tenant, asha, moment(holiday_on, 10), "in")
    await punch_at(company_engine, tenant, asha, moment(holiday_on, 19), "out")
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=holiday_on, minutes=180, reason="Rush")
        )
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        with pytest.raises(Conflict) as both:
            await service.claim_comp_off(ctx, CompClaim(work_on=holiday_on))
    assert both.value.code == "leave.comp_overtime_claimed"


async def worked_holiday(engine: AsyncEngine, tenant: UUID, world: World) -> date:
    admin, asha = who(world, "admin"), who(world, "asha")
    await type_ids(engine, tenant, admin)
    day = await shift(engine, tenant, admin, ("india", "09:30", 360))
    await roster(engine, tenant, admin, asha, day)
    holiday_on = date(2026, 9, 30)
    await holiday(engine, tenant, holiday_on)
    await punch_at(engine, tenant, asha, moment(holiday_on, 10), "in")
    await punch_at(engine, tenant, asha, moment(holiday_on, 19), "out")
    return holiday_on


async def test_a_comp_off_cannot_be_approved_once_its_day_is_claimed_as_overtime(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    lead, asha = who(world, "lead"), who(world, "asha")
    holiday_on = await worked_holiday(company_engine, tenant, world)
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        comp = await service.claim_comp_off(ctx, CompClaim(work_on=holiday_on))
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=holiday_on, minutes=180, reason="Rush")
        )
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        with pytest.raises(Conflict) as both:
            await service.decide_comp_off(ctx, comp.id, DecisionCreate(decision="approved"))
    assert both.value.code == "leave.comp_overtime_claimed"
    async with transaction(company_engine, at(tenant, lead)) as ctx:
        await service.decide_comp_off(ctx, comp.id, DecisionCreate(decision="declined"))


@pytest.mark.concurrency
async def test_a_comp_off_claim_waits_for_an_overtime_claim_on_the_same_person(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    asha = who(world, "asha")
    holiday_on = await worked_holiday(company_engine, tenant, world)

    async def claim() -> str:
        try:
            async with transaction(company_engine, at(tenant, asha)) as ctx:
                await service.claim_comp_off(ctx, CompClaim(work_on=holiday_on))
        except Conflict as refused:
            return refused.code
        return "claimed"

    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=holiday_on, minutes=180, reason="Rush")
        )
        racing = asyncio.create_task(claim())
        await asyncio.sleep(0.5)
        assert not racing.done()
    assert await racing == "leave.comp_overtime_claimed"


@pytest.mark.concurrency
async def test_cancelling_waits_for_the_persons_lock_before_resequencing(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    approved = await ask(company_engine, tenant, asha, kinds["short"], MONDAY)
    await decide(company_engine, tenant, lead, approved)

    async def cancel() -> None:
        async with transaction(company_engine, at(tenant, asha)) as ctx:
            await service.cancel_request(ctx, approved)

    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await service.create_request(
            ctx,
            RequestCreate(
                leave_type_id=kinds["short"].id,
                starts_on=NEXT_MONDAY,
                ends_on=NEXT_MONDAY,
                reason="Trip",
            ),
        )
        racing = asyncio.create_task(cancel())
        await asyncio.sleep(0.5)
        assert not racing.done()
    await racing


async def test_two_half_days_on_one_date_share_the_last_half_day(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.add_adjustment(
            ctx,
            AdjustmentCreate(
                staff_member_id=asha.member,
                leave_type_id=kinds["paid"].id,
                effective_on=date(2026, 6, 1),
                days=D(-19),
                reason="Correction",
            ),
        )
    halves = [
        await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, half_day=half)
        for half in ("first", "second")
    ]
    for request in halves:
        await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        rows = await queries.requests(ctx, RequestFilter())
    assert {r.unpaid_days for r in rows} == {D(0), D("0.5")}


async def test_retiring_a_type_still_lets_its_requests_be_decided_and_cancelled(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    request = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.retire_type(ctx, kinds["paid"].id)
    await decide(company_engine, tenant, lead, request)
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        await service.cancel_request(ctx, request)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (row,) = await queries.requests(ctx, RequestFilter())
    assert row.status == "cancelled"


async def test_requests_page_newest_first_behind_a_whole_cursor(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    kinds = await type_ids(company_engine, tenant, who(world, "admin"))
    asha = who(world, "asha")
    made = [
        await ask(company_engine, tenant, asha, kinds["paid"], day)
        for day in (WEDNESDAY, MONDAY, TUESDAY)
    ]
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        first = await queries.requests(ctx, RequestFilter(limit=2))
        cursor = {"before_at": first[-1].created_at, "before_id": first[-1].id}
        rest = await queries.requests(ctx, RequestFilter(limit=2, **cursor))
    assert [r.id for r in first + rest] == made[::-1]
    with pytest.raises(ValidationError):
        RequestFilter(before_id=made[0])


async def test_comp_offs_page_by_the_day_worked(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    await type_ids(company_engine, tenant, admin)
    day_shift = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    await roster(company_engine, tenant, admin, asha, day_shift)
    days = (date(2026, 9, 27), date(2026, 9, 26))
    for day in reversed(days):
        await punch_at(company_engine, tenant, asha, moment(day, 10), "in")
        await punch_at(company_engine, tenant, asha, moment(day, 19), "out")
        async with transaction(company_engine, at(tenant, asha)) as ctx:
            await service.claim_comp_off(ctx, CompClaim(work_on=day))
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        (first,) = await queries.comp_offs(ctx, CompOffFilter(limit=1))
        cursor = {"before_work_on": first.work_on, "before_id": first.id}
        rest = await queries.comp_offs(ctx, CompOffFilter(**cursor))
    assert (first.work_on, [r.work_on for r in rest]) == (days[0], [days[1]])
    with pytest.raises(ValidationError):
        CompOffFilter(before_work_on=days[0])


async def test_the_days_read_shows_approved_leave_as_payroll_counts_it(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, lead, other_lead, asha, cara = (
        who(world, k) for k in ("admin", "lead", "other_lead", "asha", "cara")
    )
    await set_policy(company_engine, tenant, admin, year_start_month=1)
    kinds = await type_ids(company_engine, tenant, admin)
    long = await ask(
        company_engine, tenant, asha, kinds["short"], date(2026, 10, 12), last=date(2026, 10, 16)
    )
    half = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY, half_day="first")
    await ask(company_engine, tenant, asha, kinds["paid"], FRIDAY)
    theirs = await ask(company_engine, tenant, cara, kinds["paid"], MONDAY)
    await decide(company_engine, tenant, admin, long)
    await decide(company_engine, tenant, lead, half)
    await decide(company_engine, tenant, other_lead, theirs)
    window = DayFilter(first=date(2026, 10, 1), last=date(2026, 10, 31))

    async def days(person: Someone, wanted: DayFilter = window) -> list[tuple[UUID, date, D, D]]:
        async with transaction(company_engine, at(tenant, person), read_only=True) as ctx:
            found = await queries.leave_days(ctx, wanted)
        return [(d.staff_member_id, d.day, d.weight, d.unpaid) for d in found]

    mine = await days(asha)
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        owed = await queries.pay_leave(ctx, [asha.member], window.first, window.last)
    assert mine == [(o.staff_member_id, o.day, o.weight, o.unpaid) for o in owed]
    assert (asha.member, MONDAY, D("0.5"), D(0)) in mine
    assert FRIDAY not in {day for _, day, _, _ in mine}
    assert len(mine) == 6
    assert {m for m, *_ in await days(lead)} == {asha.member}
    assert {m for m, *_ in await days(other_lead)} == {cara.member}
    assert {m for m, *_ in await days(admin)} == {asha.member, cara.member}
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        with pytest.raises(Forbidden):
            await queries.leave_days(
                ctx, window.model_copy(update={"staff_member_id": cara.member})
            )
        [named] = await queries.leave_days(
            ctx, DayFilter(first=MONDAY, last=MONDAY, staff_member_id=asha.member)
        )
    assert (named.type_name, named.leave_type_id) == ("Paid leave", kinds["paid"].id)
    async with transaction(company_engine, at(tenant, lead), read_only=True) as ctx:
        with pytest.raises(Forbidden):
            await queries.leave_days(
                ctx, window.model_copy(update={"staff_member_id": cara.member})
            )
        away = await on_leave(ctx, [asha.member, cara.member], MONDAY)
    assert away == {asha.member: D("0.5"), cara.member: D(1)}


async def test_leaving_cancels_leave_after_the_last_day_and_running_twice_changes_nothing(
    company_engine: AsyncEngine,
    tenant: UUID,
    world: World,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    admin, lead, asha = (who(world, k) for k in ("admin", "lead", "asha"))
    kinds = await type_ids(company_engine, tenant, admin)
    day = await shift(company_engine, tenant, admin, ("india", "09:30", 540))
    await roster(company_engine, tenant, admin, asha, day)
    before = await ask(company_engine, tenant, asha, kinds["paid"], MONDAY)
    after = await ask(company_engine, tenant, asha, kinds["paid"], NEXT_MONDAY)
    waiting = await ask(company_engine, tenant, asha, kinds["short"], date(2026, 10, 14))
    for request in (before, after):
        await decide(company_engine, tenant, lead, request)
    await punch_at(company_engine, tenant, asha, moment(date(2026, 9, 27), 10), "in")
    await punch_at(company_engine, tenant, asha, moment(date(2026, 9, 27), 19), "out")
    async with transaction(company_engine, at(tenant, asha)) as ctx:
        comp = await service.claim_comp_off(
            ctx, CompClaim(work_on=date(2026, 9, 27), reason="Sunday filing")
        )
    queued: list[dict[str, object]] = []

    async def record(ctx: RequestContext, name: str, **facts: Any) -> None:
        queued.append({"name": name, **facts})

    monkeypatch.setattr("titlecrm.modules.leave.jobs.defer", record)
    system = RequestContext(
        scope=Scope.TENANT, actor=SystemActor(CANCEL_AFTER_LEAVING), tenant_id=tenant
    )
    with owner.begin() as db:
        db.execute(
            text("UPDATE staff_members SET employment_status = 'left', left_on = :d WHERE id = :m"),
            {"d": FRIDAY, "m": asha.member},
        )
    for _ in range(2):
        await cancel_after_leaving(jobs.Work(system, company_engine), staff_id=asha.member)
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT id, status FROM leave_requests WHERE staff_member_id = :m"),
            {"m": asha.member},
        ).all()
        statuses = {row[0]: row[1] for row in rows}
        comp_status = db.execute(
            text("SELECT status, decision_note FROM leave_comp_offs WHERE id = :c"),
            {"c": comp.id},
        ).one()
    assert statuses == {before: "approved", after: "cancelled", waiting: "cancelled"}
    assert tuple(comp_status) == ("declined", "Left the company.")
    assert queued == [
        {
            "name": service.JOB,
            "staff_id": asha.member,
            "from_date": NEXT_MONDAY,
            "to_date": NEXT_MONDAY,
        }
    ]
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        assert await on_leave(ctx, [asha.member], NEXT_MONDAY) == {}
        assert await on_leave(ctx, [asha.member], MONDAY) == {asha.member: D(1)}


async def test_the_monthly_days_set_the_casual_quota_and_a_person_can_override_them(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha, ben = who(world, "admin"), who(world, "asha"), who(world, "ben")
    kinds = await type_ids(company_engine, tenant, admin)
    await set_policy(company_engine, tenant, admin, days_per_month="1")
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        assert (await queries.policy(ctx)).days_per_month == D(1)
        paid = next(t for t in await queries.types(ctx) if t.code == "casual")
    assert paid.days_per_year == D(12)
    assert (await balance(company_engine, tenant, asha, asha, "casual")).earned == D(10)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.set_allowance(
            ctx, AllowanceSet(staff_member_id=asha.member, days_per_month=D("2.5"))
        )
    assert (await balance(company_engine, tenant, asha, asha, "casual")).earned == D("11.5")
    assert (await balance(company_engine, tenant, ben, ben, "casual")).earned == D(10)
    async with transaction(company_engine, at(tenant, asha), read_only=True) as ctx:
        shown = await queries.balances(ctx)
    assert (shown.days_per_month, shown.days_per_month_override) == (D("2.5"), D("2.5"))
    async with transaction(company_engine, at(tenant, ben), read_only=True) as ctx:
        shown = await queries.balances(ctx)
    assert (shown.days_per_month, shown.days_per_month_override) == (D(1), None)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.set_allowance(
            ctx, AllowanceSet(staff_member_id=asha.member, days_per_month=None)
        )
    assert (await balance(company_engine, tenant, asha, asha, "casual")).earned == D(10)
    assert kinds["casual"].id == paid.id


async def test_a_change_applies_from_the_month_it_is_made(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin, asha = who(world, "admin"), who(world, "asha")
    await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin, moment(date(2020, 1, 1), 10))) as ctx:
        current = await queries.policy(ctx)
        await service.change_policy(ctx, policy_body(current, days_per_month="1"))
    december = moment(date(2026, 12, 15), 10)
    async with transaction(company_engine, at(tenant, admin, december), read_only=True) as ctx:
        current = await queries.policy(ctx)
    async with transaction(company_engine, at(tenant, admin, december)) as ctx:
        await service.change_policy(ctx, policy_body(current, days_per_month="2"))
        await service.set_allowance(
            ctx, AllowanceSet(staff_member_id=asha.member, days_per_month=D(3))
        )
    async with transaction(company_engine, at(tenant, asha, december), read_only=True) as ctx:
        found = await queries.balances(ctx)
    assert next(b for b in found.balances if b.code == "casual").earned == D(11)
    async with transaction(
        company_engine, at(tenant, asha, moment(date(2026, 11, 20), 10)), read_only=True
    ) as ctx:
        before = await queries.balances(ctx)
    assert next(b for b in before.balances if b.code == "casual").earned == D(8)


async def test_installing_defaults_flags_casual_only_when_no_other_kind_earns_monthly(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin = who(world, "admin")
    paid = TypeCreate(code="paid", name="Paid leave", days_per_year=D(18), accrual="monthly")
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        made = await service.create_type(ctx, paid)
        await ctx.db.execute(
            update(LeaveType).where(LeaveType.id == made.id).values(earns_monthly_days=True)
        )
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        (casual,) = await service.install_default_types(ctx)
    assert (casual.code, casual.earns_monthly_days, casual.days_per_year) == ("casual", False, 12)
    other = await provision(company_engine)
    stranger = await hire(company_engine, other, BuiltinRole.ADMIN)
    async with transaction(company_engine, at(other, stranger)) as ctx:
        (fresh,) = await service.install_default_types(ctx)
    assert (fresh.code, fresh.earns_monthly_days, fresh.days_per_year) == ("casual", True, 12)
    assert (casual.encashable, fresh.encashable) == (False, False)


async def test_the_kind_that_earns_the_monthly_figure_cannot_be_retired(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin = who(world, "admin")
    kinds = await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        with pytest.raises(Invalid) as refused:
            await service.retire_type(ctx, kinds["casual"].id)
    assert refused.value.code == "leave.type_earns_monthly_days"


async def test_the_casual_yearly_quota_follows_the_monthly_figure_and_cannot_be_edited(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin = who(world, "admin")
    kinds = await type_ids(company_engine, tenant, admin)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        with pytest.raises(Invalid) as refused:
            await service.change_type(ctx, kinds["casual"].id, TypeUpdate(days_per_year=D(24)))
    assert refused.value.code == "leave.type_quota_follows_policy"
    assert "Leave days per month" in refused.value.detail
    await set_policy(company_engine, tenant, admin, days_per_month="2")
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        casual = next(t for t in await queries.types(ctx) if t.code == "casual")
        paid = next(t for t in await queries.types(ctx) if t.code == "paid")
    assert (casual.days_per_year, paid.days_per_year) == (D(24), D(18))


async def test_the_monthly_days_come_in_half_steps_and_only_admins_set_them(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    asha, lead = who(world, "asha"), who(world, "lead")
    with pytest.raises(ValidationError):
        AllowanceSet(staff_member_id=asha.member, days_per_month=D("1.3"))
    with pytest.raises(ValidationError):
        AllowanceSet(staff_member_id=asha.member, days_per_month=D(31))
    for viewer in (asha, lead):
        async with transaction(company_engine, at(tenant, viewer)) as ctx:
            with pytest.raises(Forbidden) as refused:
                await service.set_allowance(
                    ctx, AllowanceSet(staff_member_id=asha.member, days_per_month=D(2))
                )
        assert "leave.manage" in refused.value.detail
    async with transaction(company_engine, at(tenant, who(world, "admin")), read_only=True) as ctx:
        assert (await queries.policy(ctx)).days_per_month == D(1)


async def test_a_stale_policy_save_is_refused_and_a_type_made_monthly_follows_the_figure(
    company_engine: AsyncEngine, tenant: UUID, world: World
) -> None:
    admin = who(world, "admin")
    kinds = await type_ids(company_engine, tenant, admin)
    first = await set_policy(company_engine, tenant, admin, days_per_month="2")
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        with pytest.raises(Conflict) as stale:
            await service.change_policy(ctx, policy_body(first, version=0, days_per_month="3"))
    assert stale.value.code == "leave.policy_stale"
    async with transaction(company_engine, at(tenant, admin), read_only=True) as ctx:
        assert (await queries.policy(ctx)).days_per_month == D(2)
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.change_type(ctx, kinds["casual"].id, TypeUpdate(accrual="annual"))
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        await service.change_type(ctx, kinds["casual"].id, TypeUpdate(days_per_year=D(40)))
    async with transaction(company_engine, at(tenant, admin)) as ctx:
        again = await service.change_type(ctx, kinds["casual"].id, TypeUpdate(accrual="monthly"))
    assert again.days_per_year == D(24)
