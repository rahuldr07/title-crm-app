from datetime import UTC, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from titlecrm.modules.auth.rules import (
    SessionState,
    ended,
    idle,
    password_disabled,
    wait_for,
)

NOON = datetime(2026, 9, 25, 12, tzinfo=UTC)


def test_the_first_five_failures_wait_nothing() -> None:
    assert [wait_for(failures) for failures in range(5)] == [timedelta(0)] * 5


def test_the_wait_starts_at_thirty_seconds_and_doubles_to_an_hour() -> None:
    assert wait_for(5) == timedelta(seconds=30)
    assert wait_for(6) == timedelta(seconds=60)
    assert wait_for(11) == timedelta(minutes=32)
    assert wait_for(12) == wait_for(49) == timedelta(minutes=60)


@given(st.integers(min_value=0, max_value=10**9))
def test_the_wait_never_overflows_shrinks_or_passes_an_hour(failures: int) -> None:
    assert wait_for(failures) <= timedelta(hours=1)
    assert wait_for(failures + 1) >= wait_for(failures)


def test_the_password_is_disabled_at_fifty() -> None:
    assert not password_disabled(49)
    assert password_disabled(50)


def test_a_session_is_idle_after_fifteen_minutes_and_ended_after_twelve_hours() -> None:
    state = SessionState(last_seen_at=NOON, expires_at=NOON + timedelta(hours=12))
    assert not idle(state, NOON + timedelta(minutes=15) - timedelta(microseconds=1))
    assert idle(state, NOON + timedelta(minutes=15))
    assert not ended(state, NOON + timedelta(hours=12) - timedelta(microseconds=1))
    assert ended(state, NOON + timedelta(hours=12))
