from datetime import UTC, date, datetime, timedelta

import pytest

from titlecrm.modules.reports import rules

NOW = datetime(2026, 10, 14, 12, 0, tzinfo=UTC)


@pytest.mark.parametrize(
    ("delivered", "late", "expected"),
    [(0, 0, None), (50, 1, 9800), (3, 1, 6667), (200, 0, 10000), (7, 7, 0), (1, 5, 0)],
)
def test_the_on_time_rate_is_a_whole_number_of_basis_points(
    delivered: int, late: int, expected: int | None
) -> None:
    assert rules.on_time_bps(delivered, late) == expected


def test_the_target_is_met_at_equality_and_unknown_without_deliveries() -> None:
    assert rules.meets_target(9800, 9800) is True
    assert rules.meets_target(9799, 9800) is False
    assert rules.meets_target(None, 9800) is None


def test_the_week_starts_on_monday() -> None:
    assert rules.week_start(date(2026, 10, 14)) == date(2026, 10, 12)
    assert rules.week_start(date(2026, 10, 12)) == date(2026, 10, 12)
    assert rules.week_start(date(2026, 10, 18)) == date(2026, 10, 12)


def test_a_link_check_is_due_after_a_day_and_a_grace_or_when_never_run() -> None:
    assert rules.link_check_due(0, None, NOW) is False
    assert rules.link_check_due(4, None, NOW) is True
    assert rules.link_check_due(4, NOW - timedelta(hours=25), NOW) is False
    assert rules.link_check_due(4, NOW - timedelta(hours=26), NOW) is True


def test_a_window_defaults_to_ninety_days_and_stops_at_a_year() -> None:
    today = date(2026, 10, 14)
    assert rules.window_days(None, None, today) == (date(2026, 7, 17), today)
    assert rules.window_days(date(2025, 10, 14), today, today) == (date(2025, 10, 14), today)
    long = rules.window_days(date(2025, 10, 13), today, today)
    assert getattr(long, "code", None) == "reports.window_too_long"
    backwards = rules.window_days(today, date(2026, 1, 1), today)
    assert getattr(backwards, "code", None) == "reports.bad_window"


def test_age_buckets_and_averages() -> None:
    assert [rules.bucket_of(n) for n in (0, 1, 2, 3, 6, 7, 30)] == [
        "under_1_day",
        "1_to_2_days",
        "2_to_3_days",
        "3_to_7_days",
        "3_to_7_days",
        "over_7_days",
        "over_7_days",
    ]
    assert rules.hours(5400) == "1.50"
    assert rules.hours(None) is None
    assert rules.average(10, 4) == "2.50"
    assert rules.average(10, 0) is None
    assert rules.share_bps(1, 3) == 3333
