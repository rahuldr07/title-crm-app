from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid7

import pytest

from titlecrm.core.refusal import RefusalKind
from titlecrm.modules.chat import rules
from titlecrm.modules.chat.rules import Code, PresenceFacts, State, Zone

NOW = datetime(2026, 10, 14, 6, 0, tzinfo=UTC)
ME = uuid7()
YOU = uuid7()
NOBODY = PresenceFacts(None, None, None, None, None, None)


def edit(
    created: datetime, *, editor: UUID = ME, removed: bool = False, body: str = "ok"
) -> rules.Edit:
    return rules.Edit(ME, editor, created, removed, body, False)


def test_every_code_has_words_and_the_codes_match_the_contract() -> None:
    assert {code.value for code in Code} == {
        "chat.not_member",
        "chat.read_only",
        "chat.edit_window",
        "chat.too_long",
        "chat.group_full",
        "chat.order_hidden",
        "chat.order_work",
        "chat.no_group_permission",
        "chat.too_fast",
        "chat.duplicate_mismatch",
    }
    for code in Code:
        found = rules.refusal(code)
        assert found.code == code
        assert found.detail.endswith(".")
        assert "{" not in found.detail


@pytest.mark.parametrize(
    ("code", "kind"),
    [
        (Code.NOT_MEMBER, RefusalKind.FORBIDDEN),
        (Code.READ_ONLY, RefusalKind.FORBIDDEN),
        (Code.EDIT_WINDOW, RefusalKind.CONFLICT),
        (Code.TOO_LONG, RefusalKind.INVALID),
        (Code.GROUP_FULL, RefusalKind.CONFLICT),
        (Code.ORDER_HIDDEN, RefusalKind.FORBIDDEN),
        (Code.ORDER_WORK, RefusalKind.FORBIDDEN),
        (Code.NO_GROUP_PERMISSION, RefusalKind.FORBIDDEN),
        (Code.TOO_FAST, RefusalKind.CONFLICT),
        (Code.DUPLICATE_MISMATCH, RefusalKind.CONFLICT),
    ],
)
def test_each_refusal_has_its_kind(code: Code, kind: RefusalKind) -> None:
    assert rules.refusal(code).kind is kind


def test_the_group_refusal_names_the_lead() -> None:
    assert (
        "Ask Lata Lead to make one" in rules.refusal(Code.NO_GROUP_PERMISSION, "Lata Lead").detail
    )
    assert "Ask your lead" in rules.refusal(Code.NO_GROUP_PERMISSION).detail


def test_posting_needs_membership_and_announcements_need_an_announcer() -> None:
    assert rules.may_post(rules.Post(False, "group", True)) == rules.refusal(Code.NOT_MEMBER)
    assert rules.may_post(rules.Post(True, rules.ANNOUNCE, False)) == rules.refusal(Code.READ_ONLY)
    assert rules.may_post(rules.Post(True, rules.ANNOUNCE, True)) is None
    assert rules.may_post(rules.Post(True, "room", False)) is None


def test_a_body_is_one_to_four_thousand_characters_and_names_no_hidden_order() -> None:
    assert rules.body_refusal("   ", False) == rules.refusal(Code.TOO_LONG)
    assert rules.body_refusal("x" * 4001, False) == rules.refusal(Code.TOO_LONG)
    assert rules.body_refusal("x" * 4000, False) is None
    assert rules.body_refusal("see #ORD-1", True) == rules.refusal(Code.ORDER_HIDDEN)


def test_the_edit_window_is_fifteen_minutes_inclusive() -> None:
    assert rules.may_edit(edit(NOW - timedelta(minutes=15)), NOW) is None
    late = edit(NOW - timedelta(minutes=15, microseconds=1))
    assert rules.may_edit(late, NOW) == rules.refusal(Code.EDIT_WINDOW)


def test_only_the_author_edits_a_live_message() -> None:
    assert rules.may_edit(edit(NOW, editor=YOU), NOW) == rules.refusal(Code.EDIT_WINDOW)
    assert rules.may_edit(edit(NOW, removed=True), NOW) == rules.refusal(Code.EDIT_WINDOW)
    assert rules.may_edit(edit(NOW, body=""), NOW) == rules.refusal(Code.TOO_LONG)
    hidden = rules.Edit(ME, ME, NOW, False, "#ORD-9", True)
    assert rules.may_edit(hidden, NOW) == rules.refusal(Code.ORDER_HIDDEN)


def test_removing_someone_elses_direct_message_is_refused() -> None:
    assert rules.may_remove(ME, YOU, rules.DIRECT) == rules.refusal(Code.NOT_MEMBER)
    assert rules.may_remove(ME, ME, rules.DIRECT) is None
    assert rules.may_remove(ME, YOU, "group") is None


def test_pair_orders_the_two_ids_whichever_way_round() -> None:
    a, b = sorted([uuid7(), uuid7()])
    assert rules.pair(a, b) == (a, b)
    assert rules.pair(b, a) == (a, b)


def test_mentions_match_the_longest_name_first_and_whole_words_only() -> None:
    asha, asha_rao, ravi = uuid7(), uuid7(), uuid7()
    names = {asha: "Asha", asha_rao: "Asha Rao", ravi: "Ravi"}
    assert rules.mentions("hi @Asha Rao", (), names) == (asha_rao,)
    assert rules.mentions("hi @Asha and @Asha Rao", (), names) == (asha_rao, asha)
    assert rules.mentions("hi @Ravikumar", (), names) == ()
    assert rules.mentions("hi @Ravi2", (), names) == ()
    assert rules.mentions("hi @Ravi, thanks", (), names) == (ravi,)
    assert rules.mentions("mail ravi@x.com", (), names) == ()


def test_here_names_everyone_on_the_clock_once() -> None:
    asha, ravi = uuid7(), uuid7()
    names = {asha: "Asha", ravi: "Ravi"}
    assert rules.mentions("@here and @Asha", [asha, ravi], names) == (asha, ravi)
    assert rules.mentions("@heresy", [asha], names) == ()


def test_order_numbers_are_upper_cased_and_unique() -> None:
    found = rules.order_numbers("see #ord-00012, ORD-00012 and ORD-7 and #A1")
    assert found == ("ORD-00012", "ORD-7", "A1")
    assert rules.order_numbers("no orders, # here or xORD-1") == ()


def test_the_rate_limit_refuses_the_twenty_first_message_in_a_minute() -> None:
    assert not rules.too_fast(19)
    assert rules.too_fast(20)


def test_a_retry_matches_on_conversation_and_trimmed_body() -> None:
    c = uuid7()
    assert rules.same_retry(rules.Sent(c, "hello"), rules.Sent(c, " hello \n"))
    assert not rules.same_retry(rules.Sent(c, "hello"), rules.Sent(c, "hello!"))
    assert not rules.same_retry(rules.Sent(c, "hello"), rules.Sent(uuid7(), "hello"))


def test_presence_on_leave() -> None:
    facts = PresenceFacts(NOW, None, "Search", "ORD-1", date(2026, 10, 16), None)
    view = rules.presence(facts, Zone.IST, NOW)
    assert view == rules.PresenceView(State.LEAVE, "On leave until Fri 16 Oct")


def test_presence_on_break() -> None:
    facts = PresenceFacts(NOW, NOW - timedelta(minutes=10), "Search", None, None, None)
    view = rules.presence(facts, Zone.IST, NOW)
    assert view == rules.PresenceView(State.BREAK, "On break since 11:20 AM IST")


def test_presence_working_with_and_without_a_visible_order() -> None:
    shown = PresenceFacts(NOW, None, "Typing QC", "ORD-00012", None, None)
    assert rules.presence(shown, Zone.IST, NOW).sentence == "Working on ORD-00012 · Typing QC"
    hidden = PresenceFacts(NOW, None, "Typing QC", None, None, None)
    assert rules.presence(hidden, Zone.IST, NOW) == rules.PresenceView(
        State.WORKING, "Working on an order"
    )


def test_presence_checked_in_in_either_zone() -> None:
    facts = PresenceFacts(NOW, None, None, None, None, None)
    assert rules.presence(facts, Zone.IST, NOW) == rules.PresenceView(
        State.IN, "Checked in at 11:30 AM IST"
    )
    assert rules.presence(facts, Zone.ET, NOW).sentence == "Checked in at 2:00 AM ET"


def test_presence_off_shift_with_and_without_a_next_shift() -> None:
    assert rules.presence(NOBODY, Zone.IST, NOW) == rules.PresenceView(State.OFF, "Off shift")
    today = replace_back(NOW + timedelta(hours=4))
    assert rules.presence(today, Zone.IST, NOW).sentence == "Off shift · back at 3:30 PM IST"
    later = replace_back(NOW + timedelta(days=2))
    sentence = rules.presence(later, Zone.IST, NOW).sentence
    assert sentence == "Off shift · back Fri 16 Oct at 11:30 AM IST"


def replace_back(at: datetime) -> PresenceFacts:
    return PresenceFacts(None, None, None, None, None, at)
