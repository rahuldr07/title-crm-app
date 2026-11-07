from datetime import timedelta

from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import (
    DENIED,
    Desk,
    add,
    desk,
    fetch,
    moved,
    ok,
    planned_on,
    queue,
    refused,
    seen,
    staff_today,
)
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]
PIPELINE = ("wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent")


async def test_an_admin_reopens_a_sent_order_and_its_holders_get_it_back_today(
    desk: Desk,
) -> None:
    admin = desk.as_(desk.admin)
    ok(admin.post("/api/quality/settings/change", json={"rating_required": False}))
    order = add(admin, desk.ids)
    holders = {s: desk.holder(order, s) for s in ("search", "typing", "typing_qc", "rts")}
    lead = desk.as_(desk.lead)
    for to in PIPELINE:
        order = moved(lead, order, to)
    assert (order["status"], order["delivery_method"]) == ("sent", "email")
    assert by_stage(order)["typing"]["finished_by_id"] == str(holders["typing"].account)
    yesterday = staff_today() - timedelta(days=1)
    await planned_on(desk, order, yesterday)
    assert all(n != order["number"] for n, _ in queue(desk, holders["typing"]))

    reopen = f"{ORDERS}/{order['id']}/reopen"
    body = {**seen(order), "reason": "Client found a missing lien", "to": "typing"}
    refused(desk.as_(holders["rts"]).post(reopen, json=body), *DENIED)
    admin = desk.as_(desk.admin)
    refused(admin.post(reopen, json={**body, "reason": " "}), 422, "orders.reason_required")
    refused(admin.post(reopen, json={**body, "to": "hold"}), 422, "orders.reopen_target")
    stale = {**body, "lock_version": order["lock_version"] - 1}
    refused(admin.post(reopen, json=stale), 409, "orders.version_changed")
    back = ok(admin.post(reopen, json=body))
    assert (back["status"], back["due_at"], back["delivered_at"]) == (
        "typing",
        order["due_at"],
        None,
    )
    assert (back["reopen_reason"], back["reopened_by_id"]) == (
        "Client found a missing lien",
        str(desk.admin.account),
    )
    rows = by_stage(back)
    assert [rows[s]["status"] for s in ("search", "search_qc")] == ["finished", "finished"]
    assert [rows[s]["status"] for s in ("typing", "typing_qc", "rts")] == [
        "in_progress",
        "assigned",
        "assigned",
    ]
    assert all(rows[s]["finished_by_id"] is None for s in ("typing", "typing_qc", "rts"))
    today = staff_today().isoformat()
    assert [rows[s]["planned_on"] for s in ("typing", "typing_qc", "rts")] == [today] * 3
    assert rows["search"]["planned_on"] == yesterday.isoformat()
    assert (back["number"], "typing") in queue(desk, holders["typing"])
    assert (back["number"], "rts") in queue(desk, holders["rts"])
    refused(admin.post(reopen, json={**seen(back), "reason": "Again"}), 409, "orders.not_sent")

    order = back
    for stage, to in (("typing", "typing_qc"), ("typing_qc", "rts"), ("rts", "upload")):
        order = moved(desk.as_(holders[stage]), order, to)
    order = moved(desk.as_(holders["rts"]), order, "sent")
    assert order["status"] == "sent"
    assert by_stage(order)["typing"]["finished_by_id"] == str(holders["typing"].account)
    kinds = [e["kind"] for e in fetch(desk.as_(desk.admin), order)["events"]]
    assert kinds.count("reopened") == 1
    assert kinds[-1] == "moved"
