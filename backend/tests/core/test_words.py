import pytest

from titlecrm.core.words import bare, closest, digits, search_words, starts_word, words


def test_a_name_is_read_the_same_whatever_its_quotes_and_punctuation() -> None:
    assert words("O\u2019Donnell, Margaret") == ("odonnell", "margaret")
    assert words("O'Donnell, Margaret") == ("odonnell", "margaret")
    assert words("Anita R. Desai-Kapoor") == ("anita", "r", "desai", "kapoor")


def test_one_letter_words_are_not_searched_for() -> None:
    assert search_words("Anita R. Desai-Kapoor") == ("anita", "desai", "kapoor")


def test_only_the_first_eight_distinct_words_are_searched_for() -> None:
    typed = "one two two three four five six seven eight nine ten"
    assert search_words(typed) == ("one", "two", "three", "four", "five", "six", "seven", "eight")


def test_an_identifier_loses_everything_but_letters_and_digits() -> None:
    assert bare("12-034-567-000") == "12034567000"
    assert bare("HW-25-1187") == "hw251187"
    assert digits("ORD-04821") == "04821"


def test_a_word_starts_a_text_when_it_starts_any_word_of_it() -> None:
    assert starts_word("Hale & Whitlock LLP", "whit")
    assert not starts_word("Hale & Whitlock LLP", "lock")


def test_a_misspelt_word_is_read_as_the_one_word_within_reach() -> None:
    assert closest("whitlok", ["Hale & Whitlock LLP"]) == "whitlock"
    assert closest("whitlock", ["Hale & Whitlock LLP"]) == "whitlock"


@pytest.mark.parametrize("typed", ["abc", "4821x", "ab1cd", "whit"])
def test_short_or_numbered_words_are_never_corrected(typed: str) -> None:
    assert closest(typed, ["Hale & Whitlock LLP", "abcd 4821"]) is None


def test_a_word_too_far_from_every_text_is_left_alone() -> None:
    assert closest("whitlock", ["Larkspur County"]) is None


def test_seven_letters_may_be_two_edits_away_and_shorter_words_one() -> None:
    assert closest("whitlck", ["whitlock"]) == "whitlock"
    assert closest("whtlock", ["Whitlock"]) == "whitlock"
    assert closest("delgdo", ["Delgado"]) == "delgado"
    assert closest("kapor", ["Kapoor"]) == "kapoor"
    assert closest("kapr", ["Kapoor"]) is None
