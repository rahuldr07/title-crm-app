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


@pytest.mark.parametrize(
    ("days", "bucket"),
    [
        (0, "not_yet_due"),
        (1, "days_1_30"),
        (30, "days_1_30"),
        (31, "days_31_60"),
        (60, "days_31_60"),
        (61, "days_61_90"),
        (90, "days_61_90"),
        (91, "over_90"),
        (400, "over_90"),
    ],
)
def test_ageing_buckets_close_on_their_last_day(days: int, bucket: str) -> None:
    assert rules.age_bucket(days).value == bucket


def test_days_past_due_start_the_day_after_the_due_date() -> None:
    due = date(2026, 11, 14)
    assert rules.days_past_due(due, date(2026, 11, 1)) == 0
    assert rules.days_past_due(due, due) == 0
    assert rules.days_past_due(due, date(2026, 11, 15)) == 1
    assert rules.days_past_due(due, date(2027, 2, 12)) == 90


def test_sending_needs_an_issued_unsent_invoice_and_a_billing_email() -> None:
    def code(
        number: str | None = "INV-2026-0001",
        sent_on: date | None = None,
        email: str | None = "a@b.co",
    ) -> str | None:
        found = rules.check_send(number=number, sent_on=sent_on, client="NTC", email=email)
        return found.code if found else None

    assert code() is None
    assert code(number=None) == "invoices.not_issued"
    assert code(sent_on=date(2026, 11, 2)) == "invoices.already_sent"
    assert code(email=None) == "invoices.no_billing_email"
    assert code(email="") == "invoices.no_billing_email"
    refused = rules.check_send(
        number="INV-2026-0001", sent_on=date(2026, 11, 2), client="NTC", email=None
    )
    assert refused is not None
    assert refused.detail == "INV-2026-0001 was already sent on 2026-11-02."
    missing = rules.check_send(number="INV-2026-0001", sent_on=None, client="NTC", email=None)
    assert missing is not None
    assert missing.detail == "NTC has no billing email — add one on the client first."


def billed(number: str, issued: date, total: str, balance: str, due: date) -> rules.Billed:
    return rules.Billed(
        uuid7(), number, issued, "2026-10", 2, Decimal(total), due, Decimal(balance)
    )


def test_a_statement_runs_a_balance_in_date_order_with_charges_first_on_a_day() -> None:
    first = billed("INV-2026-0001", date(2026, 10, 1), "100.00", "0.00", date(2026, 10, 31))
    second = billed("INV-2026-0002", date(2026, 10, 20), "60.00", "35.00", date(2026, 11, 19))
    third = billed("INV-2026-0003", date(2026, 9, 1), "40.00", "40.00", date(2026, 10, 1))
    made = rules.statement(
        [first, second, third],
        [
            rules.Received(
                first.invoice_id,
                first.number,
                date(2026, 10, 20),
                rules.PaymentMethod.ACH,
                "1188",
                Decimal("70.00"),
            ),
            rules.Received(
                second.invoice_id,
                second.number,
                date(2026, 10, 25),
                rules.PaymentMethod.CHECK,
                None,
                Decimal("25.00"),
            ),
        ],
        [
            rules.Credited(
                first.invoice_id,
                first.number,
                date(2026, 10, 5),
                "CN-0001",
                "Wrong county",
                Decimal("30.00"),
            )
        ],
        date(2026, 11, 6),
    )
    assert [(line.on.isoformat(), line.kind.value, line.running) for line in made.lines] == [
        ("2026-09-01", "invoice", Decimal("40.00")),
        ("2026-10-01", "invoice", Decimal("140.00")),
        ("2026-10-05", "credit_note", Decimal("110.00")),
        ("2026-10-20", "invoice", Decimal("170.00")),
        ("2026-10-20", "payment", Decimal("100.00")),
        ("2026-10-25", "payment", Decimal("75.00")),
    ]
    assert made.lines[1].description == "Invoice INV-2026-0001 · 2026-10 · 2 orders"
    assert made.lines[2].description == "Credit note CN-0001 on INV-2026-0001 · Wrong county"
    assert made.lines[4].description == "Payment on INV-2026-0001 · ACH 1188"
    assert made.lines[5].description == "Payment on INV-2026-0002 · CHECK"
    assert made.owed == Decimal("75.00")
    assert [(item.invoice.number, item.days_late) for item in made.open] == [
        ("INV-2026-0003", 36),
        ("INV-2026-0002", 0),
    ]
    assert made.overdue == Decimal("40.00")


def test_an_empty_statement_owes_nothing() -> None:
    made = rules.statement([], [], [], date(2026, 11, 6))
    assert (made.lines, made.open, made.owed, made.overdue) == (
        [],
        [],
        Decimal("0.00"),
        Decimal("0.00"),
    )


def test_a_line_carries_the_product_of_its_order() -> None:
    order = rules.Delivered(
        uuid7(),
        "ORD-00002",
        "F-9",
        "12 Elm St",
        "Albany",
        "NY",
        datetime(2026, 10, 15, 12, 0, tzinfo=UTC),
        Decimal("30.00"),
        "FS",
        "Full search",
    )
    line = rules.line_for(order)
    assert (line.product_code, line.product_name, line.amount) == (
        "FS",
        "Full search",
        Decimal("30.00"),
    )
    assert rules.line_for(delivered(datetime(2026, 10, 15, tzinfo=UTC))).product_code is None


def test_lines_group_by_product_and_price_with_lines_of_no_product_last() -> None:
    def line(code: str | None, unit: str) -> rules.ProductLine:
        return rules.ProductLine(
            code, f"Name {code}" if code else None, 1, Decimal(unit), Decimal(unit)
        )

    grouped = rules.group_lines(
        [
            line("FS", "30.00"),
            line(None, "20.00"),
            line("40Y", "45.00"),
            line("FS", "30.00"),
            line("FS", "35.50"),
            line("FS", "30.00"),
        ]
    )
    assert [
        (g.product_code, g.product_name, g.quantity, g.unit_amount, g.amount) for g in grouped
    ] == [
        ("40Y", "Name 40Y", 1, Decimal("45.00"), Decimal("45.00")),
        ("FS", "Name FS", 3, Decimal("30.00"), Decimal("90.00")),
        ("FS", "Name FS", 1, Decimal("35.50"), Decimal("35.50")),
        (None, None, 1, Decimal("20.00"), Decimal("20.00")),
    ]
    assert rules.group_lines([]) == []
