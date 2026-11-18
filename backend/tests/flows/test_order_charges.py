from typing import Any

from tests.assignment.conftest import base, crew, served
from tests.flows.production import Desk, add, desk, fetch, ok, refused
from tests.flows.test_orders_staff_follow import staff, stranger
from tests.invoices.test_invoices import PIPELINE, draft
from tests.invoices.test_invoices import admin as billing
from tests.orders.test_orders import ORDERS, move, waive_ratings

__all__ = ["base", "crew", "desk", "served"]
COPY = {
    "description": "Deed copy",
    "amount": "4.50",
    "kind": "county_copy",
    "payee": "Travis County Clerk",
    "paid_how": "company_card",
    "has_receipt": True,
}


def charge(http: Any, order: dict[str, Any], body: dict[str, Any]) -> Any:
    return http.post(f"{ORDERS}/{order['id']}/costs/add", json=body)


def test_staff_record_charges_everyone_on_the_order_sees(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    holder = desk.holder(order, "search")
    mine = staff(desk, holder)
    made = ok(charge(mine, order, COPY), 201)
    assert (made["amount"], made["kind"], made["payee"], made["paid_how"]) == (
        "4.50",
        "county_copy",
        "Travis County Clerk",
        "company_card",
    )
    assert (made["has_receipt"], made["billable"], made["recorded_by_id"]) == (
        True,
        None,
        str(holder.account),
    )
    assert made["recorded_by_name"]

    colleague = staff(desk, stranger(desk, order, "search"))
    shown = fetch(colleague, order)
    assert [(c["id"], c["amount"], c["billable"]) for c in shown["costs"]] == [
        (made["id"], "4.50", None)
    ]
    assert (shown["fee"], shown["fee_breakdown"]) == (None, None)
    assert fetch(mine, order)["fee"] is None

    big = ok(
        charge(mine, order, {**COPY, "description": "Certified copies", "amount": "280.00"}), 201
    )
    after = fetch(mine, order)
    assert big["amount"] == "280.00"
    assert (after["status"], after["lock_version"]) == (order["status"], order["lock_version"])
    assert [c["amount"] for c in after["costs"]] == ["280.00", "4.50"]

    priced = ok(billing(desk.served, desk.tenant).get(f"{ORDERS}/{order['id']}"))
    assert [c["billable"] for c in priced["costs"]] == [True, True]
    assert priced["fee"] is not None


def test_only_the_stage_holder_or_fees_record_and_only_fees_set_billable(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    colleague = staff(desk, stranger(desk, order, "search"))
    refused(charge(colleague, order, COPY), 403, "orders.not_your_stage")
    mine = staff(desk, desk.holder(order, "search"))
    refused(charge(mine, order, {**COPY, "billable": False}), 403, "orders.billable_needs_fees")
    made = ok(charge(mine, order, COPY), 201)
    gone = f"{ORDERS}/{order['id']}/costs/{made['id']}/remove"
    refused(colleague.post(gone), 403, "orders.not_your_charge")
    ok(mine.post(gone), 204)
    assert fetch(mine, order)["costs"] == []


def test_the_months_invoice_carries_the_billable_charge_at_cost(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    ok(charge(staff(desk, desk.holder(order, "search")), order, COPY), 201)
    http = billing(desk.served, desk.tenant)
    waive_ratings(http)
    ok(charge(http, order, {**COPY, "description": "Courier", "billable": False}), 201)
    for to in PIPELINE:
        order = {**order, **ok(move(http, order, to))}
    lines = draft(http, desk.ids)["lines"]
    assert [(line["description"], line["amount"]) for line in lines][-1] == (
        f"{order['number']} · Deed copy",
        "4.50",
    )
    assert not any("Courier" in line["description"] for line in lines)
