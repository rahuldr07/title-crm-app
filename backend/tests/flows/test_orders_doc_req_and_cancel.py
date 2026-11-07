from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import (
    CAPACITY,
    DENIED,
    EXCEPTIONS,
    Desk,
    add,
    desk,
    go,
    moved,
    ok,
    queue,
    refused,
    seen,
)
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]


def load(desk: Desk) -> int:
    return sum(p["load"] for p in ok(desk.as_(desk.lead).get(CAPACITY))["people"])


def test_doc_req_pauses_the_order_and_a_cancelled_order_leaves_every_count(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    add(admin, desk.ids)
    order = add(admin, desk.ids)
    searcher = desk.holder(order, "search")
    assert (order["number"], "search") in queue(desk, searcher)
    lead = desk.as_(desk.lead)
    refused(go(lead, order, "doc_req"), 422, "orders.reason_required")
    docs = moved(lead, order, "doc_req", "Need the prior policy from the client")
    assert (docs["status"], docs["resume_status"], docs["standing"]) == (
        "doc_req",
        "search",
        "paused",
    )
    waiting = refused(go(desk.as_(searcher), docs, "search"), 409, "orders.waiting_on_status")
    lead = desk.as_(desk.lead)
    ok(lead.post(f"{ORDERS}/{order['id']}/stages/rts/unassign"))
    listing = ok(lead.get(EXCEPTIONS))
    assert listing["total"] == 1
    assert (listing["groups"][0]["stages"][0]["number"], listing["groups"][0]["cause"]) == (
        docs["number"],
        "unplaced",
    )
    assert load(desk) == 9
    assert waiting["detail"].startswith(f"{docs['number']} is on Doc Req, so Search waits")
    board = ok(desk.as_(desk.lead).get("/api/dashboard"))
    assert (board["open_orders"], board["throughput"]["received_today"]) == (2, 2)
    assert {s["status"]: s["count"] for s in board["open_by_status"]} == {
        "search": 1,
        "doc_req": 1,
    }

    cancel = f"{ORDERS}/{order['id']}/cancel"
    reason = {"reason": "Client withdrew the file"}
    refused(desk.as_(searcher).post(cancel, json={**seen(docs), **reason}), *DENIED)
    admin = desk.as_(desk.admin)
    refused(admin.post(cancel, json={**seen(docs), "reason": "  "}), 422, "orders.reason_required")
    refused(admin.post(cancel, json={**seen(order), **reason}), 409, "orders.status_changed")
    gone = ok(admin.post(cancel, json={**seen(docs), **reason, "note": "Duplicate file"}))
    assert (gone["status"], gone["standing"], gone["sla_standing"]) == (
        "canceled",
        "canceled",
        None,
    )
    assert (gone["cancel_reason"], gone["cancel_note"], gone["resume_status"]) == (
        "Client withdrew the file",
        "Duplicate file",
        "search",
    )
    refused(go(desk.as_(desk.lead), gone, "search"), 409, "orders.locked")
    forward = refused(
        admin.post(f"{ORDERS}/{order['id']}/reopen", json={**seen(gone), **reason, "to": "wip"}),
        409,
        "orders.reopen_forward",
    )
    assert forward["detail"].startswith(f"{gone['number']} was canceled on Search")

    assert all(number != order["number"] for number, _ in queue(desk, searcher))
    assert load(desk) == 5
    assert ok(desk.as_(desk.lead).get(EXCEPTIONS))["total"] == 0
    board = ok(desk.as_(desk.lead).get("/api/dashboard"))
    assert (board["open_orders"], board["throughput"]["received_today"]) == (1, 1)
    assert {s["status"] for s in board["open_by_status"]} == {"search"}
    lead = desk.as_(desk.lead)
    refused(lead.post(f"{ORDERS}/{order['id']}/stages/assign-all", json={}), 409, "orders.locked")
    assert by_stage(gone)["rts"]["assignee_id"] is None
    assert by_stage(gone)["search"]["assignee_id"] == str(searcher.account)

    back = ok(
        desk.as_(desk.admin).post(
            f"{ORDERS}/{order['id']}/reopen",
            json={**seen(gone), "reason": "The client sent the file again"},
        )
    )
    assert (back["status"], back["resume_status"], back["cancelled_at"], back["cancel_reason"]) == (
        "search",
        None,
        None,
        None,
    )
    assert back["reopen_reason"] == "The client sent the file again"
    assert (order["number"], "search") in queue(desk, searcher)
    assert by_stage(back)["rts"]["assignee_id"] is not None
    assert load(desk) == 10
    board = ok(desk.as_(desk.lead).get("/api/dashboard"))
    assert board["open_orders"] == 2
