from datetime import UTC, date, datetime, timedelta

import pytest

from titlecrm.modules.leads import rules

NOW = datetime(2026, 10, 14, 12, 0, tzinfo=UTC)
LIMITS = rules.Thresholds(14, 30)


@pytest.mark.parametrize(
    ("days", "expected"),
    [(0, "ok"), (13, "ok"), (14, "warn"), (29, "warn"), (30, "bad"), (90, "bad")],
)
def test_staleness_crosses_at_the_thresholds(days: int, expected: str) -> None:
    assert rules.staleness("contacted", days, LIMITS) == expected


@pytest.mark.parametrize("status", ["won", "lost", "not_now"])
def test_resting_statuses_are_never_stale(status: str) -> None:
    assert rules.staleness(status, 400, LIMITS) == "ok"


def test_days_idle_counts_whole_days_and_never_goes_negative() -> None:
    assert rules.days_idle(NOW - timedelta(days=3, hours=23), NOW) == 3
    assert rules.days_idle(NOW + timedelta(days=2), NOW) == 0


def touch(
    status: str = "contacted",
    flagged: bool = False,
    next_follow_up_on: date | None = None,
    last_activity_at: datetime = NOW - timedelta(days=1),
) -> rules.Touch:
    return rules.Touch(status, flagged, next_follow_up_on, last_activity_at)


def due(item: rules.Touch) -> bool:
    return rules.needs_follow_up(item, date(2026, 10, 14), NOW, LIMITS)


def test_a_fresh_untouched_lead_needs_no_follow_up() -> None:
    assert not due(touch())


def test_a_flag_a_due_date_or_staleness_each_call_for_a_follow_up() -> None:
    assert due(touch(flagged=True))
    assert due(touch(next_follow_up_on=date(2026, 10, 14)))
    assert due(touch(next_follow_up_on=date(2026, 10, 1)))
    assert not due(touch(next_follow_up_on=date(2026, 10, 15)))
    assert due(touch(last_activity_at=NOW - timedelta(days=14)))


def test_won_and_lost_leads_never_need_follow_up_but_not_now_can_be_flagged() -> None:
    assert not due(touch(status="won", flagged=True))
    assert not due(touch(status="lost", last_activity_at=NOW - timedelta(days=99)))
    assert due(touch(status="not_now", flagged=True))
    assert not due(touch(status="not_now", last_activity_at=NOW - timedelta(days=99)))
