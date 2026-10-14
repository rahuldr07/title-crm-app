from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError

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
