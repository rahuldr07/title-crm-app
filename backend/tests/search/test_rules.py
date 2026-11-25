from datetime import date

import pytest

from titlecrm.modules.search.rules import corrections, day_of, together

MONDAY = date(2026, 11, 23)


def test_yesterday_is_the_day_before() -> None:
    assert day_of("yesterday", MONDAY) == date(2026, 11, 22)


@pytest.mark.parametrize(
    ("typed", "expected"),
    [
        ("tue", date(2026, 11, 17)),
        ("mon", date(2026, 11, 16)),
        ("sun", date(2026, 11, 22)),
        ("sat", date(2026, 11, 21)),
        ("fri", date(2026, 11, 20)),
        ("wed", date(2026, 11, 18)),
        ("thu", date(2026, 11, 19)),
    ],
)
def test_a_weekday_is_the_latest_such_day_before_today(typed: str, expected: date) -> None:
    assert day_of(typed, MONDAY) == expected


def test_a_weekday_never_means_today() -> None:
    for offset in range(7):
        today = date(2026, 11, 23 + offset)
        for typed in ("mon", "tue", "wed", "thu", "fri", "sat", "sun"):
            found = day_of(typed, today)
            assert found < today
            assert (today - found).days <= 7


def test_words_keep_only_what_every_word_found() -> None:
    assert together([{1: "a", 2: "b"}, {2: "c"}]) == {2: "b"}
    assert together([{1: "a"}, {2: "c"}]) == {}
    assert together([{1: "a", 2: "b"}]) == {1: "a", 2: "b"}
    assert together([]) == {}


def test_a_word_is_corrected_towards_a_word_that_is_there() -> None:
    assert corrections(["whitlok", "farms"], ["Hale & Whitlock LLP", "Whitlock Farms"]) == [
        ("whitlok", "whitlock")
    ]
    assert corrections(["whitlock"], ["Hale & Whitlock LLP"]) == []
    assert corrections(["abc"], ["abd"]) == []
