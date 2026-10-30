from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

import pytest

from titlecrm.core.export import defuse
from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.invoices import rules

NEW_YORK = ZoneInfo("America/New_York")


def delivered(at: datetime, fee: str = "30.00") -> rules.Delivered:
    return rules.Delivered(
        uuid7(), "ORD-00001", None, "12 Elm St", "Albany", "NY", at, Decimal(fee)
    )


def test_one_and_a_half_cents_of_a_half_cent_rounds_up_not_down() -> None:
    assert rules.line_amount(Decimal("1.005"), 1) == Decimal("1.01")
    assert rules.total_of([Decimal("0.10")] * 3) == Decimal("0.30")
    assert rules.total_of([Decimal("1.005"), Decimal("1.005")]) == Decimal("2.01")


def test_floats_would_have_lost_the_half_cent() -> None:
    assert round(1.005, 2) == 1.0
    assert rules.line_amount(Decimal("1.005"), 1) != Decimal(str(round(1.005, 2)))


def test_terms_set_the_due_date() -> None:
    assert rules.due_on(date(2026, 10, 15), 30) == date(2026, 11, 14)
    assert rules.due_on(date(2026, 10, 15), 0) == date(2026, 10, 15)


def position(
    *,
    issued: bool = True,
    voided: bool = False,
    paid: str = "0.00",
    credited: str = "0.00",
    due: date | None = date(2026, 11, 14),
) -> rules.Position:
    return rules.Position(issued, voided, Decimal("100.00"), Decimal(paid), Decimal(credited), due)


@pytest.mark.parametrize(
    ("changes", "today", "expected"),
    [
        ({"issued": False, "due": None}, date(2026, 12, 1), "draft"),
        ({"issued": False, "voided": True, "due": None}, date(2026, 12, 1), "void"),
        ({}, date(2026, 11, 14), "issued"),
        ({}, date(2026, 11, 15), "overdue"),
        ({"paid": "40.00"}, date(2026, 11, 14), "partly_paid"),
        ({"paid": "40.00"}, date(2026, 11, 15), "overdue"),
        ({"paid": "100.00"}, date(2027, 1, 1), "paid"),
        ({"paid": "60.00", "credited": "40.00"}, date(2027, 1, 1), "paid"),
        ({"credited": "100.00"}, date(2027, 1, 1), "credited"),
        ({"credited": "100.00", "due": date(2026, 1, 1)}, date(2027, 1, 1), "credited"),
        ({"paid": "1.00", "credited": "99.00"}, date(2027, 1, 1), "paid"),
    ],
)
def test_status_is_computed_from_payments_credits_and_the_due_date(
    changes: dict[str, Any], today: date, expected: str
) -> None:
    assert rules.standing(position(**changes), today).value == expected


def test_a_monthly_draft_takes_the_orders_delivered_in_the_clients_month() -> None:
    late_oct_utc = delivered(datetime(2026, 11, 1, 2, 0, tzinfo=UTC))
    october = delivered(datetime(2026, 10, 15, 12, 0, tzinfo=UTC))
    november = delivered(datetime(2026, 11, 3, 12, 0, tzinfo=UTC))
    chosen = rules.plan_draft(
        [late_oct_utc, october, november],
        every_order=False,
        month="2026-10",
        order_id=None,
        tz=NEW_YORK,
    )
    assert chosen == [late_oct_utc, october]


def test_planning_refusals() -> None:
    held = delivered(datetime(2026, 10, 15, tzinfo=UTC))

    def plan(
        *, every_order: bool = False, month: str | None = None, order_id: UUID | None = None
    ) -> Refusal:
        found = rules.plan_draft(
            [held], every_order=every_order, month=month, order_id=order_id, tz=NEW_YORK
        )
        assert isinstance(found, Refusal)
        return found

    assert plan().code == "invoices.month_needed"
    assert plan(month="2026-09").code == "invoices.nothing_to_bill"
    assert plan(month="2026-10", order_id=held.order_id).code == "invoices.month_needed"
    assert plan(every_order=True).code == "invoices.order_needed"
    assert plan(every_order=True, order_id=uuid7()).code == "invoices.not_billable"
    assert rules.plan_draft(
        [held], every_order=True, month=None, order_id=held.order_id, tz=NEW_YORK
    ) == [held]


def test_payment_and_credit_limits() -> None:
    today = date(2026, 10, 15)
    owed = Decimal("50.00")
    ok = rules.check_payment
    assert ok(Decimal("50.00"), owed, today, today, today) is None
    assert ok(Decimal("50.01"), owed, today, today, today) == Refusal(
        RefusalKind.CONFLICT,
        "invoices.overpayment",
        "That is more than the 50.00 still owed on this invoice.",
    )
    assert ok(Decimal("0"), owed, today, today, today) is not None
    assert ok(Decimal("1"), owed, date(2026, 10, 16), today, today) is not None
    assert rules.credit_amount(None, owed) == owed
    assert rules.credit_amount(Decimal("20.00"), owed) == Decimal("20.00")
    too_big = rules.credit_amount(Decimal("50.01"), owed)
    assert isinstance(too_big, Refusal)
    assert too_big.code == "invoices.credit_too_large"
    nothing = rules.credit_amount(None, Decimal("0.00"))
    assert isinstance(nothing, Refusal)
    assert nothing.code == "invoices.nothing_to_credit"


def test_a_partly_paid_invoice_keeps_its_flag_when_it_is_overdue() -> None:
    late = position(paid="40.00")
    assert rules.standing(late, date(2026, 12, 1)) is rules.InvoiceStatus.OVERDUE
    assert rules.is_partly_paid(late)
    assert not rules.is_partly_paid(position())
    assert not rules.is_partly_paid(position(paid="100.00"))
    assert not rules.is_partly_paid(position(issued=False, due=None))
    assert not rules.is_partly_paid(position(voided=True))


def test_dates_are_bounded_by_today_the_previous_month_and_the_issue_date() -> None:
    today = date(2026, 10, 15)
    assert rules.earliest_issue(today) == date(2026, 9, 1)
    assert rules.earliest_issue(date(2026, 1, 20)) == date(2025, 12, 1)
    ok = rules.check_issue
    assert ok(Decimal("1.00"), date(2026, 9, 1), today) is None
    old = ok(Decimal("1.00"), date(2026, 8, 31), today)
    assert old is not None
    assert old.code == "invoices.date_too_old"
    issued = date(2026, 10, 1)
    assert rules.check_payment(Decimal("1"), Decimal("5"), issued, issued, today) is None
    early = rules.check_payment(Decimal("1"), Decimal("5"), date(2026, 9, 30), issued, today)
    assert early is not None
    assert early.code == "invoices.date_before_issue"
    assert rules.check_credit_date(issued, issued, today) is None
    assert rules.check_credit_date(date(2026, 9, 30), issued, today) is not None
    assert rules.check_credit_date(date(2026, 10, 16), issued, today) is not None


def test_a_cell_that_could_run_as_a_formula_is_quoted_whatever_precedes_it() -> None:
    for risky in (
        "=1+1",
        "+1",
        "-1",
        "@SUM(A1)",
        " =1",
        "\n=1",
        "\t=1",
        "\r=1",
        "\x00=1",
        "\x1f@x",
    ):
        assert defuse(risky).startswith("'"), risky
    for safe in ("Acme", "A=B", "", "12.50", "'=1"):
        assert defuse(safe) == safe
