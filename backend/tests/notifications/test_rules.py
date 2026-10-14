from titlecrm.modules.notifications import rules
from titlecrm.modules.notifications.rules import Channels, Kind


def test_a_saved_choice_beats_the_default() -> None:
    assert rules.channels(Kind.LEAD_FOLLOW_UP, None) == Channels(in_app=True, email=True)
    assert rules.channels(Kind.LEAD_FOLLOW_UP, Channels(False, False)) == Channels(False, False)


def test_every_kind_has_a_default_and_a_label() -> None:
    assert set(rules.DEFAULTS) == set(Kind) == set(rules.LABELS)


def test_counts_and_names_read_naturally() -> None:
    assert rules.plural(1, "lead") == "1 lead"
    assert rules.plural(3, "lead") == "3 leads"
    assert rules.names_line(["A", "B", "A"]) == "A, B"
    assert rules.names_line(["A", "B", "C", "D"]) == "A, B, C and others"


def test_an_email_ends_with_the_absolute_link() -> None:
    assert rules.email_text("Hi", "https://app.example", None) == "Hi"
    assert (
        rules.email_text("Hi", "https://app.example", "/leads")
        == "Hi\n\nhttps://app.example/leads\n"
    )
