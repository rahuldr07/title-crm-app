from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import (
    Desk,
    add,
    desk,
    fetch,
    go,
    moved,
    ok,
    queue,
    rate,
    refused,
)

__all__ = ["base", "crew", "desk", "served"]
PIPELINE = ("search", "search_qc", "typing", "typing_qc", "rts")


def test_each_stage_is_worked_by_its_holder_through_to_sent(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    holders = {stage: desk.holder(order, stage) for stage in PIPELINE}
    idle = next(p for p in desk.crew.people.values() if p not in holders.values())
    assert (order["number"], "search") in queue(desk, holders["search"])
    assert queue(desk, idle) == []
    refused(desk.as_(idle).get(f"/api/orders/{order['id']}"), 404, "orders.not_found")
    assert [o["id"] for o in ok(desk.as_(holders["rts"]).get("/api/orders"))] == [order["id"]]

    refused(go(desk.as_(holders["search_qc"]), order, "wip"), 403, "orders.not_your_stage")
    searcher = desk.as_(holders["search"])
    order = moved(searcher, order, "wip")
    stale = {**order, "lock_version": order["lock_version"] - 1}
    refused(go(searcher, stale, "search_qc"), 409, "orders.version_changed")
    refused(go(searcher, order, "typing"), 409, "orders.move_not_allowed")
    order = moved(searcher, order, "search_qc")
    rows = by_stage(order)
    assert rows["search"]["status"] == "finished"
    assert rows["search"]["finished_by_id"] == str(holders["search"].account)
    assert rows["search_qc"]["status"] == "in_progress"
    assert (order["number"], "search") not in queue(desk, holders["search"])
    assert (order["number"], "search_qc") in queue(desk, holders["search_qc"])

    checker = desk.as_(holders["search_qc"])
    refused(go(checker, order, "typing"), 409, "quality.rating_required")
    refused(rate(searcher, order, "search"), 403, "quality.self_rating")
    scored = ok(rate(checker, order, "search", format=3, note="Vesting deed page missing"))
    assert (scored["overall"], scored["defect"], scored["lowest_criterion"]) == (
        "4.33",
        True,
        "format",
    )
    assert scored["rated_id"] == str(holders["search"].account)
    order = moved(checker, order, "typing")

    order = moved(desk.as_(holders["typing"]), order, "typing_qc")
    typing_checker = desk.as_(holders["typing_qc"])
    refused(go(typing_checker, order, "rts"), 409, "quality.rating_required")
    ok(rate(typing_checker, order, "typing"))
    order = moved(typing_checker, order, "rts")
    sender = desk.as_(holders["rts"])
    order = moved(sender, order, "upload")
    order = moved(sender, order, "sent", delivery_method="qualia")
    assert (order["status"], order["standing"], order["delivery_method"]) == (
        "sent",
        "done",
        "qualia",
    )
    assert order["delivered_at"] is not None
    for stage, row in by_stage(order).items():
        assert (row["status"], row["finished_by_id"]) == ("finished", str(holders[stage].account))
    refused(go(desk.as_(desk.lead), order, "rts"), 409, "orders.locked")
    assert all(queue(desk, who) == [] for who in holders.values())
    assert fetch(sender, order)["fee"] is None

    entries = ok(desk.as_(holders["search"]).get("/api/quality/entries"))
    assert [(e["order_number"], e["note"], e["defect"]) for e in entries] == [
        (order["number"], "Vesting deed page missing", True)
    ]
    events = fetch(admin, order)["events"]
    assert [
        (e["from_status_code"], e["to_status_code"]) for e in events if e["kind"] == "moved"
    ] == [
        ("search", "wip"),
        ("wip", "search_qc"),
        ("search_qc", "typing"),
        ("typing", "typing_qc"),
        ("typing_qc", "rts"),
        ("rts", "upload"),
        ("upload", "sent"),
    ]
    assert [e["data"]["stage"] for e in events if e["kind"] == "rated"] == ["search", "typing"]
    board = ok(desk.as_(desk.lead).get("/api/dashboard"))
    assert (board["open_orders"], board["throughput"]["delivered_today"]) == (0, 1)
    assert board["on_time"]["delivered"] == 1


def test_a_lead_moves_the_order_on_for_the_holder_who_stays_the_finisher(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = desk.holder(order, "search")
    lead = desk.as_(desk.lead)
    order = moved(lead, moved(lead, order, "wip"), "search_qc")
    assert by_stage(order)["search"]["finished_by_id"] == str(searcher.account)
    refused(go(desk.as_(searcher), order, "typing"), 403, "orders.not_your_stage")
