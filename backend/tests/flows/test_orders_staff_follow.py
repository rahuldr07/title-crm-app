from dataclasses import dataclass
from typing import Any, override

from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.assignment.conftest import base, crew, served
from tests.attendance.conftest import Someone
from tests.flows.production import (
    DENIED,
    Acting,
    Desk,
    add,
    desk,
    fetch,
    go,
    moved,
    ok,
    rate,
    refused,
    seen,
)
from tests.orders.test_orders import ORDERS
from titlecrm.core.catalogue import TEMPLATES, capabilities_from
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity

__all__ = ["base", "crew", "desk", "served"]

GRANTS = TEMPLATES["processor"].grants
NOT_YOURS = (403, "orders.not_your_order")


@dataclass(frozen=True)
class AsStaff(Acting):
    @override
    def _client(self) -> TestClient:
        app, http = self.served
        found = Identity(
            self.tenant, UserActor(self.who.account), capabilities_from(GRANTS), granted=GRANTS
        )
        app.dependency_overrides[identity] = lambda: found
        return http


def staff(desk: Desk, who: Someone) -> AsStaff:
    return AsStaff(desk.served, desk.tenant, who)


def stranger(desk: Desk, order: dict[str, Any], stage: str) -> Someone:
    held = desk.holder(order, stage)
    pair = ("sam", "sue") if stage == "search" else ("quin", "quill")
    return next(desk.crew[name] for name in pair if desk.crew[name] != held)


def note(http: Acting, order: dict[str, Any], body: str) -> Any:
    return http.post(f"{ORDERS}/{order['id']}/notes/add", json={"body": body})


def test_staff_see_every_order_but_never_its_money(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order, other = add(admin, desk.ids), add(admin, desk.ids)
    outsider = staff(desk, stranger(desk, order, "search"))
    listed = {o["id"] for o in ok(outsider.get(ORDERS))}
    assert {order["id"], other["id"]} <= listed
    assert fetch(admin, order)["fee"] is not None
    shown = fetch(outsider, order)
    assert (shown["id"], shown["fee"], shown["fee_breakdown"], shown["costs"]) == (
        order["id"],
        None,
        None,
        [],
    )
    assert all(o["fee"] is None for o in ok(outsider.get(ORDERS)))
    assert outsider.get("/api/clients").status_code == 403
    labels = ("client_code", "client_name", "product_code", "product_name")
    assert [shown[k] for k in labels] == [fetch(admin, order)[k] for k in labels]
    assert all(shown[k] for k in labels)


def test_staff_work_only_the_orders_they_hold(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    holder = staff(desk, desk.holder(order, "search"))
    outsider = staff(desk, stranger(desk, order, "search"))
    refused(note(outsider, order, "Not mine"), *NOT_YOURS)
    refused(go(outsider, order, "wip"), 403, "orders.not_your_stage")
    refused(
        outsider.post(f"{ORDERS}/{order['id']}/change", json={**seen(order), "instructions": "x"}),
        *DENIED,
    )
    refused(
        outsider.post(f"{ORDERS}/{order['id']}/cancel", json={**seen(order), "reason": "x"}),
        *DENIED,
    )
    refused(
        outsider.post(
            f"{ORDERS}/{order['id']}/costs/add", json={"description": "x", "amount": "1"}
        ),
        403,
        "orders.not_your_stage",
    )
    refused(
        outsider.post(
            f"{ORDERS}/{order['id']}/stages/typing/reassign",
            json={"staff_member_id": str(outsider.who.member)},
        ),
        *DENIED,
    )
    ok(note(holder, order, "Pulled the deed"), 201)
    order = moved(holder, moved(holder, order, "wip"), "search_qc")
    checker = staff(desk, desk.holder(order, "search_qc"))
    other_checker = staff(desk, stranger(desk, order, "search_qc"))
    refused(rate(other_checker, order, "search"), 403, "quality.not_qc_holder")
    refused(note(other_checker, order, "Not mine either"), *NOT_YOURS)
    ok(rate(checker, order, "search"))
    order = moved(checker, order, "typing")
    ok(note(holder, order, "Finished stages still count"), 201)
    refused(
        outsider.post(f"{ORDERS}/{order['id']}/reopen", json={**seen(order), "reason": "x"}),
        *DENIED,
    )


def test_staff_gain_no_dashboard_reports_exports_or_alerts_and_count_only_their_late_orders(
    desk: Desk, owner: Engine
) -> None:
    admin = desk.as_(desk.admin)
    order, other = add(admin, desk.ids), add(admin, desk.ids)
    holder = staff(desk, desk.holder(order, "search"))
    for path in ("/api/dashboard", "/api/alerts", "/api/reports/aging"):
        refused(holder.get(path), *DENIED)
    refused(holder.post("/api/reports/exports/add", json={"kind": "aging"}), *DENIED)
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(desk.tenant)})
        db.execute(
            text("UPDATE orders SET due_at = now() - interval '1 hour' WHERE id IN (:a, :b)"),
            {"a": order["id"], "b": other["id"]},
        )
    mine = sum(
        1
        for o in (order, other)
        if str(holder.who.account) in {s["assignee_id"] for s in fetch(admin, o)["stages"]}
    )
    assert (mine, ok(holder.get("/api/badges"))["past_due"]) == (1, 1)
    assert ok(admin.get("/api/badges"))["past_due"] == 2


def test_staff_see_who_holds_each_stage_by_name(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    holder = desk.holder(order, "search")
    name = ok(admin.get(f"/api/staff/{holder.member}"))["full_name"]
    outsider = staff(desk, stranger(desk, order, "search"))
    stages = {s["stage"]: s for s in fetch(outsider, order)["stages"]}
    assert stages["search"]["assignee_name"] == name
    listed = next(o for o in ok(outsider.get(ORDERS)) if o["id"] == order["id"])
    assert {s["stage"]: s["assignee_name"] for s in listed["stages"]}["search"] == name
