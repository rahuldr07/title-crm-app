from datetime import UTC, date, datetime

import pytest

from titlecrm.core.dates import add_days, local_date, month_key, start_of_day, zone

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
