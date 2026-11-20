from datetime import date
from decimal import Decimal
from typing import Any
from uuid import uuid7

import pytest

from titlecrm.modules.leave import rules
from titlecrm.modules.leave.rules import (
    Accrual,
    Adjust,
    Away,
    Book,
    CoverMode,
    Earned,
    HalfDay,
    PolicySpec,
    Taken,
    Team,
    Teammate,
    TypeSpec,
)

POLICY = PolicySpec()
D = Decimal
SUNDAYS = frozenset(
    date.fromordinal(n)
    for n in range(date(2025, 1, 1).toordinal(), date(2027, 1, 1).toordinal())
    if date.fromordinal(n).weekday() == 6
)


def kind(**changes: Any) -> TypeSpec:
    base: dict[str, Any] = {
        "id": uuid7(),
        "code": "paid",
        "name": "Paid",
        "paid": True,
        "half_day_allowed": True,
        "requires_document": False,
        "document_after_days": 0,
        "days_per_year": D(18),
        "accrual": Accrual.MONTHLY,
        "carry_forward_cap": D(9),
        "is_comp_off": False,
        "expires_after_days": None,
    }
    return TypeSpec(**{**base, **changes})


def inputs(**changes: Any) -> rules.RequestInputs:
    base: dict[str, Any] = {
        "kind": kind(),
        "policy": POLICY,
        "first": date(2026, 10, 12),
        "last": date(2026, 10, 12),
        "half": None,
        "today": date(2026, 10, 1),
        "off": frozenset(),
        "available": D(5),
        "cover": (),
        "has_document": False,
        "has_cover_reason": False,
    }
    return rules.RequestInputs(**{**base, **changes})


def test_the_leave_year_follows_the_start_month() -> None:
    assert rules.leave_year(date(2026, 10, 14), 4) == (date(2026, 4, 1), date(2027, 3, 31))
    assert rules.leave_year(date(2026, 2, 3), 4) == (date(2025, 4, 1), date(2026, 3, 31))
    assert rules.leave_year(date(2026, 2, 3), 1) == (date(2026, 1, 1), date(2026, 12, 31))


def test_without_a_roster_the_company_weekly_off_and_holidays_are_not_counted() -> None:
    first, last = date(2026, 10, 9), date(2026, 10, 14)
    off = rules.off_days(first, last, None, frozenset({date(2026, 10, 13)}), POLICY)
    days = rules.counted_days(first, last, off)
    assert days == (date(2026, 10, 9), date(2026, 10, 10), date(2026, 10, 12), date(2026, 10, 14))


def test_a_roster_decides_the_working_days() -> None:
    first, last = date(2026, 8, 21), date(2026, 8, 23)
    working = frozenset({date(2026, 8, 21), date(2026, 8, 22)})
    off = rules.off_days(first, last, working, frozenset(), PolicySpec(weekly_off_mask=0))
    assert rules.counted_days(first, last, off) == (date(2026, 8, 21), date(2026, 8, 22))


def test_a_half_day_on_a_working_day_takes_half() -> None:
    plan = rules.plan_request(inputs(half=HalfDay.FIRST))
    assert plan.days == D("0.5")
    assert not plan.problems


def test_monthly_accrual_grows_by_month_and_rounds_down_to_half_days() -> None:
    year = (date(2026, 4, 1), date(2027, 3, 31))
    assert rules.entitlement(kind(), date(2020, 1, 1), year, date(2026, 4, 30)) == D("1.5")
    assert rules.entitlement(kind(), date(2020, 1, 1), year, date(2026, 10, 14)) == D(10.5)
    assert rules.entitlement(kind(), date(2020, 1, 1), year, date(2027, 3, 31)) == D(18)
    assert rules.entitlement(
        kind(days_per_year=D(8)), date(2020, 1, 1), year, date(2026, 5, 1)
    ) == D(1)


def test_a_joiner_accrues_from_the_month_they_join() -> None:
    year = (date(2026, 4, 1), date(2027, 3, 31))
    assert rules.entitlement(kind(), date(2026, 9, 20), year, date(2026, 10, 14)) == D(3)
    assert rules.entitlement(kind(), date(2027, 5, 1), year, date(2026, 10, 14)) == D(0)


def test_annual_accrual_grants_the_prorated_year_up_front() -> None:
    annual = kind(accrual=Accrual.ANNUAL)
    year = (date(2026, 4, 1), date(2027, 3, 31))
    assert rules.entitlement(annual, date(2020, 1, 1), year, date(2026, 4, 1)) == D(18)
    assert rules.entitlement(annual, date(2026, 10, 3), year, date(2026, 10, 3)) == D(9)


def test_unused_days_carry_forward_up_to_the_cap() -> None:
    book = Book(date(2020, 1, 1), [Taken(date(2025, 6, 2), D(3), False)])
    found = rules.balance_for(kind(), book, 4, date(2026, 4, 2), date(2026, 4, 2))
    assert found.opening == D(9)
    assert found.earned == D("1.5")
    assert found.available == D("10.5")


def test_carry_forward_below_the_cap_is_the_remainder() -> None:
    book = Book(date(2025, 4, 1), [Taken(date(2025, 6, 2), D(14), False)])
    found = rules.balance_for(kind(), book, 4, date(2026, 4, 2), date(2026, 4, 2))
    assert found.opening == D(4)


def test_carry_forward_chains_across_years_and_never_goes_negative() -> None:
    book = Book(date(2025, 4, 1), [Taken(date(2025, 5, 1), D(30), False)])
    found = rules.balance_for(kind(), book, 4, date(2027, 4, 2), date(2027, 4, 2))
    assert found.opening == D(9)


def test_pending_days_reduce_what_is_available_but_not_taken() -> None:
    book = Book(
        date(2020, 1, 1),
        [Taken(date(2026, 7, 1), D(2), False), Taken(date(2026, 8, 3), D("0.5"), True)],
    )
    found = rules.balance_for(kind(), book, 4, date(2026, 10, 14), date(2026, 10, 14))
    assert (found.taken, found.pending) == (D(2), D("0.5"))
    assert found.available == D(9) + D("10.5") - D("2.5")


def test_adjustments_move_the_balance_and_carry_with_it() -> None:
    book = Book(
        date(2020, 1, 1), [], [Adjust(date(2026, 5, 1), D(2)), Adjust(date(2026, 6, 1), D(-1))]
    )
    found = rules.balance_for(kind(), book, 4, date(2026, 10, 14), date(2026, 10, 14))
    assert found.earned == D("10.5") + 1


def test_the_balance_is_recomputed_when_the_quota_changes() -> None:
    book = Book(date(2020, 1, 1), [])
    low = rules.balance_for(
        kind(days_per_year=D(12)), book, 4, date(2026, 10, 14), date(2026, 10, 14)
    )
    high = rules.balance_for(
        kind(days_per_year=D(24)), book, 4, date(2026, 10, 14), date(2026, 10, 14)
    )
    assert (low.earned, high.earned) == (D(7), D(14))


def test_comp_off_is_spent_from_the_soonest_expiring_grant_and_lapses() -> None:
    grants = [
        Earned(date(2026, 8, 1), D(1), date(2026, 9, 30)),
        Earned(date(2026, 9, 1), D(1), date(2026, 10, 31)),
    ]
    spent = rules.comp_balance(grants, [Taken(date(2026, 9, 10), D(1), False)], date(2026, 10, 14))
    assert spent.expired == D(0)
    assert spent.available == D(1)
    unused = rules.comp_balance(grants, [], date(2026, 10, 14))
    assert unused.expired == D(1)
    assert unused.available == D(1)


def test_comp_days_come_from_the_minutes_worked() -> None:
    assert rules.comp_days(120, POLICY) == D(0)
    assert rules.comp_days(240, POLICY) == D("0.5")
    assert rules.comp_days(479, POLICY) == D("0.5")
    assert rules.comp_days(480, POLICY) == D(1)


def test_a_half_day_counts_half_and_needs_one_day() -> None:
    plan = rules.plan_request(inputs(half=HalfDay.FIRST))
    assert plan.days == D("0.5")
    assert not plan.problems
    two = rules.plan_request(inputs(half=HalfDay.FIRST, last=date(2026, 10, 13)))
    assert [p.code for p in two.problems] == ["leave.half_day_range"]


def test_half_days_can_be_switched_off_by_policy_or_type() -> None:
    off = rules.plan_request(inputs(half=HalfDay.SECOND, policy=PolicySpec(allows_half_days=False)))
    assert [p.code for p in off.problems] == ["leave.half_day_not_allowed"]
    typed = rules.plan_request(inputs(half=HalfDay.SECOND, kind=kind(half_day_allowed=False)))
    assert [p.code for p in typed.problems] == ["leave.half_day_not_allowed"]


def test_days_beyond_the_balance_become_unpaid_and_the_preview_shows_what_remains() -> None:
    inside = rules.plan_request(
        inputs(first=date(2026, 10, 12), last=date(2026, 10, 14), available=D(5))
    )
    assert (inside.days, inside.unpaid_days, inside.remaining) == (D(3), D(0), D(2))
    over = rules.plan_request(
        inputs(first=date(2026, 10, 12), last=date(2026, 10, 16), available=D(2))
    )
    assert (over.days, over.unpaid_days, over.remaining) == (D(5), D(3), D(0))
    none = rules.plan_request(inputs(available=D(-1)))
    assert none.unpaid_days == D(1)


def test_unpaid_leave_is_unpaid_in_full_and_untracked_leave_has_no_balance() -> None:
    unpaid = rules.plan_request(
        inputs(kind=kind(paid=False, accrual=Accrual.NONE, days_per_year=D(0)), available=None)
    )
    assert (unpaid.unpaid_days, unpaid.remaining) == (D(1), None)


def test_a_range_that_is_all_weekly_off_is_refused() -> None:
    sunday = date(2026, 10, 11)
    plan = rules.plan_request(inputs(first=sunday, last=sunday, off=frozenset({sunday})))
    assert plan.days == 0
    assert [p.code for p in plan.problems] == ["leave.no_working_days"]


def test_a_request_may_not_cross_the_year_boundary() -> None:
    plan = rules.plan_request(
        inputs(first=date(2027, 3, 30), last=date(2027, 4, 2), today=date(2027, 3, 1))
    )
    assert "leave.crosses_year" in [p.code for p in plan.problems]


def test_notice_and_length_are_flagged_not_refused() -> None:
    plan = rules.plan_request(
        inputs(first=date(2026, 10, 2), last=date(2026, 10, 20), today=date(2026, 10, 1))
    )
    assert plan.short_notice
    assert plan.too_long
    assert not plan.problems


def test_a_document_is_required_beyond_the_threshold() -> None:
    sick = kind(requires_document=True, document_after_days=2)
    short = rules.plan_request(inputs(kind=sick, first=date(2026, 10, 12), last=date(2026, 10, 13)))
    assert not short.problems
    long = rules.plan_request(inputs(kind=sick, first=date(2026, 10, 12), last=date(2026, 10, 14)))
    assert [p.code for p in long.problems] == ["leave.document_required"]
    ok = rules.plan_request(
        inputs(kind=sick, first=date(2026, 10, 12), last=date(2026, 10, 14), has_document=True)
    )
    assert not ok.problems


def test_backdating_is_limited_by_policy() -> None:
    plan = rules.plan_request(inputs(first=date(2026, 8, 3), last=date(2026, 8, 3)))
    assert [p.code for p in plan.problems] == ["leave.too_far_back"]


def team(mode: CoverMode, minimum: int, size: int) -> tuple[Team, list[Teammate]]:
    members = [Teammate(uuid7(), date(2024, 1, 1)) for _ in range(size)]
    return Team(uuid7(), "Search", members, minimum, mode), members


def test_cover_counts_who_remains_on_the_worst_day() -> None:
    squad, members = team(CoverMode.BLOCK, 2, 3)
    away = [rules.Absence(members[1].id, date(2026, 10, 13), D(1))]
    found = rules.cover_for(
        squad, [date(2026, 10, 12), date(2026, 10, 13)], away, Away(members[0].id, D(1))
    )
    assert (found.team, found.off, found.left, found.short) == (3, D(2), D(1), True)
    assert found.others == (members[1].id,)


def test_half_days_count_half_against_cover() -> None:
    squad, members = team(CoverMode.WARN, 2, 3)
    found = rules.cover_for(squad, [date(2026, 10, 12)], [], Away(members[0].id, D("0.5")))
    assert (found.left, found.short) == (D("2.5"), False)


def test_people_who_have_not_yet_joined_are_not_cover() -> None:
    squad, members = team(CoverMode.BLOCK, 2, 2)
    later = Teammate(uuid7(), date(2027, 1, 1))
    wide = Team(squad.department_id, "Search", [*members, later], 2, CoverMode.BLOCK)
    found = rules.cover_for(wide, [date(2026, 10, 12)], [], Away(members[0].id, D(1)))
    assert (found.team, found.left, found.short) == (2, D(1), True)


def finding(mode: CoverMode, short: bool) -> rules.CoverFinding:
    return rules.CoverFinding(uuid7(), "Search", 3, D(2), D(1), 2, mode, short, ())


def test_block_mode_blocks_and_ask_mode_wants_a_reason() -> None:
    blocked = rules.plan_request(inputs(cover=(finding(CoverMode.BLOCK, True),)))
    assert blocked.blocked
    assert [p.code for p in blocked.problems] == ["leave.cover_short"]
    asked = rules.plan_request(inputs(cover=(finding(CoverMode.ASK_REASON, True),)))
    assert asked.needs_cover_reason
    assert [p.code for p in asked.problems] == ["leave.cover_reason_required"]
    explained = rules.plan_request(
        inputs(cover=(finding(CoverMode.ASK_REASON, True),), has_cover_reason=True)
    )
    assert not explained.problems
    warned = rules.plan_request(inputs(cover=(finding(CoverMode.WARN, True),)))
    assert not warned.problems


def test_the_approval_check_only_stops_block_mode() -> None:
    assert rules.check_approval_cover([finding(CoverMode.ASK_REASON, True)]) is None
    assert rules.check_approval_cover([finding(CoverMode.BLOCK, False)]) is None
    stopped = rules.check_approval_cover([finding(CoverMode.BLOCK, True)])
    assert stopped is not None
    assert stopped.code == "leave.cover_short"


def test_overlapping_requests_are_refused_unless_they_are_opposite_half_days() -> None:
    booked = [rules.Booked(date(2026, 10, 12), date(2026, 10, 12), HalfDay.FIRST)]
    clash = rules.check_overlap(date(2026, 10, 12), date(2026, 10, 12), HalfDay.FIRST, booked)
    assert clash is not None
    assert (
        rules.check_overlap(date(2026, 10, 12), date(2026, 10, 12), HalfDay.SECOND, booked) is None
    )
    assert rules.check_overlap(date(2026, 10, 12), date(2026, 10, 12), None, booked) is not None
    assert rules.check_overlap(date(2026, 10, 13), date(2026, 10, 13), None, booked) is None


def decider(**changes: Any) -> rules.Decider:
    base: dict[str, Any] = {
        "account_id": uuid7(),
        "member_id": uuid7(),
        "is_admin": False,
        "departments": frozenset(),
    }
    return rules.Decider(**{**base, **changes})


def test_nobody_decides_their_own_leave_even_an_admin() -> None:
    me = decider(is_admin=True)
    assert me.member_id is not None
    refusal = rules.check_decider(me, [me.member_id], frozenset())
    assert refusal is not None
    assert refusal.code == "permissions.own_request"
    by_account = rules.check_decider(me, [me.account_id], frozenset())
    assert by_account is not None


def test_a_lead_decides_for_their_department_and_an_admin_for_all() -> None:
    department = uuid7()
    lead = decider(departments=frozenset({department}))
    assert rules.check_decider(lead, [uuid7()], frozenset({department})) is None
    other = rules.check_decider(lead, [uuid7()], frozenset({uuid7()}))
    assert other is not None
    assert other.code == "leave.other_department"
    assert rules.check_decider(decider(is_admin=True), [uuid7()], frozenset({uuid7()})) is None


@pytest.mark.parametrize(
    ("owner", "may", "status", "first", "code"),
    [
        (True, False, rules.Status.WAITING, date(2026, 10, 20), None),
        (False, True, rules.Status.APPROVED, date(2026, 10, 20), None),
        (False, False, rules.Status.WAITING, date(2026, 10, 20), "leave.request_not_found"),
        (True, False, rules.Status.DECLINED, date(2026, 10, 20), "leave.closed"),
        (True, False, rules.Status.APPROVED, date(2026, 10, 1), "leave.started"),
    ],
)
def test_who_may_cancel_and_when(
    owner: bool, may: bool, status: rules.Status, first: date, code: str | None
) -> None:
    found = rules.check_cancel(owner, may, status, first, date(2026, 10, 14))
    assert (found.code if found else None) == code


def test_repeated_mondays_fridays_and_holiday_bridges_are_flagged() -> None:
    spans = [
        (date(2026, 8, 3), date(2026, 8, 3)),
        (date(2026, 8, 14), date(2026, 8, 14)),
        (date(2026, 9, 14), date(2026, 9, 14)),
        (date(2026, 9, 23), date(2026, 9, 23)),
    ]
    found = rules.absence_pattern(
        spans, frozenset({date(2026, 9, 22)}), SUNDAYS, POLICY, date(2026, 10, 14)
    )
    assert (found.total, found.mondays, found.fridays, found.holiday_bridges) == (4, 2, 1, 1)
    assert found.flagged
    few = rules.absence_pattern(spans[:2], frozenset(), SUNDAYS, POLICY, date(2026, 10, 14))
    assert not few.flagged


def test_long_stretches_and_old_leave_are_not_a_pattern() -> None:
    spans = [(date(2026, 10, 5), date(2026, 10, 9)), (date(2025, 1, 6), date(2025, 1, 6))]
    found = rules.absence_pattern(spans, frozenset(), SUNDAYS, POLICY, date(2026, 10, 14))
    assert found.total == 0
