from datetime import date, timedelta
from decimal import Decimal
from uuid import uuid7

from titlecrm.core.refusal import Refusal
from titlecrm.modules.petty_cash import rules

D = Decimal
TODAY = date(2026, 10, 14)


def line(
    voucher: int, kind: rules.EntryKind, amount: str, day: int, receipt: bool = True
) -> rules.Line:
    return rules.Line(voucher, kind, D(amount), date(2026, 10, day), receipt)


def code_of(found: Refusal | None) -> str | None:
    return None if found is None else found.code


def test_the_ledger_carries_a_running_balance_in_voucher_order() -> None:
    lines = [
        line(2, rules.EntryKind.DEBIT, "300", 2),
        line(1, rules.EntryKind.CREDIT, "1000", 2),
        line(3, rules.EntryKind.DEBIT, "200", 1),
    ]
    shown = rules.ledger(lines)
    assert [(x.line.voucher, x.before, x.after) for x in shown] == [
        (3, D(0), D(-200)),
        (1, D(-200), D(800)),
        (2, D(800), D(500)),
    ]
    assert rules.balance(lines) == D(500)


def box(held: str = "1000", limit: str = "500") -> rules.Box:
    return rules.Box(D(held), D(limit), TODAY)


def test_a_payment_over_the_ceiling_or_the_balance_is_refused() -> None:
    over = rules.check_entry(rules.Posting(rules.EntryKind.DEBIT, D(501), TODAY), box())
    assert code_of(over) == "petty_cash.over_limit"
    drawn = rules.check_entry(rules.Posting(rules.EntryKind.DEBIT, D(400), TODAY), box("300"))
    assert code_of(drawn) == "petty_cash.overdrawn"
    assert rules.check_entry(rules.Posting(rules.EntryKind.DEBIT, D(500), TODAY), box()) is None


def test_a_top_up_has_no_ceiling_and_a_future_entry_is_refused() -> None:
    assert rules.check_entry(rules.Posting(rules.EntryKind.CREDIT, D(9000), TODAY), box()) is None
    future = rules.check_entry(
        rules.Posting(rules.EntryKind.CREDIT, D(1), date(2026, 10, 15)), box()
    )
    assert code_of(future) == "petty_cash.future"


def test_the_custodian_never_counts_their_own_box() -> None:
    me = uuid7()
    refusal = rules.check_counter(me, me)
    assert code_of(refusal) == "permissions.own_box"
    assert rules.check_counter(uuid7(), me) is None
    assert code_of(rules.check_counter(me, None)) == "petty_cash.custodian_no_account"


def test_a_count_falls_due_after_the_interval() -> None:
    assert rules.count_due(None, TODAY, 7)
    assert not rules.count_due(date(2026, 10, 8), TODAY, 7)
    assert rules.count_due(date(2026, 10, 7), TODAY, 7)


def test_unvouched_payments_are_debits_without_a_receipt() -> None:
    lines = [
        line(1, rules.EntryKind.DEBIT, "10", 1, receipt=False),
        line(2, rules.EntryKind.DEBIT, "10", 1),
        line(3, rules.EntryKind.CREDIT, "10", 1, receipt=False),
    ]
    assert [x.voucher for x in rules.unvouched(lines)] == [1]


def test_a_credit_cannot_take_the_box_past_its_ceiling() -> None:
    full = rules.Box(D(4500), D(500), TODAY, D(5000))
    over = rules.check_entry(rules.Posting(rules.EntryKind.CREDIT, D(501), TODAY), full)
    assert code_of(over) == "petty_cash.over_float"
    assert rules.check_entry(rules.Posting(rules.EntryKind.CREDIT, D(500), TODAY), full) is None
    open_ended = rules.Box(D(4500), D(500), TODAY)
    assert (
        rules.check_entry(rules.Posting(rules.EntryKind.CREDIT, D(9000), TODAY), open_ended) is None
    )


def test_an_entry_cannot_be_dated_far_back() -> None:
    old = TODAY - timedelta(days=rules.BACKDATE_DAYS + 1)
    refused = rules.check_entry(rules.Posting(rules.EntryKind.CREDIT, D(1), old), box())
    assert code_of(refused) == "petty_cash.too_old"
    edge = TODAY - timedelta(days=rules.BACKDATE_DAYS)
    assert rules.check_entry(rules.Posting(rules.EntryKind.CREDIT, D(1), edge), box()) is None


def test_a_backdated_debit_cannot_make_the_dated_ledger_negative() -> None:
    lines = (
        rules.Line(1, rules.EntryKind.CREDIT, D(100), TODAY, False),
        rules.Line(2, rules.EntryKind.CREDIT, D(100), TODAY, False),
    )
    earlier = TODAY - timedelta(days=2)
    held = rules.Box(D(200), D(500), TODAY, lines=lines)
    refused = rules.check_entry(rules.Posting(rules.EntryKind.DEBIT, D(50), earlier), held)
    assert code_of(refused) == "petty_cash.overdrawn_then"
    assert rules.check_entry(rules.Posting(rules.EntryKind.DEBIT, D(50), TODAY), held) is None


def test_the_custodian_cannot_change_while_a_count_is_due() -> None:
    assert code_of(rules.check_custodian_change(True)) == "petty_cash.count_first"
    assert rules.check_custodian_change(False) is None
