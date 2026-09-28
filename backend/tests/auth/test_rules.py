import re
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import uuid7

from hypothesis import given
from hypothesis import strategies as st

from titlecrm.core.refusal import Refusal
from titlecrm.modules.auth.factors import new_reset_code, normal_reset_code, shown_reset_code
from titlecrm.modules.auth.rules import (
    INVITE_WINDOW,
    ResetState,
    SessionState,
    ended,
    idle,
    keeps_a_factor,
    may_approve,
    may_change_passkeys,
    may_renew_invite,
    may_replace,
    may_request_reset,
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


TARGET, REQUESTER, APPROVER = uuid7(), uuid7(), uuid7()
PENDING = ResetState(TARGET, REQUESTER, True, None, NOON + timedelta(hours=24), closed=False)


def code_of(refusal: Refusal | None) -> str | None:
    return None if refusal is None else refusal.code


def test_may_approve_refuses_the_requester_the_target_a_closed_expired_or_unneeded_reset() -> None:
    state = PENDING
    assert may_approve(state, APPROVER, NOON) is None
    assert code_of(may_approve(state, REQUESTER, NOON)) == "permissions.own_request"
    assert code_of(may_approve(state, TARGET, NOON)) == "permissions.own_request"
    assert (
        code_of(may_approve(replace(PENDING, closed=True), APPROVER, NOON)) == "auth.reset_closed"
    )
    last = NOON + timedelta(hours=24) - timedelta(microseconds=1)
    assert may_approve(state, APPROVER, last) is None
    assert code_of(may_approve(state, APPROVER, last + timedelta(microseconds=1))) == (
        "auth.reset_closed"
    )
    unneeded = replace(PENDING, needs_approval=False)
    assert code_of(may_approve(unneeded, APPROVER, NOON)) == "auth.approval_not_needed"
    approved = replace(PENDING, approved_at=NOON)
    assert code_of(may_approve(approved, APPROVER, NOON)) == "auth.approval_not_needed"


def test_may_request_reset_refuses_your_own_account() -> None:
    assert code_of(may_request_reset(TARGET, TARGET)) == "auth.own_reset"
    assert may_request_reset(REQUESTER, TARGET) is None


def test_may_replace_lets_only_the_requester_replace_an_open_unexpired_reset() -> None:
    state = PENDING
    assert may_replace(None, APPROVER, NOON) is None
    assert may_replace(state, REQUESTER, NOON) is None
    assert code_of(may_replace(state, APPROVER, NOON)) == "auth.reset_open"
    assert code_of(may_replace(replace(PENDING, approved_at=NOON), APPROVER, NOON)) == (
        "auth.reset_open"
    )
    assert may_replace(replace(PENDING, closed=True), APPROVER, NOON) is None
    assert may_replace(state, APPROVER, NOON + timedelta(hours=24)) is None


def test_may_change_passkeys_refuses_only_a_withheld_session_on_an_account_with_a_passkey() -> None:
    assert code_of(may_change_passkeys(True, 1)) == "auth.passkey_required"
    assert may_change_passkeys(True, 0) is None
    assert may_change_passkeys(False, 3) is None


def test_reset_codes_are_eight_digits_shown_in_two_groups_and_read_back_with_any_spacing() -> None:
    codes = {new_reset_code() for _ in range(50)}
    assert all(re.fullmatch(r"[0-9]{8}", code) for code in codes)
    assert len(codes) > 40
    assert shown_reset_code("01234567") == "0123-4567"
    for typed in ("0123-4567", "0123 4567", " 01234567 ", "0123 - 4567"):
        assert normal_reset_code(typed) == "01234567"
    assert normal_reset_code("0123-456") is None
    assert normal_reset_code("0123-456a") is None


def test_keeps_a_factor_ignores_recovery_codes() -> None:
    assert keeps_a_factor(1, authenticator=False)
    assert keeps_a_factor(0, authenticator=True)
    assert not keeps_a_factor(0, authenticator=False)
