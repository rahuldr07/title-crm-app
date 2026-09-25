from datetime import UTC, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from titlecrm.modules.auth.rules import (
    INVITE_WINDOW,
    SessionState,
    ended,
    idle,
    may_renew_invite,
    may_send,
    normal_email,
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


def test_invite_renewal_closes_fourteen_days_after_the_invitation() -> None:
    assert may_renew_invite(NOON, NOON + INVITE_WINDOW - timedelta(microseconds=1))
    assert not may_renew_invite(NOON, NOON + INVITE_WINDOW)
    assert not may_renew_invite(None, NOON)


def test_links_go_out_at_most_once_a_minute_five_an_hour_and_ten_a_day() -> None:
    assert may_send([], NOON)
    assert not may_send([NOON - timedelta(seconds=59)], NOON)
    assert may_send([NOON - timedelta(minutes=1)], NOON)
    hour = [NOON - timedelta(minutes=1 + 10 * step) for step in range(5)]
    assert not may_send(hour, NOON)
    assert may_send(hour[:4], NOON)
    day = [NOON - timedelta(hours=1 + step) for step in range(10)]
    assert not may_send(day, NOON)
    assert may_send(day[:9], NOON)


def test_normal_email_folds_case_space_and_unicode() -> None:
    assert normal_email("  Asha.Rao@ACME.Example ") == "asha.rao@acme.example"
    assert normal_email("JOSE\u0301@x.example") == "jos\u00e9@x.example"
