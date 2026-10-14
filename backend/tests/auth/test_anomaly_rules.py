from datetime import UTC, datetime, timedelta

from titlecrm.modules.auth import rules
from titlecrm.modules.auth.rules import Alert, Mark

NOW = datetime(2026, 10, 14, 12, 0, tzinfo=UTC)
DAY = "2026-10-14"


def marks(count: int, step: timedelta, addresses: int = 1, weight: int = 1) -> list[Mark]:
    return [
        Mark(NOW - step * index, f"10.0.0.{index % addresses}", weight) for index in range(count)
    ]


def test_five_failures_from_three_networks_in_an_hour_is_a_burst() -> None:
    found = rules.failed_sign_ins("Asha Rao", "a1", marks(5, timedelta(minutes=5), 3), DAY)
    assert found is not None
    assert found.title == "Repeated failed sign-ins for Asha Rao"
    assert "5 failed sign-ins from at least 3 networks" in found.body
    assert found.key == f"failed_sign_ins:{DAY}:a1"


def test_failures_from_one_or_two_networks_are_the_throttle_not_an_alert() -> None:
    assert rules.failed_sign_ins("A", "a1", marks(40, timedelta(minutes=1), 2), DAY) is None


def test_too_few_failures_or_spread_over_more_than_an_hour_is_quiet() -> None:
    assert rules.failed_sign_ins("A", "a1", marks(4, timedelta(minutes=5), 4), DAY) is None
    assert rules.failed_sign_ins("A", "a1", marks(6, timedelta(minutes=20), 6), DAY) is None


def test_the_count_reports_the_busiest_hour() -> None:
    spread = marks(8, timedelta(minutes=2), 4)
    found = rules.failed_sign_ins("A", "a1", spread, DAY)
    assert found is not None
    assert "8 failed sign-ins" in found.body


def test_ten_refusals_in_an_hour_is_an_alert() -> None:
    found = rules.refusals("Asha Rao", "a1", marks(10, timedelta(minutes=3)), DAY)
    assert found is not None
    assert found.title == "Many refused actions by Asha Rao"
    assert rules.refusals("A", "a1", marks(9, timedelta(minutes=3)), DAY) is None
    assert rules.refusals("A", "a1", marks(10, timedelta(minutes=7)), DAY) is None


def test_mass_revocation_sums_the_sessions_ended() -> None:
    ended = [Mark(NOW - timedelta(minutes=10), None, 6), Mark(NOW - timedelta(minutes=5), None, 5)]
    found = rules.revocations(ended, DAY)
    assert found is not None
    assert "11 sessions" in found.body
    assert rules.revocations([Mark(NOW, None, 9)], DAY) is None
    far = [Mark(NOW - timedelta(hours=3), None, 6), Mark(NOW, None, 6)]
    assert rules.revocations(far, DAY) is None


def test_a_new_network_needs_a_history_to_compare_with() -> None:
    assert rules.new_networks(frozenset({"10.0.0.0/24"}), frozenset()) == frozenset()
    assert rules.new_networks(
        frozenset({"10.0.0.0/24", "20.0.0.0/24"}), frozenset({"10.0.0.0/24"})
    ) == frozenset({"20.0.0.0/24"})


def test_a_new_network_finding_names_the_blocks_and_keys_on_them() -> None:
    blocks = frozenset({"20.0.0.0/24"})
    found = rules.new_network("Asha Rao", "a1", blocks)
    assert found is not None
    assert "20.0.0.0/24" in found.body
    assert found.key == "new_network:a1:20.0.0.0/24"
    assert rules.new_network("A", "a1", frozenset()) is None


def test_a_support_session_always_alerts_once() -> None:
    found = rules.support_session("Meera", "Asha Rao", "Checking a stuck order", "e1")
    assert found.key == f"{Alert.SUPPORT_SESSION.value}:e1"
    assert "Checking a stuck order" in found.body


def test_the_burst_window_slides_and_counts_distinct_networks_inside_it() -> None:
    old = [
        Mark(NOW - timedelta(hours=5, minutes=20 * index), f"9.9.9.{index}") for index in range(5)
    ]
    new = marks(5, timedelta(minutes=1), 3)
    assert rules.burst(old + new, rules.ALERT_WINDOW, 5, 3) == 5
    assert rules.burst(old, rules.ALERT_WINDOW, 5, 3) == 0
