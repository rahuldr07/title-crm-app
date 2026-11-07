from datetime import datetime, timedelta

from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import (
    DENIED,
    EXCEPTIONS,
    Desk,
    add,
    desk,
    fetch,
    ok,
    refused,
)
from tests.orders.test_orders import ADDRESS, ORDERS

__all__ = ["base", "crew", "desk", "served"]


def gap(order: dict[str, object]) -> timedelta:
    return datetime.fromisoformat(str(order["due_at"])) - datetime.fromisoformat(
        str(order["received_at"])
    )


def test_a_new_order_is_priced_dated_and_placed_on_arrival(desk: Desk) -> None:
    body = {**desk.ids, **ADDRESS}
    for who in ("sam", "rita"):
        refused(desk.as_(who).post(f"{ORDERS}/preview", json=body), *DENIED)
        refused(desk.as_(who).post(f"{ORDERS}/add", json=body), *DENIED)
    admin = desk.as_(desk.admin)
    planned = ok(admin.post(f"{ORDERS}/preview", json=body))
    assert planned["pricing"]["fee"] == "30.00"
    assert planned["pricing"]["breakdown"]["base"] == "30.00"
    assert (planned["client_zone"], planned["staff_zone"]) == ("America/New_York", "Asia/Kolkata")
    assert planned["turnaround_hours"] == 24
    predicted = {a["stage"]: a["account_id"] for a in planned["assignees"]}
    assert all(predicted.values())
    rush = ok(admin.post(f"{ORDERS}/preview", json={**body, "tier": "rush"}))
    assert rush["turnaround_hours"] == 6

    order = add(admin, desk.ids)
    assert order["number"] == "ORD-00001"
    assert (order["fee"], order["fee_breakdown"]["total"]) == ("30.00", "30.00")
    assert gap(order) == timedelta(hours=24)
    assert {s: row["assignee_id"] for s, row in by_stage(order).items()} == predicted
    for row in order["stages"]:
        assert (row["status"], row["placement_source"]) == ("assigned", "auto")
        assert row["placement_trace"][0]["rule"] == "department"
        assert row["placement_trace"][-1]["rule"] == "emptiest"
        assert row["checkpoint_at"] is not None
    held = by_stage(order)
    assert held["search"]["assignee_id"] != held["search_qc"]["assignee_id"]
    assert held["typing"]["assignee_id"] != held["typing_qc"]["assignee_id"]

    card = ok(admin.get("/api/rate-cards", params={"client_id": desk.ids["client_id"]}))[0]
    ok(admin.post(f"/api/rate-cards/{card['id']}/change", json={"amount": "45.00"}))
    assert fetch(admin, order)["fee"] == "30.00"
    second = add(admin, desk.ids)
    assert (second["number"], second["fee"]) == ("ORD-00002", "45.00")

    searcher = desk.holder(order, "search")
    for viewer in (desk.lead, searcher):
        shown = fetch(desk.as_(viewer), order)
        assert (shown["fee"], shown["fee_breakdown"], shown["rate_card_id"]) == (None, None, None)

    people = desk.as_(desk.admin)
    for name in ("tom", "rita"):
        ok(
            people.post(
                f"/api/staff/{desk.crew[name].member}/change", json={"daily_target_count": 0}
            )
        )
    third = add(people, desk.ids)
    assert by_stage(third)["rts"]["assignee_id"] is None
    refused(desk.as_("sam").get(EXCEPTIONS), *DENIED)
    listing = ok(desk.as_(desk.lead).get(EXCEPTIONS))
    assert listing["total"] == 1
    group = listing["groups"][0]
    assert (group["cause"], group["title"]) == ("at_target", "Everyone at their daily target")
    stage = group["stages"][0]
    assert (stage["number"], stage["stage"]) == (third["number"], "rts")
    assert stage["detail"] == "Everyone eligible for RTS is at their daily target"

    board = ok(desk.as_(desk.lead).get("/api/dashboard"))
    assert board["open_orders"] == 3
    assert board["throughput"]["received_today"] == 3
    assert board["money"] is None
