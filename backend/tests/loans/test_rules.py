from datetime import date
from decimal import Decimal
from uuid import uuid7

from hypothesis import given
from hypothesis import strategies as st

from titlecrm.modules.loans import rules

D = Decimal
POLICY = rules.Policy(5000, 20000, 24, 900, D(20000))
CTC = D(1200000)


def terms(kind: rules.Kind, amount: str, emi: str) -> rules.Terms:
    return rules.Terms(kind, D(amount), D(emi))


def codes(found: list[rules.Refusal]) -> list[str]:
    return [p.code for p in found]


def code_of(found: rules.Refusal | None) -> str | None:
    return None if found is None else found.code


def test_limits_come_from_the_monthly_pay_on_the_staff_record() -> None:
    advance = rules.limit_for(rules.Kind.ADVANCE, CTC, POLICY)
    loan = rules.limit_for(rules.Kind.LOAN, CTC, POLICY)
    assert advance.monthly == D("100000.00")
    assert advance.limit == D("50000.00")
    assert loan.limit == D("200000.00")


def test_an_advance_over_half_the_monthly_pay_is_refused() -> None:
    found = rules.check_request(terms(rules.Kind.ADVANCE, "50000.01", "10000"), CTC, [], POLICY)
    assert codes(found) == ["loans.over_limit"]
    assert rules.check_request(terms(rules.Kind.ADVANCE, "50000", "10000"), CTC, [], POLICY) == []


def test_one_of_each_kind_at_a_time() -> None:
    found = rules.check_request(
        terms(rules.Kind.LOAN, "10000", "1000"), CTC, [rules.Kind.LOAN], POLICY
    )
    assert codes(found) == ["loans.already_open"]
    assert (
        rules.check_request(
            terms(rules.Kind.LOAN, "10000", "1000"), CTC, [rules.Kind.ADVANCE], POLICY
        )
        == []
    )


def test_no_salary_means_no_limit() -> None:
    found = rules.check_request(terms(rules.Kind.LOAN, "10000", "1000"), D(0), [], POLICY)
    assert codes(found) == ["loans.no_ctc"]


def test_repayment_cannot_run_past_the_longest_term() -> None:
    found = rules.check_request(terms(rules.Kind.LOAN, "100000", "1000"), CTC, [], POLICY)
    assert codes(found) == ["loans.too_long"]


def test_the_instalment_cannot_exceed_the_amount() -> None:
    found = rules.check_request(terms(rules.Kind.LOAN, "1000", "2000"), CTC, [], POLICY)
    assert codes(found) == ["loans.emi_over_amount"]


def test_nobody_decides_their_own_request() -> None:
    me = uuid7()
    refusal = rules.check_decider(rules.Move.APPROVE, me, [me])
    assert code_of(refusal) == "permissions.own_request"
    for move in (rules.Move.PAUSE, rules.Move.RESUME):
        assert code_of(rules.check_decider(move, me, [me])) == "permissions.own_request"
        assert rules.check_decider(move, uuid7(), [me]) is None
    assert rules.check_decider(rules.Move.CANCEL, me, [me]) is None
    assert rules.check_decider(rules.Move.APPROVE, uuid7(), [me]) is None


def test_a_move_checks_the_state_it_moves_from() -> None:
    refusal = rules.check_move(rules.Move.APPROVE, rules.Status.ACTIVE, rules.Kind.LOAN)
    assert code_of(refusal) == "loans.state"
    assert rules.check_move(rules.Move.RESUME, rules.Status.PAUSED, rules.Kind.LOAN) is None


def test_an_instalment_falls_due_in_the_month_after_the_loan_is_taken() -> None:
    taken = date(2026, 8, 20)
    assert not rules.is_due(taken, "2026-08")
    assert rules.is_due(taken, "2026-09")


def test_the_last_instalment_is_only_what_is_left() -> None:
    assert rules.due_amount(D(1000), D(2500), D(2000)) == D(500)
    assert rules.due_amount(D(1000), D(2500), D(2500)) == D(0)


def test_the_schedule_ends_on_the_remainder_and_rolls_over_the_year() -> None:
    rows = rules.schedule(
        terms(rules.Kind.ADVANCE, "2500", "1000"), date(2026, 11, 5), [], None, POLICY
    )
    assert [(r.period, r.amount) for r in rows] == [
        ("2026-12", D(1000)),
        ("2027-01", D(1000)),
        ("2027-02", D(500)),
    ]


def test_recovered_months_lead_the_schedule_as_paid() -> None:
    rows = rules.schedule(
        terms(rules.Kind.ADVANCE, "2500", "1000"),
        date(2026, 8, 5),
        [("2026-09", D(1000))],
        None,
        POLICY,
    )
    assert [(r.period, r.paid) for r in rows] == [
        ("2026-09", True),
        ("2026-10", False),
        ("2026-11", False),
    ]
    assert rows[1].opening == D(1500)


def test_perquisite_is_benchmark_interest_on_the_opening_balance_of_large_loans() -> None:
    rows = rules.schedule(
        terms(rules.Kind.LOAN, "120000", "60000"), date(2026, 8, 5), [], None, POLICY
    )
    assert rows[0].perquisite == D("900.00")
    assert rows[1].perquisite == D("450.00")
    small = rules.schedule(
        terms(rules.Kind.LOAN, "20000", "10000"), date(2026, 8, 5), [], None, POLICY
    )
    assert {r.perquisite for r in small} == {D(0)}
    advance = rules.schedule(
        terms(rules.Kind.ADVANCE, "40000", "20000"), date(2026, 8, 5), [], None, POLICY
    )
    assert {r.perquisite for r in advance} == {D(0)}


@given(
    amount=st.integers(min_value=1, max_value=500000),
    parts=st.integers(min_value=1, max_value=60),
)
def test_a_schedule_always_repays_exactly_the_amount(amount: int, parts: int) -> None:
    emi = max(1, amount // parts)
    rows = rules.schedule(
        terms(rules.Kind.LOAN, str(amount), str(emi)), date(2026, 8, 5), [], None, POLICY
    )
    assert sum((r.amount for r in rows), D(0)) == D(amount)
    assert len(rows) == rules.months_needed(D(amount), D(emi))


def test_the_next_instalment_month_follows_the_status_and_the_recoveries() -> None:
    today = date(2026, 12, 9)
    taken = date(2026, 8, 20)
    left = D(4000)
    assert rules.next_due(rules.Status.REQUESTED, None, [], D(10000), today) == "2027-01"
    assert rules.next_due(rules.Status.ACTIVE, taken, [], left, today) == "2026-09"
    assert rules.next_due(rules.Status.ACTIVE, taken, ["2026-10"], left, today) == "2026-11"
    assert rules.next_due(rules.Status.PAUSED, taken, ["2026-12"], left, today) == "2027-01"
    assert rules.next_due(rules.Status.ACTIVE, taken, ["2026-10"], D(0), today) is None
    for done in (rules.Status.REJECTED, rules.Status.CANCELLED, rules.Status.CLOSED):
        assert rules.next_due(done, taken, ["2026-10"], left, today) is None


def test_a_month_whose_run_was_approved_while_the_loan_was_paused_is_skipped() -> None:
    today = date(2026, 12, 9)
    taken = date(2026, 9, 20)
    left = D(4000)
    for status in (rules.Status.ACTIVE, rules.Status.PAUSED):
        assert rules.next_due(status, taken, ["2026-10", "2026-11"], left, today) == "2026-12"
    assert rules.next_due(rules.Status.ACTIVE, taken, ["2026-10", "2026-09"], left, today) == (
        "2026-11"
    )
    rows = rules.schedule(
        terms(rules.Kind.ADVANCE, "10000", "6000"), taken, [("2026-10", D(6000))], "2026-11", POLICY
    )
    assert [(r.period, r.amount, r.paid) for r in rows] == [
        ("2026-10", D(6000), True),
        ("2026-12", D(4000), False),
    ]
