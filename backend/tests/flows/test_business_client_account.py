from datetime import datetime
from uuid import uuid7

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture
from tests.invoices.test_invoices import INVOICES, LAST_MONTH, ZONE, deliver, draft, issue
from tests.orders.test_orders import seed

__all__ = ["crew_fixture", "world_fixture"]


def test_a_clients_account_shows_its_figures_invoices_and_statement(world: World) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "MGR", payment_terms_days=0, billing_email="ap@mgr.example")
    other = seed(admin, "OTH")
    deliver(admin, other)
    issue(admin, draft(admin, other))
    deliver(admin, ids)
    deliver(admin, ids)
    first = issue(admin, draft(admin, ids), issued_on=LAST_MONTH.isoformat())
    paid = admin.post(
        f"{INVOICES}/{first['id']}/payments/add",
        json={"amount": "20.00", "method": "ach", "reference": "1188"},
    )
    assert paid.status_code == 201, paid.text
    deliver(admin, ids)
    second = issue(admin, draft(admin, ids))
    deliver(admin, ids)
    mine = {"client_id": ids["client_id"]}

    figures = admin.get(f"{INVOICES}/glance", params=mine).json()
    assert (figures["invoices"], figures["orders"], figures["billed"], figures["paid"]) == (
        2,
        3,
        "90.00",
        "20.00",
    )
    assert (figures["owed"], figures["overdue"], figures["overdue_invoices"]) == (
        "70.00",
        "40.00",
        1,
    )
    assert (figures["unbilled_orders"], figures["unbilled_amount"]) == (1, "30.00")
    tab = admin.get(INVOICES, params=mine).json()
    assert {row["id"] for row in tab} == {first["id"], second["id"]}
    assert {row["status"] for row in tab} == {"overdue", "issued"}

    statement = admin.get(f"{INVOICES}/statement", params=mine).json()
    assert (statement["client_code"], statement["owed"], statement["overdue"]) == (
        "MGR",
        "70.00",
        "40.00",
    )
    assert [line["running"] for line in statement["lines"]] == ["60.00", "90.00", "70.00"]
    assert statement["lines"][2]["description"] == f"Payment on {first['number']} · ACH 1188"
    today = datetime.now(ZONE).date()
    assert [(item["number"], item["balance"], item["days_late"]) for item in statement["open"]] == [
        (first["number"], "40.00", (today - LAST_MONTH).days),
        (second["number"], "30.00", 0),
    ]

    billing = world.acting("billing")
    assert billing.get(f"{INVOICES}/statement", params=mine).json() == statement
    assert billing.get(f"{INVOICES}/glance", params=mine).json() == figures
    for who in ("lead", "sales", "staff"):
        blind = world.acting(who)
        assert problem(blind.get(f"{INVOICES}/statement", params=mine)) == DENIED, who
        assert problem(blind.get(f"{INVOICES}/glance", params=mine)) == DENIED, who
        assert problem(blind.get(INVOICES, params=mine)) == DENIED, who
    admin = world.acting("admin")
    unknown = admin.get(f"{INVOICES}/statement", params={"client_id": str(uuid7())})
    assert problem(unknown) == (404, "clients.client_not_found")

    admin.post(f"{INVOICES}/{first['id']}/payments/add", json={"amount": "40.00", "method": "wire"})
    admin.post(
        f"{INVOICES}/{second['id']}/credit-notes/add",
        json={"reason_note": "Goodwill", "amount": None},
    )
    issue(admin, draft(admin, ids))
    closed = admin.get(f"{INVOICES}/glance", params=mine).json()
    assert (closed["unbilled_orders"], closed["owed"], closed["overdue"]) == (0, "30.00", "0.00")
    final = admin.get(f"{INVOICES}/statement", params=mine).json()
    assert final["lines"][-1]["running"] == "30.00"
    assert [item["balance"] for item in final["open"]] == ["30.00"]
    assert [row["kind"] for row in final["lines"]].count("credit_note") == 1
