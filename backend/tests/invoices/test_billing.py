from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid7

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError

from tests.company.test_company import problem
from tests.invoices.test_invoices import (
    ALL,
    INVOICES,
    LAST_MONTH,
    THIS_MONTH,
    TWO_BACK,
    ZONE,
    admin,
    credit,
    deliver,
    draft,
    issue,
    move_delivery,
    pay,
)
from tests.orders.test_orders import ORDERS, create, seed
from titlecrm.core.dates import month_key
from titlecrm.modules.invoices import rules

READ_ONLY = ("invoices.view",)


def today() -> Any:
    return datetime.now(ZONE).date()


def late_bucket() -> str:
    return rules.age_bucket(rules.days_past_due(LAST_MONTH, today())).value


def overdue_invoice(http: TestClient, code: str, orders: int = 2) -> dict[str, Any]:
    ids = seed(http, code=code, payment_terms_days=0)
    for _ in range(orders):
        deliver(http, ids)
    return issue(http, draft(http, ids), issued_on=LAST_MONTH.isoformat())


def test_ageing_puts_what_each_client_owes_in_its_bucket(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    late = overdue_invoice(http, "AAA")
    assert pay(http, late, "10.00").json()["status"] == "overdue"
    fresh = seed(http, code="BBB")
    deliver(http, fresh)
    issue(http, draft(http, fresh))
    settled = overdue_invoice(http, "CCC", orders=1)
    pay(http, settled, "30.00")
    credited = overdue_invoice(http, "DDD", orders=1)
    credit(http, credited)
    shown = http.get(f"{INVOICES}/ageing").json()
    assert [(row["client_code"], row["total"], row["invoices"]) for row in shown["rows"]] == [
        ("AAA", "50.00", 1),
        ("BBB", "30.00", 1),
    ]
    assert shown["rows"][0][late_bucket()] == "50.00"
    assert shown["rows"][1]["not_yet_due"] == "30.00"
    assert shown["totals"]["total"] == "80.00"
    assert shown["totals"]["invoices"] == 2
    assert shown["totals"]["not_yet_due"] == "30.00"
    assert shown["totals"][late_bucket()] == "50.00"
    blind = admin(served, tenant, *READ_ONLY)
    assert problem(blind.get(f"{INVOICES}/ageing")) == (403, "permissions.missing")


def test_the_glance_counts_what_waits_what_is_owed_and_what_is_late(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="AAA", payment_terms_days=0)
    deliver(http, ids)

    def glance(**params: str) -> dict[str, Any]:
        found = http.get(f"{INVOICES}/glance", params=params)
        assert found.status_code == 200, found.text
        return found.json()

    first = glance()
    assert (first["unbilled_orders"], first["unbilled_amount"], first["clients_to_bill"]) == (
        1,
        "30.00",
        1,
    )
    assert (first["invoices"], first["billed"], first["owed"]) == (0, "0.00", "0.00")
    made = draft(http, ids)
    assert glance()["unbilled_orders"] == 0
    issued = issue(http, made, issued_on=LAST_MONTH.isoformat())
    owed = glance()
    assert (owed["billed"], owed["owed"], owed["overdue"], owed["overdue_invoices"]) == (
        "30.00",
        "30.00",
        "30.00",
        1,
    )
    other = seed(http, code="BBB")
    deliver(http, other)
    deliver(http, other)
    pay(http, issued, "10.00")
    after = glance()
    assert (after["paid"], after["owed"], after["overdue"], after["orders"]) == (
        "10.00",
        "20.00",
        "20.00",
        1,
    )
    assert (after["unbilled_orders"], after["unbilled_amount"], after["clients_to_bill"]) == (
        2,
        "60.00",
        1,
    )
    one = glance(client_id=other["client_id"])
    assert (one["invoices"], one["unbilled_orders"], one["owed"]) == (0, 2, "0.00")
    blind = admin(served, tenant, *READ_ONLY)
    assert problem(blind.get(f"{INVOICES}/glance")) == (403, "permissions.missing")


def test_to_bill_groups_by_client_and_month_and_names_the_draft_in_the_way(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    monthly = seed(http, code="MGR")
    early = deliver(http, monthly)
    move_delivery(
        owner, tenant, early["id"], datetime(TWO_BACK.year, TWO_BACK.month, 20, 12, tzinfo=UTC)
    )
    deliver(http, monthly)
    per_order = seed(http, code="NTC", invoices_every_order=True)
    deliver(http, per_order)
    deliver(http, per_order)

    def rows() -> list[tuple[str, str | None, int, str, bool]]:
        found = http.get(f"{INVOICES}/to-bill")
        assert found.status_code == 200, found.text
        return [
            (
                row["client_code"],
                row["month"],
                row["orders"],
                row["amount"],
                bool(row["open_draft_id"]),
            )
            for row in found.json()
        ]

    assert rows() == [
        ("MGR", month_key(TWO_BACK), 1, "30.00", False),
        ("MGR", THIS_MONTH, 1, "30.00", False),
        ("NTC", None, 2, "60.00", False),
    ]
    oldest = http.get(f"{INVOICES}/to-bill").json()[0]["oldest_delivered_at"]
    assert oldest.startswith(f"{TWO_BACK.year:04d}-{TWO_BACK.month:02d}-20")
    blocking = draft(http, monthly)
    assert ("MGR", THIS_MONTH, 1, "30.00", False) not in rows()
    deliver(http, monthly)
    shown = http.get(f"{INVOICES}/to-bill").json()
    waiting = next(row for row in shown if row["month"] == THIS_MONTH)
    assert (waiting["orders"], waiting["open_draft_id"]) == (1, blocking["id"])
    refused = http.post(
        f"{INVOICES}/drafts/add", json={"client_id": monthly["client_id"], "month": THIS_MONTH}
    )
    assert problem(refused) == (409, "invoices.already_billed")
    http.post(f"{INVOICES}/{blocking['id']}/void", json={"note": "Late order"})
    assert ("MGR", THIS_MONTH, 2, "60.00", False) in rows()
    issue(http, draft(http, monthly))
    assert [row[1] for row in rows() if row[0] == "MGR"] == [month_key(TWO_BACK)]
    blind = admin(served, tenant, *READ_ONLY)
    assert problem(blind.get(f"{INVOICES}/to-bill")) == (403, "permissions.missing")


def test_the_statement_runs_a_balance_over_invoices_payments_and_credits(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="MGR", payment_terms_days=0)
    deliver(http, ids)
    deliver(http, ids)
    first = issue(http, draft(http, ids), issued_on=LAST_MONTH.isoformat())
    paid = http.post(
        f"{INVOICES}/{first['id']}/payments/add",
        json={"amount": "20.00", "method": "ach", "reference": "1188"},
    )
    assert paid.status_code == 201, paid.text
    credit(http, first, "10.00")
    deliver(http, ids)
    second = issue(http, draft(http, ids))
    deliver(http, ids)
    http.post(f"{INVOICES}/{draft(http, ids)['id']}/void", json={"note": "Not yet"})
    shown = http.get(f"{INVOICES}/statement", params={"client_id": ids["client_id"]})
    assert shown.status_code == 200, shown.text
    body = shown.json()
    assert [
        (line["kind"], line["charge"], line["credit"], line["running"]) for line in body["lines"]
    ] == [
        ("invoice", "60.00", "0.00", "60.00"),
        ("invoice", "30.00", "0.00", "90.00"),
        ("payment", "0.00", "20.00", "70.00"),
        ("credit_note", "0.00", "10.00", "60.00"),
    ]
    assert body["lines"][2]["description"] == f"Payment on {first['number']} · ACH 1188"
    assert (
        body["lines"][3]["description"]
        == f"Credit note CN-0001 on {first['number']} · Wrong county"
    )
    assert (
        body["lines"][0]["description"]
        == f"Invoice {first['number']} · {month_key(today())} · 2 orders"
    )
    assert (body["owed"], body["overdue"], body["today"]) == ("60.00", "30.00", today().isoformat())
    assert [(item["number"], item["balance"]) for item in body["open"]] == [
        (first["number"], "30.00"),
        (second["number"], "30.00"),
    ]
    assert body["open"][0]["days_late"] == (today() - LAST_MONTH).days
    assert body["open"][1]["days_late"] == 0
    assert problem(http.get(f"{INVOICES}/statement", params={"client_id": str(uuid7())})) == (
        404,
        "clients.client_not_found",
    )
    blind = admin(served, tenant, *READ_ONLY)
    assert problem(blind.get(f"{INVOICES}/statement", params={"client_id": ids["client_id"]})) == (
        403,
        "permissions.missing",
    )


def test_the_money_summary_matches_the_register_and_the_matrix(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    late = overdue_invoice(http, "AAA")
    pay(http, late, "15.00")
    other = seed(http, code="BBB")
    deliver(http, other)
    fresh = issue(http, draft(http, other))
    credit(http, fresh, "5.00")
    by_month = http.get(f"{INVOICES}/summary").json()
    assert [row["month"] for row in by_month["rows"]] == [THIS_MONTH]
    row = by_month["rows"][0]
    assert (row["billed"], row["paid"], row["credited"], row["owed"], row["overdue"]) == (
        "90.00",
        "15.00",
        "5.00",
        "70.00",
        "45.00",
    )
    assert (row["invoices"], row["orders"], row["overdue_invoices"]) == (2, 3, 1)
    by_client = http.get(f"{INVOICES}/summary", params={"by": "client"}).json()
    assert [(r["client_code"], r["billed"], r["owed"]) for r in by_client["rows"]] == [
        ("AAA", "60.00", "45.00"),
        ("BBB", "30.00", "25.00"),
    ]
    assert by_client["totals"] == by_month["totals"]
    register = http.get(INVOICES).json()
    assert by_month["totals"]["owed"] == f"{sum(float(r['outstanding']) for r in register):.2f}"
    assert by_month["totals"]["billed"] == http.get(f"{INVOICES}/matrix").json()["grand_total"]
    window = {"issued_from": "2020-01-01", "issued_to": "2020-12-31"}
    assert http.get(f"{INVOICES}/summary", params=window).json()["totals"]["invoices"] == 0
    wide = {"issued_from": "2025-01-01", "issued_to": "2026-01-02"}
    assert http.get(f"{INVOICES}/summary", params=wide).status_code == 422
    blind = admin(served, tenant, *READ_ONLY)
    assert problem(blind.get(f"{INVOICES}/summary")) == (403, "permissions.missing")


def test_an_invoice_is_marked_sent_once_to_the_clients_billing_email(
    served: tuple[FastAPI, TestClient], tenant: UUID, app: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="NTC")
    deliver(http, ids)
    made = draft(http, ids)
    assert problem(http.post(f"{INVOICES}/{made['id']}/mark-sent")) == (409, "invoices.not_issued")
    issued = issue(http, made)
    assert issued["sent_at"] is None
    refused = http.post(f"{INVOICES}/{issued['id']}/mark-sent")
    assert problem(refused) == (409, "invoices.no_billing_email")
    assert (
        refused.json()["detail"] == "Client NTC has no billing email — add one on the client first."
    )
    http.post(f"/api/clients/{ids['client_id']}/change", json={"billing_email": "AP@ntc.example"})
    sent = http.post(f"{INVOICES}/{issued['id']}/mark-sent")
    assert sent.status_code == 200, sent.text
    assert sent.json()["sent_to"] == "ap@ntc.example"
    assert sent.json()["sent_at"] is not None
    again = http.post(f"{INVOICES}/{issued['id']}/mark-sent")
    assert problem(again) == (409, "invoices.already_sent")
    assert (
        again.json()["detail"] == f"{issued['number']} was already sent on {today().isoformat()}."
    )
    deliver(http, ids)
    unsent = issue(http, draft(http, ids))
    assert [row["id"] for row in http.get(INVOICES, params={"sent": True}).json()] == [issued["id"]]
    assert [row["id"] for row in http.get(INVOICES, params={"sent": False}).json()] == [
        unsent["id"]
    ]
    deliver(http, ids)
    voided = http.post(f"{INVOICES}/{draft(http, ids)['id']}/void", json={"note": "x"}).json()
    assert problem(http.post(f"{INVOICES}/{voided['id']}/mark-sent")) == (
        409,
        "invoices.not_issued",
    )
    reader = admin(served, tenant, "invoices.view", "pricing")
    assert problem(reader.post(f"{INVOICES}/{unsent['id']}/mark-sent")) == (
        403,
        "permissions.missing",
    )

    def attempt(statement: str, invoice: dict[str, Any] = issued) -> str:
        with app.connect() as db:
            db.execute(text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(tenant)})
            try:
                db.execute(text(statement), {"i": invoice["id"]})
            except DBAPIError as error:
                return str(error.orig)
            finally:
                db.rollback()
        return "allowed"

    assert "frozen" in attempt("UPDATE invoices SET total = 1 WHERE id = :i")
    assert "frozen" in attempt("UPDATE invoices SET due_on = due_on + 1 WHERE id = :i")
    assert "frozen" in attempt("UPDATE invoices SET sent_to = NULL WHERE id = :i")
    assert "frozen" in attempt(
        "UPDATE invoices SET sent_at = sent_at - interval '1 day' WHERE id = :i"
    )
    assert "ck_invoices_sent_when_issued" in attempt(
        "UPDATE invoices SET sent_at = now() WHERE id = :i", unsent
    )


def test_the_client_glance_counts_every_order_the_client_sent_but_the_cancelled(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant, *ALL, "orders.cancel")
    ids = seed(http, code="LIFE")
    deliver(http, ids)
    issue(http, draft(http, ids))
    deliver(http, ids)
    create(http, ids)
    gone = create(http, ids)
    seen = {"expected_status": gone["status"], "lock_version": gone["lock_version"]}
    cancelled = http.post(f"{ORDERS}/{gone['id']}/cancel", json={**seen, "reason": "Duplicate"})
    assert cancelled.status_code == 200, cancelled.text
    create(http, seed(http, code="ELSE"))
    one = http.get(f"{INVOICES}/glance", params={"client_id": ids["client_id"]}).json()
    assert (one["lifetime_orders"], one["orders"], one["unbilled_orders"]) == (3, 1, 1)
    assert http.get(f"{INVOICES}/glance").json()["lifetime_orders"] == 4


def test_lines_keep_the_product_and_the_invoice_groups_them_by_product_and_price(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="BYP")
    extra = http.post("/api/products/add", json={"code": "XTRA", "name": "Extra search"}).json()
    second = {"client_id": ids["client_id"], "product_id": extra["id"]}
    http.post(
        "/api/rate-cards/add", json={**second, "effective_from": "2020-01-01", "amount": "45.00"}
    )
    http.post("/api/promise-rules/add", json={**second, "promise_hours": 24})
    deliver(http, ids)
    deliver(http, second)
    deliver(http, ids)
    made = draft(http, ids)
    assert sorted(line["product_code"] for line in made["lines"]) == ["PBYP", "PBYP", "XTRA"]
    grouped = [
        {
            "product_code": "PBYP",
            "product_name": "Product",
            "quantity": 2,
            "unit_amount": "30.00",
            "amount": "60.00",
        },
        {
            "product_code": "XTRA",
            "product_name": "Extra search",
            "quantity": 1,
            "unit_amount": "45.00",
            "amount": "45.00",
        },
    ]
    assert made["by_product"] == grouped
    issued = issue(http, made)
    assert issued["total"] == "105.00"
    renamed = http.post(f"/api/products/{extra['id']}/change", json={"name": "Renamed"})
    assert renamed.status_code == 200, renamed.text
    assert http.get(f"{INVOICES}/{issued['id']}").json()["by_product"] == grouped


def test_the_glance_money_matches_the_summary_totals(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    late = overdue_invoice(http, "AAA", orders=3)
    pay(http, late, "15.00")
    settled = overdue_invoice(http, "CCC", orders=1)
    pay(http, settled, "30.00")
    other = seed(http, code="BBB")
    deliver(http, other)
    credit(http, issue(http, draft(http, other)), "5.00")
    glance = http.get(f"{INVOICES}/glance").json()
    totals = http.get(f"{INVOICES}/summary").json()["totals"]
    assert {name: glance[name] for name in totals} == totals
    assert (glance["invoices"], glance["orders"], glance["owed"], glance["overdue"]) == (
        3,
        5,
        "100.00",
        "75.00",
    )
