from datetime import datetime, timedelta
from typing import Any

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture
from tests.invoices.test_invoices import INVOICES, LAST_MONTH, ZONE, deliver, draft, issue
from tests.orders.test_orders import seed

__all__ = ["crew_fixture", "world_fixture"]


def payment(http: Any, invoice: dict[str, Any], amount: str, **extra: Any) -> Any:
    return http.post(
        f"{INVOICES}/{invoice['id']}/payments/add",
        json={"amount": amount, "method": "ach", **extra},
    )


def credit_note(http: Any, invoice: dict[str, Any], amount: str | None, reason: str) -> Any:
    return http.post(
        f"{INVOICES}/{invoice['id']}/credit-notes/add",
        json={"amount": amount, "reason_note": reason},
    )


def test_part_payments_and_credit_notes_settle_an_overdue_invoice(world: World) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "MGR", payment_terms_days=0)
    deliver(admin, ids)
    deliver(admin, ids)
    pending = draft(admin, ids)
    assert problem(payment(admin, pending, "5.00")) == (409, "invoices.not_issued")
    late = issue(admin, pending, issued_on=LAST_MONTH.isoformat())
    assert (late["status"], late["outstanding"], late["partly_paid"]) == ("overdue", "60.00", False)
    today = datetime.now(ZONE).date()
    assert problem(payment(admin, late, "60.01")) == (409, "invoices.overpayment")
    tomorrow = (today + timedelta(days=1)).isoformat()
    assert problem(payment(admin, late, "5.00", received_on=tomorrow)) == (
        409,
        "invoices.future_date",
    )
    early = (LAST_MONTH - timedelta(days=1)).isoformat()
    assert problem(payment(admin, late, "5.00", received_on=early)) == (
        409,
        "invoices.date_before_issue",
    )
    assert payment(admin, late, "0.00").status_code == 422

    for who in ("billing", "lead", "sales", "staff"):
        other = world.acting(who)
        assert problem(payment(other, late, "5.00")) == DENIED, who
        assert problem(credit_note(other, late, "5.00", "x")) == DENIED, who

    admin = world.acting("admin")
    part = payment(admin, late, "25.00", reference="1188")
    assert part.status_code == 201, part.text
    body = part.json()
    assert (body["status"], body["partly_paid"], body["paid"], body["outstanding"]) == (
        "overdue",
        True,
        "25.00",
        "35.00",
    )
    assert body["payments"][0]["reference"] == "1188"
    noted = credit_note(admin, late, "5.00", "Wrong county searched")
    assert noted.status_code == 201, noted.text
    assert noted.json()["credit_notes"][0]["number"] == "CN-0001"
    assert noted.json()["outstanding"] == "30.00"
    assert problem(credit_note(admin, late, "30.01", "x")) == (409, "invoices.credit_too_large")
    settled = payment(admin, late, "30.00", method="check").json()
    assert (settled["status"], settled["outstanding"], settled["partly_paid"]) == (
        "paid",
        "0.00",
        False,
    )
    assert problem(payment(admin, late, "0.01")) == (409, "invoices.overpayment")
    assert problem(credit_note(admin, late, None, "x")) == (409, "invoices.nothing_to_credit")

    other = seed(admin, "CRD")
    deliver(admin, other)
    wrong = issue(admin, draft(admin, other))
    assert wrong["status"] == "issued"
    whole = credit_note(admin, wrong, None, "Billed in error").json()
    assert (whole["status"], whole["credited"], whole["outstanding"]) == (
        "credited",
        "30.00",
        "0.00",
    )

    def listed(status: str) -> list[str]:
        return [row["id"] for row in admin.get(INVOICES, params={"status": status}).json()]

    assert listed("paid") == [late["id"]]
    assert listed("credited") == [wrong["id"]]
    assert listed("overdue") == []
    assert listed("partly_paid") == []
    reader = world.acting("billing")
    seen = reader.get(f"{INVOICES}/{late['id']}").json()
    assert [(row["amount"], row["method"]) for row in seen["payments"]] == [
        ("25.00", "ach"),
        ("30.00", "check"),
    ]
    assert problem(world.acting("lead").get(f"{INVOICES}/{late['id']}")) == DENIED
