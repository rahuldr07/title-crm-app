from datetime import UTC, date, datetime, time, timedelta
from decimal import Decimal
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

import pytest
from hypothesis import given
from hypothesis import strategies as st

from titlecrm.core.dates import zone
from titlecrm.core.errors import Conflict
from titlecrm.core.refusal import Refusal
from titlecrm.modules.sla import SlaCalendar
from titlecrm.modules.sla.rules import (
    DEFAULT_SHARES,
    STAGES,
    Calendar,
    Clock,
    ClockMode,
    Moments,
    Promise,
    Shares,
    SlaStanding,
    Split,
    add_working_hours,
    add_working_time,
    check_clock,
    check_shares,
    check_thresholds,
    promise_for,
    settled,
    shares_for,
    stage_checkpoints,
    stage_windows,
    standing,
    working_time_between,
)

CLIENT = uuid7()
PRODUCT = uuid7()
OTHER = uuid7()


def rule(client: UUID | None, product: UUID | None, hours: int) -> Promise:
    return Promise(uuid7(), client, product, hours)


def test_the_most_specific_rule_wins_in_rate_card_order() -> None:
    both = rule(CLIENT, PRODUCT, 12)
    client_only = rule(CLIENT, None, 18)
    product_only = rule(None, PRODUCT, 36)
    fallback = rule(None, None, 24)
    rules = [fallback, product_only, client_only, both]
    for expected in (both, client_only, product_only, fallback):
        assert promise_for(rules, CLIENT, PRODUCT) == expected
        rules.remove(expected)


def test_rules_for_others_do_not_apply_and_no_match_is_a_refusal() -> None:
    found = promise_for([rule(OTHER, PRODUCT, 6), rule(CLIENT, OTHER, 7)], CLIENT, PRODUCT)
    assert isinstance(found, Refusal)
    assert found.code == "sla.no_promise"


NY = zone("America/New_York")
BUSINESS = Clock(ClockMode.BUSINESS_HOURS)
ALWAYS = Clock()
NO_HOLIDAYS: frozenset[date] = frozenset()


def ny(year: int, month: int, day: int, hour: int = 0, minute: int = 0) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=NY).astimezone(UTC)


def at_ny(moment: datetime) -> tuple[int, int, int, int, int]:
    local = moment.astimezone(NY)
    return local.year, local.month, local.day, local.hour, local.minute


def test_friday_afternoon_work_continues_on_monday_morning() -> None:
    due = add_working_hours(ny(2026, 10, 9, 17), 4, BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(due) == (2026, 10, 12, 12, 0)


def test_a_client_holiday_monday_pushes_work_to_tuesday() -> None:
    holidays = frozenset({date(2026, 10, 12)})
    due = add_working_hours(ny(2026, 10, 9, 17), 4, BUSINESS, holidays, NY)
    assert at_ny(due) == (2026, 10, 13, 12, 0)


def test_work_received_overnight_or_on_a_weekend_starts_when_the_day_opens() -> None:
    night = add_working_hours(ny(2026, 10, 8, 22), 1, BUSINESS, NO_HOLIDAYS, NY)
    saturday = add_working_hours(ny(2026, 10, 10, 12), 2, BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(night) == (2026, 10, 9, 10, 0)
    assert at_ny(saturday) == (2026, 10, 12, 11, 0)


def test_a_whole_day_of_hours_ends_when_the_day_closes() -> None:
    due = add_working_hours(ny(2026, 10, 7, 9), 9, BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(due) == (2026, 10, 7, 18, 0)
    next_day = add_working_hours(ny(2026, 10, 7, 9), 10, BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(next_day) == (2026, 10, 8, 10, 0)


def test_the_spring_forward_weekend_loses_no_working_hour() -> None:
    due = add_working_hours(ny(2026, 3, 6, 17), 4, BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(due) == (2026, 3, 9, 12, 0)
    assert due.utcoffset() == timedelta(0)
    assert due == datetime(2026, 3, 9, 16, 0, tzinfo=UTC)


def test_the_fall_back_weekend_loses_no_working_hour() -> None:
    due = add_working_hours(ny(2026, 10, 30, 17), 4, BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(due) == (2026, 11, 2, 12, 0)
    assert due == datetime(2026, 11, 2, 17, 0, tzinfo=UTC)


def test_the_round_the_clock_mode_is_plain_elapsed_time_across_a_dst_change() -> None:
    start = ny(2026, 3, 7, 12)
    assert add_working_hours(start, 24, ALWAYS, NO_HOLIDAYS, NY) == start + timedelta(hours=24)
    assert add_working_hours(start, 24, ALWAYS, frozenset({date(2026, 3, 8)}), NY) == (
        start + timedelta(hours=24)
    )


def test_the_working_days_and_hours_are_editable() -> None:
    clock = Clock(ClockMode.BUSINESS_HOURS, time(8, 0), time(12, 0), frozenset({6, 7}))
    due = add_working_hours(ny(2026, 10, 7, 12), 5, clock, NO_HOLIDAYS, NY)
    assert at_ny(due) == (2026, 10, 11, 9, 0)


def test_time_between_counts_only_working_time() -> None:
    friday, monday = ny(2026, 10, 9, 17), ny(2026, 10, 12, 12)
    assert working_time_between(friday, monday, BUSINESS, NO_HOLIDAYS, NY) == timedelta(hours=4)
    assert working_time_between(friday, monday, ALWAYS, NO_HOLIDAYS, NY) == timedelta(hours=67)
    assert working_time_between(monday, friday, BUSINESS, NO_HOLIDAYS, NY) == timedelta(0)
    holidays = frozenset({date(2026, 10, 12)})
    assert working_time_between(friday, ny(2026, 10, 13, 12), BUSINESS, holidays, NY) == (
        timedelta(hours=4)
    )


def test_fractions_of_an_hour_are_kept_to_the_second() -> None:
    due = add_working_hours(ny(2026, 10, 7, 10), Decimal("1.5"), BUSINESS, NO_HOLIDAYS, NY)
    assert at_ny(due) == (2026, 10, 7, 11, 30)
    assert working_time_between(ny(2026, 10, 7, 10), due, BUSINESS, NO_HOLIDAYS, NY) == (
        timedelta(hours=1.5)
    )


def test_a_clock_without_working_time_is_refused_and_cannot_add() -> None:
    backwards = Clock(ClockMode.BUSINESS_HOURS, time(18, 0), time(9, 0))
    empty = Clock(ClockMode.BUSINESS_HOURS, weekdays=frozenset())
    odd = Clock(ClockMode.BUSINESS_HOURS, weekdays=frozenset({0, 8}))
    for bad in (backwards, empty, odd):
        assert isinstance(check_clock(bad), Refusal)
        with pytest.raises(ValueError, match=r"."):
            add_working_hours(ny(2026, 10, 7, 10), 1, bad, NO_HOLIDAYS, NY)
    assert check_clock(BUSINESS) is None
    with pytest.raises(ValueError, match="negative"):
        add_working_hours(ny(2026, 10, 7, 10), -1, BUSINESS, NO_HOLIDAYS, NY)


def test_a_stored_clock_without_working_time_is_a_conflict_not_a_server_error() -> None:
    backwards = Clock(ClockMode.BUSINESS_HOURS, time(18, 0), time(9, 0))
    with pytest.raises(Conflict) as refused:
        SlaCalendar(backwards, NO_HOLIDAYS, NY, 1000, 8000, DEFAULT_SHARES, ())
    assert refused.value.code == "sla.business_hours"
    assert "SLA settings" in refused.value.detail


def test_a_calendar_with_every_day_a_holiday_gives_up_instead_of_looping() -> None:
    start = ny(2026, 1, 1)
    everything = frozenset(date(2026, 1, 1) + timedelta(days=n) for n in range(4000))
    with pytest.raises(ValueError, match="no working time"):
        add_working_hours(start, 1, BUSINESS, everything, NY)


hours_strategy = st.integers(min_value=0, max_value=200)
EPOCH = datetime(2025, 1, 1, tzinfo=UTC)


def after_epoch(seconds: int) -> datetime:
    return EPOCH + timedelta(seconds=seconds)


moments = st.integers(min_value=0, max_value=4 * 365 * 86400).map(after_epoch)
holiday_sets = st.frozensets(
    st.dates(min_value=date(2025, 1, 1), max_value=date(2029, 6, 1)), max_size=40
)


def make_clock(mode: ClockMode, start: int, length: int, days: set[int]) -> Clock:
    return Clock(mode, time(start), time(min(start + length, 23), 59), frozenset(days))


clocks = st.builds(
    make_clock,
    st.sampled_from(ClockMode),
    st.integers(min_value=0, max_value=12),
    st.integers(min_value=1, max_value=10),
    st.sets(st.integers(min_value=1, max_value=7), min_size=1),
)
ZONES = st.sampled_from([NY, zone("America/Los_Angeles"), zone("Asia/Kolkata")])
calendars = st.builds(Calendar, clocks, holiday_sets, ZONES)


def added(start: datetime, hours: int, c: Calendar) -> datetime:
    return add_working_hours(start, hours, c.clock, c.holidays, c.zone)


@given(moments, hours_strategy, hours_strategy, calendars)
def test_adding_more_hours_never_gives_an_earlier_due_time(
    start: datetime, a: int, b: int, c: Calendar
) -> None:
    low, high = sorted((a, b))
    assert added(start, low, c) <= added(start, high, c)


@given(moments, moments, hours_strategy, calendars)
def test_a_later_start_never_gives_an_earlier_due_time(
    a: datetime, b: datetime, hours: int, c: Calendar
) -> None:
    low, high = sorted((a, b))
    assert added(low, hours, c) <= added(high, hours, c)


@given(moments, hours_strategy, calendars)
def test_hours_between_a_start_and_the_due_time_are_the_hours_added(
    start: datetime, hours: int, c: Calendar
) -> None:
    due = added(start, hours, c)
    assert working_time_between(start, due, c.clock, c.holidays, c.zone) == timedelta(hours=hours)


@given(moments, moments, moments, calendars)
def test_working_time_between_adds_up_over_a_split(
    a: datetime, b: datetime, c: datetime, calendar: Calendar
) -> None:
    first, middle, last = sorted((a, b, c))
    k, h, z = calendar.clock, calendar.holidays, calendar.zone
    parts = working_time_between(first, middle, k, h, z) + working_time_between(
        middle, last, k, h, z
    )
    assert working_time_between(first, last, k, h, z) == parts


@given(moments, hours_strategy, holiday_sets, ZONES)
def test_the_round_the_clock_mode_ignores_holidays_and_zones(
    start: datetime, hours: int, holidays: frozenset[date], tz: ZoneInfo
) -> None:
    assert add_working_hours(start, hours, ALWAYS, holidays, tz) == start + timedelta(hours=hours)
    assert add_working_hours(start, hours, ALWAYS, NO_HOLIDAYS, NY) == add_working_hours(
        start, hours, ALWAYS, holidays, tz
    )


def test_the_default_shares_total_a_whole_and_others_are_refused() -> None:
    assert DEFAULT_SHARES.total == 10000
    assert check_shares(DEFAULT_SHARES) is None
    assert isinstance(check_shares(Shares(5000, 1100, 2500, 1000, 500)), Refusal)
    assert isinstance(check_shares(Shares(10100, -100, 0, 0, 0)), Refusal)
    assert check_thresholds(1000, 8000) is None
    assert isinstance(check_thresholds(5001, 8000), Refusal)
    assert isinstance(check_thresholds(1000, 0), Refusal)


def test_stage_windows_split_the_time_left_after_the_buffer() -> None:
    windows = stage_windows(24, 1000, DEFAULT_SHARES)
    assert [w.stage for w in windows] == list(STAGES)
    assert windows[-1].by == timedelta(hours=21, minutes=36)
    assert sum((w.span for w in windows), timedelta(0)) == windows[-1].by
    assert windows[0].span == timedelta(hours=10, minutes=48)
    assert windows[0].by == windows[0].span
    assert all(w.by == w.by.__class__(seconds=int(w.by.total_seconds())) for w in windows)


def test_a_zero_buffer_spends_the_whole_promise() -> None:
    assert stage_windows(24, 0, DEFAULT_SHARES)[-1].by == timedelta(hours=24)


@given(
    st.integers(min_value=1, max_value=720),
    st.integers(min_value=0, max_value=5000),
    st.lists(st.integers(min_value=0, max_value=10000), min_size=4, max_size=4),
)
def test_stage_windows_always_sum_to_the_window_minus_the_buffer(
    turnaround: int, buffer: int, cuts: list[int]
) -> None:
    edges = sorted(cuts)
    parts = [
        edges[0],
        edges[1] - edges[0],
        edges[2] - edges[1],
        edges[3] - edges[2],
        10000 - edges[3],
    ]
    shares = Shares(*parts)
    windows = stage_windows(turnaround, buffer, shares)
    expected = Decimal(turnaround * 3600 * (10000 - buffer)) / 10000
    assert abs(Decimal(windows[-1].by.total_seconds()) - expected) <= Decimal("0.5")
    assert all(w.span >= timedelta(0) for w in windows)
    assert [w.by for w in windows] == sorted(w.by for w in windows)


def test_checkpoints_follow_the_clock_not_the_wall() -> None:
    windows = stage_windows(8, 1000, DEFAULT_SHARES)
    found = dict(stage_checkpoints(ny(2026, 10, 9, 16), windows, BUSINESS, NO_HOLIDAYS, NY))
    assert set(found) == set(STAGES)
    assert at_ny(found["rts"]) == (2026, 10, 12, 14, 12)
    assert (
        found["search"] < found["search_qc"] < found["typing"] < found["typing_qc"] < found["rts"]
    )
    always = dict(stage_checkpoints(ny(2026, 10, 9, 16), windows, ALWAYS, NO_HOLIDAYS, NY))
    assert always["rts"] == ny(2026, 10, 9, 16) + timedelta(hours=7, minutes=12)


def test_a_product_and_tier_split_beats_the_company_default() -> None:
    product, other = uuid7(), uuid7()
    rush = Shares(4000, 1000, 3000, 1500, 500)
    tiered = Shares(3000, 1000, 4000, 1500, 500)
    exact = Shares(6200, 1000, 1800, 700, 300)
    splits = [
        Split(None, "rush", rush),
        Split(product, None, tiered),
        Split(product, "rush", exact),
    ]
    assert shares_for(splits, product, "rush") == exact
    assert shares_for(splits, product, "standard") == tiered
    assert shares_for(splits, other, "rush") == rush
    assert shares_for(splits, other, "standard") == DEFAULT_SHARES


def test_standing_runs_from_on_track_through_at_risk_to_breached() -> None:
    received = ny(2026, 10, 7, 9)
    due = received + timedelta(hours=10)
    calendar = Calendar(ALWAYS, NO_HOLIDAYS, NY)

    def at(hours: float, paused: datetime | None = None) -> SlaStanding:
        moment = received + timedelta(hours=hours)
        return standing(Moments(moment, received, due, paused), 8000, calendar)

    assert at(0) is SlaStanding.ON_TRACK
    assert at(7.9) is SlaStanding.ON_TRACK
    assert at(8) is SlaStanding.AT_RISK
    assert at(10) is SlaStanding.AT_RISK
    assert at(10.01) is SlaStanding.BREACHED
    assert at(30, paused=received) is SlaStanding.PAUSED
    assert settled(due + timedelta(minutes=1), due) is SlaStanding.BREACHED
    assert settled(due, due) is SlaStanding.ON_TRACK


def test_standing_measures_the_window_in_working_time() -> None:
    received = ny(2026, 10, 9, 16)
    due = add_working_hours(received, 10, BUSINESS, NO_HOLIDAYS, NY)
    calendar = Calendar(BUSINESS, NO_HOLIDAYS, NY)
    sunday = ny(2026, 10, 11, 12)
    monday_noon = ny(2026, 10, 12, 12)
    monday_late = ny(2026, 10, 12, 16, 30)
    assert standing(Moments(sunday, received, due, None), 8000, calendar) is SlaStanding.ON_TRACK
    assert standing(Moments(monday_noon, received, due, None), 8000, calendar) is (
        SlaStanding.ON_TRACK
    )
    assert standing(Moments(monday_late, received, due, None), 8000, calendar) is (
        SlaStanding.AT_RISK
    )


ROUND_THE_CLOCK = Calendar(ALWAYS, NO_HOLIDAYS, NY)
EVERY_DAY = Clock(
    ClockMode.BUSINESS_HOURS, time(0, 0), time(23, 59), frozenset({1, 2, 3, 4, 5, 6, 7})
)


def test_round_the_clock_arithmetic_is_exact_when_the_moments_carry_a_zone() -> None:
    start = datetime(2026, 3, 7, 12, 0, tzinfo=NY)
    due = add_working_time(start, timedelta(hours=24), ALWAYS, NO_HOLIDAYS, NY)
    assert due == datetime(2026, 3, 8, 17, 0, tzinfo=UTC)
    end = datetime(2026, 3, 8, 12, 0, tzinfo=NY)
    assert working_time_between(start, end, ALWAYS, NO_HOLIDAYS, NY) == timedelta(hours=23)
    assert working_time_between(end, start, ALWAYS, NO_HOLIDAYS, NY) == timedelta(0)


def test_business_hours_arithmetic_is_exact_when_the_moments_carry_a_zone() -> None:
    friday = datetime(2026, 3, 6, 17, 0, tzinfo=NY)
    monday = datetime(2026, 3, 9, 12, 0, tzinfo=NY)
    assert working_time_between(friday, monday, BUSINESS, NO_HOLIDAYS, NY) == timedelta(hours=4)
    begin = datetime(2026, 3, 8, 1, 0, tzinfo=NY)
    end = datetime(2026, 3, 8, 4, 0, tzinfo=NY)
    assert working_time_between(begin, end, EVERY_DAY, NO_HOLIDAYS, NY) == timedelta(hours=2)
    assert add_working_time(
        begin, timedelta(hours=2), EVERY_DAY, NO_HOLIDAYS, NY
    ) == end.astimezone(UTC)


def test_a_zero_length_working_window_is_on_track_until_it_is_late() -> None:
    received = ny(2026, 10, 10, 10)
    due = ny(2026, 10, 11, 10)
    calendar = Calendar(BUSINESS, NO_HOLIDAYS, NY)
    one_hour_in = Moments(received + timedelta(hours=1), received, due, None)
    assert standing(one_hour_in, 8000, calendar) is SlaStanding.ON_TRACK
    after = Moments(due + timedelta(minutes=1), received, due, None)
    assert standing(after, 8000, calendar) is SlaStanding.BREACHED


def test_paused_working_time_comes_off_both_the_time_used_and_the_window() -> None:
    received = ny(2026, 10, 7, 9)
    due = received + timedelta(hours=124)
    now = received + timedelta(hours=101)
    paused = timedelta(hours=100)
    assert standing(Moments(now, received, due, None), 8000, ROUND_THE_CLOCK) is (
        SlaStanding.AT_RISK
    )
    assert standing(Moments(now, received, due, None, paused), 8000, ROUND_THE_CLOCK) is (
        SlaStanding.ON_TRACK
    )
    late = received + timedelta(hours=100 + 20)
    assert standing(Moments(late, received, due, None, paused), 8000, ROUND_THE_CLOCK) is (
        SlaStanding.AT_RISK
    )
    assert standing(
        Moments(now, received, due, None, timedelta(hours=500)), 8000, ROUND_THE_CLOCK
    ) is (SlaStanding.ON_TRACK)
