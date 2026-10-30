from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.invoices.test_invoices import (
    INVOICES,
    admin,
    credit,
    deliver,
    draft,
    issue,
    issued_invoice,
    pay,
)
from tests.orders.test_orders import ORDERS, seed
from tests.permissions.conftest import person
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.modules.invoices import queries

type Served = tuple[FastAPI, TestClient]
MONEY = {
    "invoices": ("subtotal", "total"),
    "invoice_lines": ("unit_amount", "amount"),
    "payments": ("amount",),
    "credit_notes": ("amount",),
    "orders": ("fee", "fee_breakdown"),
}


def test_the_audit_log_never_carries_money_columns(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    _, made = issued_invoice(http, orders=1)
    pay(http, made, "5.00")
    credit(http, made, "1.00")
    with owner.connect() as db:
        for table, columns in MONEY.items():
            rows = db.execute(
                text(
                    "SELECT old_values, new_values, redacted_changes FROM audit_log"
                    " WHERE tenant_id = :t AND table_name = :n"
                ),
                {"t": tenant, "n": table},
            ).all()
            assert rows, table
            for old, new, _ in rows:
                for column in columns:
                    assert column not in (old or {}), (table, column)
                    assert column not in (new or {}), (table, column)
            noted = {name for _, _, names in rows for name in (names or [])}
            if table in {"payments", "credit_notes"}:
                assert noted >= set(columns), table


def test_audit_entries_without_pricing_show_no_amounts(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    _, made = issued_invoice(http, orders=1)
    pay(http, made, "5.00")
    blind = admin(served, tenant, "audit.view")
    for table in ("invoices", "payments", "orders"):
        shown = blind.get("/api/audit/entries", params={"table": table}).json()
        assert shown, table
        assert "5.00" not in str(shown)
        assert "30.00" not in str(shown)


def attempt(app: Engine, tenant: UUID, statement: str, **values: Any) -> str:
    with app.connect() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(tenant)})
        try:
            db.execute(text(statement), values)
        except DBAPIError as error:
            return str(error.orig)
        finally:
            db.rollback()
    return "allowed"


def test_the_database_refuses_new_lines_and_reparenting_on_an_issued_invoice(
    served: Served, tenant: UUID, app: Engine
) -> None:
    http = admin(served, tenant)
    _, issued = issued_invoice(http, orders=1)
    other = seed(http, code="OTH")
    deliver(http, other)
    waiting = draft(http, other)
    line = waiting["lines"][0]["id"]
    insert = (
        "INSERT INTO invoice_lines"
        " (id, tenant_id, invoice_id, description, quantity, unit_amount, amount)"
        " VALUES (gen_random_uuid(), :t, :i, 'extra', 1, 1, 1)"
    )
    assert "frozen" in attempt(app, tenant, insert, t=tenant, i=issued["id"])
    assert "frozen" in attempt(
        app,
        tenant,
        "UPDATE invoice_lines SET invoice_id = :i WHERE id = :l",
        i=issued["id"],
        l=line,
    )
    assert attempt(app, tenant, insert, t=tenant, i=waiting["id"]) == "allowed"


def test_the_database_freezes_the_void_note_and_who_issued_an_invoice(
    served: Served, tenant: UUID, app: Engine
) -> None:
    http = admin(served, tenant)
    _, issued = issued_invoice(http, orders=1)
    for statement in (
        "UPDATE invoices SET void_note = 'x' WHERE id = :i",
        "UPDATE invoices SET created_by_id = NULL WHERE id = :i",
        "UPDATE invoices SET issued_by_id = NULL WHERE id = :i",
    ):
        assert "frozen" in attempt(app, tenant, statement, i=issued["id"]), statement


def reopen(http: TestClient, order: dict[str, Any]) -> Any:
    current = http.get(f"{ORDERS}/{order['id']}").json()
    return http.post(
        f"{ORDERS}/{order['id']}/reopen",
        json={
            "expected_status": "sent",
            "lock_version": current["lock_version"],
            "reason": "Client asked",
        },
    )


def test_an_order_on_an_issued_invoice_cannot_be_reopened_until_the_invoice_is_credited(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = deliver(http, ids)
    made = issue(http, draft(http, ids))
    assert problem(reopen(http, order)) == (409, "orders.invoiced")
    assert http.get(f"{ORDERS}/{order['id']}").json()["status"] == "sent"
    assert credit(http, made, "10.00").status_code == 201
    assert problem(reopen(http, order)) == (409, "orders.invoiced")
    assert credit(http, made).status_code == 201
    assert reopen(http, order).status_code == 200
    assert http.get(f"{ORDERS}/{order['id']}").json()["status"] != "sent"


def test_an_order_on_a_draft_can_still_be_reopened_and_the_draft_then_cannot_issue(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = deliver(http, ids)
    made = draft(http, ids)
    assert reopen(http, order).status_code == 200
    assert problem(http.post(f"{INVOICES}/{made['id']}/issue", json={})) == (
        409,
        "invoices.order_changed",
    )


def test_dates_on_an_invoice_are_bounded(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, ids)
    made = draft(http, ids)
    old = (datetime.now(UTC) - timedelta(days=100)).date().isoformat()
    refused = http.post(f"{INVOICES}/{made['id']}/issue", json={"issued_on": old})
    assert problem(refused) == (409, "invoices.date_too_old")
    issued = issue(http, made)
    early = (date.fromisoformat(issued["issued_on"]) - timedelta(days=1)).isoformat()
    paid = http.post(
        f"{INVOICES}/{issued['id']}/payments/add",
        json={"amount": "1.00", "method": "ach", "received_on": early},
    )
    assert problem(paid) == (409, "invoices.date_before_issue")
    noted = http.post(
        f"{INVOICES}/{issued['id']}/credit-notes/add",
        json={"amount": "1.00", "reason_note": "x", "issued_on": early},
    )
    assert problem(noted) == (409, "invoices.date_before_issue")
    today = date.fromisoformat(issued["issued_on"]).isoformat()
    assert credit(http, issued, "1.00").json()["credit_notes"][0]["issued_on"] == today


def overdue_invoice(http: TestClient, code: str) -> tuple[dict[str, str], dict[str, Any]]:
    ids = seed(http, code=code, payment_terms_days=0)
    deliver(http, ids)
    made = draft(http, ids)
    days_ago = (datetime.now(UTC) - timedelta(days=3)).date().isoformat()
    return ids, issue(http, made, issued_on=days_ago)


def test_a_fully_credited_invoice_is_credited_and_a_part_paid_overdue_one_keeps_its_flag(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    _, wiped = overdue_invoice(http, "CRD")
    assert wiped["status"] == "overdue"
    assert wiped["partly_paid"] is False
    assert credit(http, wiped).json()["status"] == "credited"
    _, part = overdue_invoice(http, "PRT")
    paid = pay(http, part, "5.00").json()
    assert (paid["status"], paid["partly_paid"]) == ("overdue", True)
    credited = http.get(INVOICES, params={"status": "credited"}).json()
    assert [row["id"] for row in credited] == [wiped["id"]]
    overdue = http.get(INVOICES, params={"status": "overdue"}).json()
    assert [row["id"] for row in overdue] == [part["id"]]
    assert http.get(f"{INVOICES}/matrix", params={"status": "credited"}).json()["grand_total"] == (
        "30.00"
    )
    fixed = issued_invoice(http, orders=1)[1]
    assert fixed["partly_paid"] is False


def test_the_export_is_capped_and_defuses_leading_whitespace(
    served: Served, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    http.post(f"/api/clients/{ids['client_id']}/change", json={"name": "  =HYPERLINK(1)"})
    deliver(http, ids)
    issue(http, draft(http, ids))
    sent = http.get(f"{INVOICES}/export.csv")
    assert sent.status_code == 200
    assert "'=HYPERLINK(1)" in sent.text.replace("'  =", "'=")
    other = seed(http, code="OTH")
    deliver(http, other)
    issue(http, draft(http, other))
    monkeypatch.setattr(queries, "EXPORT_LIMIT", 1)
    assert problem(http.get(f"{INVOICES}/export.csv")) == (422, "invoices.export_too_large")
    narrow = http.get(f"{INVOICES}/export.csv", params={"client_id": ids["client_id"]})
    assert narrow.status_code == 200


async def test_invoicing_takes_every_delivered_order_without_seeing_every_order(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    sent = {deliver(http, ids)["id"] for _ in range(2)}
    billing = frozenset({"orders.view", "invoices.view", "invoices.manage", "pricing"})
    clerk = Identity(tenant, UserActor(await person(company_engine, tenant)), billing)
    served[0].dependency_overrides[identity] = lambda: clerk
    assert {row["order_id"] for row in http.get(f"{INVOICES}/unbilled").json()} == sent
    made = issue(http, draft(http, ids))
    assert {line["order_id"] for line in made["lines"]} == sent


def test_an_issued_invoice_keeps_the_client_name_it_was_issued_under(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids, made = issued_invoice(http, orders=1)
    deliver(http, ids)
    waiting = draft(http, ids)
    http.post(f"/api/clients/{ids['client_id']}/change", json={"code": "NEW", "name": "Renamed"})
    shown = http.get(f"{INVOICES}/{made['id']}").json()
    assert (shown["client_code"], shown["client_name"]) == ("MGR", "Client MGR")
    assert http.get(f"{INVOICES}/{waiting['id']}").json()["client_name"] == "Renamed"
    assert ",MGR,Client MGR," in http.get(f"{INVOICES}/export.csv").text


def test_filtering_by_status_works_before_any_invoice_exists(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    for status in ("draft", "issued", "partly_paid", "paid", "credited", "overdue", "void"):
        assert http.get(INVOICES, params={"status": status}).json() == []
        assert http.get(f"{INVOICES}/matrix", params={"status": status}).status_code == 200
        assert http.get(f"{INVOICES}/export.csv", params={"status": status}).status_code == 200
