from datetime import UTC, date, datetime, time
from uuid import uuid7
from zoneinfo import ZoneInfo

import pytest

from titlecrm.modules.attendance import rules
from titlecrm.modules.attendance.rules import DayStatus, Direction, Flag

IST = ZoneInfo("Asia/Kolkata")
US = rules.ShiftSpec("us", time(15, 30), 540)
DAY = rules.ShiftSpec("day", time(9, 30), 540)
MONDAY = date(2026, 10, 5)
LATER = datetime(2026, 10, 20, 6, 0, tzinfo=UTC)


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime(day.year, day.month, day.day, hour, minute, tzinfo=IST)


def clock(now: datetime = LATER, grace: int = 10) -> rules.Clock:
    return rules.Clock(grace, now, IST)


def mark(direction: Direction, moment: datetime) -> rules.Mark:
    return rules.Mark(direction, moment)


def test_an_overnight_shift_works_its_full_length() -> None:
    marks = [
        mark(Direction.IN, at(MONDAY, 15, 30)),
        mark(Direction.OUT, at(date(2026, 10, 6), 0, 30)),
    ]
    record = rules.day_record(MONDAY, US, marks, clock())
    assert record.worked_minutes == 540
    assert record.status is DayStatus.PRESENT
    assert record.overtime_minutes == 0
    assert record.late_minutes == 0


def test_the_overnight_shift_window_ends_the_next_morning() -> None:
    start, end = rules.window(MONDAY, US, IST)
    assert (start.hour, start.minute) == (15, 30)
    assert end.astimezone(IST).date() == date(2026, 10, 6)
    assert (end.hour, end.minute) == (0, 30)


def test_time_past_the_shift_is_overtime() -> None:
    marks = [mark(Direction.IN, at(MONDAY, 9, 30)), mark(Direction.OUT, at(MONDAY, 20, 0))]
    record = rules.day_record(MONDAY, DAY, marks, clock())
    assert record.worked_minutes == 630
    assert record.overtime_minutes == 90


@pytest.mark.parametrize(("minute", "late"), [(40, 0), (41, 11), (59, 29)])
def test_late_login_counts_only_beyond_the_grace(minute: int, late: int) -> None:
    marks = [mark(Direction.IN, at(MONDAY, 9, minute)), mark(Direction.OUT, at(MONDAY, 18, 30))]
    assert rules.day_record(MONDAY, DAY, marks, clock()).late_minutes == late


def test_late_login_is_measured_against_an_overnight_shift_start() -> None:
    marks = [
        mark(Direction.IN, at(MONDAY, 16, 15)),
        mark(Direction.OUT, at(date(2026, 10, 6), 1, 0)),
    ]
    assert rules.day_record(MONDAY, US, marks, clock()).late_minutes == 45


def test_a_missing_out_is_reported_not_guessed() -> None:
    record = rules.day_record(MONDAY, DAY, [mark(Direction.IN, at(MONDAY, 9, 30))], clock())
    assert record.status is DayStatus.MISSING_PUNCH
    assert record.missing is Direction.OUT
    assert record.worked_minutes == 0


def test_an_open_day_inside_the_window_is_in_progress() -> None:
    now = at(MONDAY, 12, 0).astimezone(UTC)
    record = rules.day_record(MONDAY, DAY, [mark(Direction.IN, at(MONDAY, 9, 30))], clock(now))
    assert record.status is DayStatus.IN_PROGRESS


def test_an_out_without_an_in_is_a_missing_in() -> None:
    record = rules.day_record(MONDAY, DAY, [mark(Direction.OUT, at(MONDAY, 18, 30))], clock())
    assert record.missing is Direction.IN
    assert record.status is DayStatus.MISSING_PUNCH


def test_no_punches_is_absent_after_the_shift_and_upcoming_before() -> None:
    assert rules.day_record(MONDAY, DAY, [], clock()).status is DayStatus.ABSENT
    before = at(MONDAY, 8, 0).astimezone(UTC)
    assert rules.day_record(MONDAY, DAY, [], clock(before)).status is DayStatus.UPCOMING
    assert rules.day_record(MONDAY, None, [], clock()).status is DayStatus.REST


def test_several_pairs_add_up() -> None:
    marks = [
        mark(Direction.IN, at(MONDAY, 9, 30)),
        mark(Direction.OUT, at(MONDAY, 13, 0)),
        mark(Direction.IN, at(MONDAY, 14, 0)),
        mark(Direction.OUT, at(MONDAY, 18, 30)),
    ]
    assert rules.day_record(MONDAY, DAY, marks, clock()).worked_minutes == 210 + 270


def test_a_punch_after_midnight_belongs_to_the_overnight_shift_day() -> None:
    shifts = {MONDAY: US}
    after_midnight = at(date(2026, 10, 6), 0, 10)
    assert rules.assign_day(after_midnight, shifts, IST) == MONDAY
    assert rules.assign_day(at(date(2026, 10, 6), 15, 0), shifts, IST) == date(2026, 10, 6)


SITE = rules.SiteSpec(uuid7(), 12.9279, 77.6271, 250)


def test_a_punch_inside_the_radius_is_at_the_site() -> None:
    placed = rules.place(12.9280, 77.6272, [SITE])
    assert placed == rules.Placement(SITE.id, None)


def test_a_punch_outside_the_radius_is_flagged_not_refused() -> None:
    placed = rules.place(12.9500, 77.6271, [SITE])
    assert placed == rules.Placement(None, Flag.OUTSIDE_SITE)


def test_a_punch_without_a_location_is_flagged_when_sites_exist() -> None:
    assert rules.place(None, None, [SITE]) == rules.Placement(None, Flag.NO_LOCATION)
    assert rules.place(None, None, []) == rules.Placement(None, None)


def test_distance_is_in_metres() -> None:
    assert 1090 < rules.metres_between(12.9279, 77.6271, 12.9378, 77.6271) < 1110


def test_nobody_decides_their_own_request() -> None:
    account, member, department = uuid7(), uuid7(), uuid7()
    lead = rules.Decider(account, member, False, frozenset({department}))
    refusal = rules.check_decider(lead, [member], frozenset({department}))
    assert refusal is not None
    assert refusal.code == "permissions.own_request"
    assert rules.check_decider(lead, [account], frozenset({department})) is not None


def test_even_an_admin_cannot_decide_their_own_request() -> None:
    account, member = uuid7(), uuid7()
    admin = rules.Decider(account, member, True, frozenset())
    assert rules.check_decider(admin, [member], frozenset()) is not None


def test_a_lead_decides_for_their_own_department_only() -> None:
    mine, other = uuid7(), uuid7()
    lead = rules.Decider(uuid7(), uuid7(), False, frozenset({mine}))
    assert rules.check_decider(lead, [uuid7()], frozenset({mine})) is None
    refusal = rules.check_decider(lead, [uuid7()], frozenset({other}))
    assert refusal is not None
    assert refusal.code == "attendance.other_department"
    assert rules.check_decider(lead, [uuid7()], frozenset()) is not None


def test_an_admin_decides_for_every_department() -> None:
    admin = rules.Decider(uuid7(), uuid7(), True, frozenset())
    assert rules.check_decider(admin, [uuid7()], frozenset({uuid7()})) is None


def test_overtime_is_limited_by_worked_time_minimum_and_monthly_cap() -> None:
    assert rules.check_overtime(60, 90, 15, 0, 1200) is None
    assert rules.check_overtime(10, 90, 15, 0, 1200) is not None
    over = rules.check_overtime(120, 90, 15, 0, 1200)
    assert over is not None
    assert over.code == "attendance.overtime_exceeds_worked"
    capped = rules.check_overtime(60, 90, 15, 1180, 1200)
    assert capped is not None
    assert capped.code == "attendance.overtime_cap"


def test_a_correction_needs_exactly_the_missing_times() -> None:
    came, left = at(MONDAY, 9, 30), at(MONDAY, 18, 30)
    assert rules.check_correction("missed_out", None, left) is None
    assert rules.check_correction("no_punch", came, left) is None
    assert rules.check_correction("missed_out", None, None) is not None
    assert rules.check_correction("missed_in", came, left) is not None
    assert rules.check_correction("no_punch", left, came) is not None
