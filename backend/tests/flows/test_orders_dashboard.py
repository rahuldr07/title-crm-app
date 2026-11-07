from datetime import datetime, timedelta

from tests.assignment.conftest import base, crew, served
from tests.attendance.conftest import IST
from tests.flows.production import (
    DENIED,
    Desk,
    add,
    desk,
    hours_ago,
    moved,
    ok,
    refused,
    seen,
    staff_today,
)
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]


def received(orders: list[dict[str, str]], *, week: bool) -> int:
    today = staff_today()
    first = today - timedelta(days=today.weekday()) if week else today
    return sum(
        1
        for o in orders
        if datetime.fromisoformat(o["received_at"]).astimezone(IST).date() >= first
    )


def test_the_dashboard_badges_and_alerts_follow_the_orders(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    ok(admin.post("/api/quality/settings/change", json={"rating_required": False}))
    fresh = add(admin, desk.ids)
    late = add(admin, desk.ids, received_at=hours_ago(30))
    close = add(admin, desk.ids, received_at=hours_ago(22))
    paused = add(admin, desk.ids, received_at=hours_ago(30))
    gone = add(admin, desk.ids)
    assert (late["standing"], close["standing"], fresh["standing"]) == ("late", "soon", "open")
    lead = desk.as_(desk.lead)
    moved(lead, paused, "hold", "Waiting on the county")
    admin = desk.as_(desk.admin)
    ok(admin.post(f"{ORDERS}/{gone['id']}/cancel", json={**seen(gone), "reason": "Duplicate"}))

    refused(desk.as_("sam").get("/api/dashboard"), *DENIED)
    board = ok(desk.as_(desk.lead).get("/api/dashboard"))
    assert board["open_orders"] == 4
    assert {s["status"]: s["count"] for s in board["open_by_status"]} == {"search": 3, "hold": 1}
    assert (board["past_due"], board["due_within_4h"]) == (1, 1)
    live = [fresh, late, close, paused]
    assert board["throughput"]["received_today"] == received(live, week=False)
    assert board["throughput"]["received_week"] == received(live, week=True)
    assert board["money"] is None
    priced = ok(desk.as_(desk.admin).get("/api/dashboard"))
    assert priced["money"]["open_value"] == "120.00"

    lead = desk.as_(desk.lead)
    assert ok(lead.get("/api/badges"))["past_due"] == 1
    alerts = {a["kind"]: a for a in ok(lead.get("/api/alerts"))}
    assert (alerts["past_due"]["count"], alerts["past_due"]["target"]) == (1, "orders")
    holders = {row["assignee_id"] for row in late["stages"]}
    outsider = next(p for p in desk.crew.people.values() if str(p.account) not in holders)
    insider = next(p for p in desk.crew.people.values() if str(p.account) in holders)
    assert ok(desk.as_(outsider).get("/api/badges"))["past_due"] == 0
    assert ok(desk.as_(insider).get("/api/badges"))["past_due"] == 1

    lead = desk.as_(desk.lead)
    order = fresh
    for to in ("wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent"):
        order = moved(lead, order, to)
    board = ok(lead.get("/api/dashboard"))
    assert (board["open_orders"], board["throughput"]["delivered_today"]) == (3, 1)
    assert (board["on_time"]["delivered"], board["on_time"]["late"]) == (1, 0)
