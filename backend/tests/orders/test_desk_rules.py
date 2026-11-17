from datetime import UTC, datetime, timedelta

from titlecrm.modules.orders.rules import IDLE_AFTER, DeskState, Presence, desk_state

NOW = datetime(2026, 11, 17, 8, 0, tzinfo=UTC)


def test_a_working_mark_wins_over_everything() -> None:
    assert desk_state(Presence(None, False, True, 3, None), NOW) is DeskState.WORKING
    assert desk_state(Presence(None, True, True, 3, None), NOW) is DeskState.WORKING


def test_leave_and_off_shift() -> None:
    assert desk_state(Presence(None, True, False, 3, None), NOW) is DeskState.LEAVE
    assert desk_state(Presence(None, False, False, 3, None), NOW) is DeskState.OFF


def test_on_shift_with_nothing_waiting_is_done() -> None:
    assert (
        desk_state(Presence(NOW - timedelta(hours=2), False, False, 0, None), NOW) is DeskState.DONE
    )


def test_idle_counts_from_the_later_of_check_in_and_last_action() -> None:
    on = NOW - timedelta(hours=3)
    assert desk_state(Presence(on, False, False, 2, NOW - IDLE_AFTER), NOW) is DeskState.IDLE
    assert desk_state(Presence(on, False, False, 2, None), NOW) is DeskState.IDLE
    recent = NOW - IDLE_AFTER + timedelta(minutes=1)
    assert desk_state(Presence(on, False, False, 2, recent), NOW) is DeskState.WAITING
    assert desk_state(Presence(recent, False, False, 2, None), NOW) is DeskState.WAITING
