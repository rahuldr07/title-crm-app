from datetime import UTC, date, datetime, time

import pytest

from titlecrm.core.dates import (
    add_days,
    local_date,
    month_key,
    next_occurrence,
    start_of_day,
    zone,
)

KOLKATA = zone("Asia/Kolkata")
NEW_YORK = zone("America/New_York")


def test_zone_refuses_an_unknown_name() -> None:
    with pytest.raises(ValueError, match="Mars/Olympus"):
        zone("Mars/Olympus")


def test_local_date_is_the_day_in_that_zone() -> None:
    at = datetime(2026, 9, 25, 20, 0, tzinfo=UTC)
    assert local_date(at, KOLKATA) == date(2026, 9, 26)
    assert local_date(at, NEW_YORK) == date(2026, 9, 25)


def test_naive_datetimes_are_refused() -> None:
    with pytest.raises(ValueError, match="aware"):
        local_date(datetime.fromisoformat("2026-09-25T20:00:00"), KOLKATA)


@pytest.mark.parametrize(
    ("on", "expected"),
    [
        (date(2026, 3, 7), datetime(2026, 3, 7, 5, 0, tzinfo=UTC)),
        (date(2026, 3, 9), datetime(2026, 3, 9, 4, 0, tzinfo=UTC)),
        (date(2026, 11, 2), datetime(2026, 11, 2, 5, 0, tzinfo=UTC)),
    ],
)
def test_start_of_day_follows_new_york_clock_changes(on: date, expected: datetime) -> None:
    assert start_of_day(on, NEW_YORK) == expected


def test_add_days_keeps_the_wall_clock_across_a_clock_change() -> None:
    before = datetime(2026, 3, 7, 14, 0, tzinfo=UTC)
    after = add_days(before, 1, NEW_YORK)
    assert after == datetime(2026, 3, 8, 13, 0, tzinfo=UTC)
    assert (after - before).total_seconds() == 23 * 3600


def test_add_days_into_the_skipped_hour_lands_an_hour_later() -> None:
    at = datetime(2026, 3, 7, 7, 30, tzinfo=UTC)
    assert add_days(at, 1, NEW_YORK) == datetime(2026, 3, 8, 7, 30, tzinfo=UTC)


def test_add_days_back_across_the_november_change() -> None:
    after = datetime(2026, 11, 2, 14, 0, tzinfo=UTC)
    assert add_days(after, -2, NEW_YORK) == datetime(2026, 10, 31, 13, 0, tzinfo=UTC)


def test_month_key() -> None:
    assert month_key(date(2026, 4, 1)) == "2026-04"


EVERY_DAY = 0b1111111
WEEKDAYS = 0b0011111


@pytest.mark.parametrize(
    ("after", "at", "days", "expected"),
    [
        (
            datetime(2026, 3, 7, 12, tzinfo=UTC),
            time(2, 0),
            EVERY_DAY,
            datetime(2026, 3, 8, 7, 0, tzinfo=UTC),
        ),
        (
            datetime(2026, 3, 8, 7, 0, tzinfo=UTC),
            time(2, 0),
            EVERY_DAY,
            datetime(2026, 3, 9, 6, 0, tzinfo=UTC),
        ),
        (
            datetime(2026, 3, 7, 12, tzinfo=UTC),
            time(2, 30),
            EVERY_DAY,
            datetime(2026, 3, 8, 7, 30, tzinfo=UTC),
        ),
        (
            datetime(2026, 10, 31, 12, tzinfo=UTC),
            time(1, 30),
            EVERY_DAY,
            datetime(2026, 11, 1, 5, 30, tzinfo=UTC),
        ),
        (
            datetime(2026, 11, 1, 5, 30, tzinfo=UTC),
            time(1, 30),
            EVERY_DAY,
            datetime(2026, 11, 2, 6, 30, tzinfo=UTC),
        ),
        (
            datetime(2026, 9, 25, 23, tzinfo=UTC),
            time(9, 0),
            WEEKDAYS,
            datetime(2026, 9, 28, 13, 0, tzinfo=UTC),
        ),
    ],
)
def test_the_next_occurrence_follows_new_york_clock_changes_once(
    after: datetime, at: time, days: int, expected: datetime
) -> None:
    assert next_occurrence(after, at, days, NEW_YORK) == expected


def test_a_schedule_needs_at_least_one_day() -> None:
    with pytest.raises(ValueError, match="weekday mask"):
        next_occurrence(datetime(2026, 1, 1, tzinfo=UTC), time(9, 0), 0, NEW_YORK)
