from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any, override

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from sqlalchemy import text

from tests.assignment.conftest import base, crew, served
from tests.attendance.conftest import Someone
from tests.flows.production import DENIED, Acting, Desk, add, desk, fetch, go, moved, ok, rate
from tests.flows.production import refused as refused_with
from tests.flows.test_order_charges import COPY, charge
from tests.invoices.test_invoices import admin as billing
from tests.orders.test_orders import ADDRESS, ORDERS
from titlecrm.core.catalogue import TEMPLATES, PermissionScope, capabilities_from
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Command, Identity, identity
from titlecrm.modules.assignment import assignment_settings_router as settings_router
from titlecrm.modules.orders.listing import LEAD_VIEWS, READ_ALL_VIEWS, STAFF_VIEWS
from titlecrm.modules.orders.router import assignment_router, quality_router, router

__all__ = ["base", "crew", "desk", "served"]

NOT_YOURS = (403, "orders.not_your_order")
NOT_HOLDER = (403, "orders.not_your_stage")
Case = Callable[[Desk], None]


@dataclass(frozen=True)
class WithGrants(Acting):
    grants: Mapping[str, PermissionScope]

    @override
    def _client(self) -> TestClient:
        app, http = self.served
        found = Identity(
            self.tenant,
            UserActor(self.who.account),
            capabilities_from(self.grants),
            granted=dict(self.grants),
        )
        app.dependency_overrides[identity] = lambda: found
        return http


PAIRS = {"search": ("sam", "sue"), "search_qc": ("quin", "quill"), "typing": ("tess", "tara")}


def staff(desk: Desk, who: Someone) -> WithGrants:
    return WithGrants(desk.served, desk.tenant, who, TEMPLATES["processor"].grants)


def outsider_of(desk: Desk, order: dict[str, Any], stage: str = "search") -> WithGrants:
    held = desk.holder(order, stage)
    pair = PAIRS[stage]
    return staff(desk, next(desk.crew[name] for name in pair if desk.crew[name] != held))


def holder_of(desk: Desk, order: dict[str, Any], stage: str = "search") -> WithGrants:
    return staff(desk, desk.holder(order, stage))


def fresh(desk: Desk) -> dict[str, Any]:
    return add(desk.as_(desk.admin), desk.ids)


def refused(answer: Any, expected: tuple[int, str]) -> None:
    refused_with(answer, *expected)


def post(http: Acting, order: dict[str, Any], tail: str, body: dict[str, Any] | None = None) -> Any:
    return http.post(f"{ORDERS}/{order['id']}/{tail}", json=body or {})


def seen(order: dict[str, Any]) -> dict[str, Any]:
    return {"expected_status": order["status"], "lock_version": order["lock_version"]}


def change(desk: Desk) -> None:
    order = fresh(desk)
    body = {**seen(order), "instructions": "Order the chain of title"}
    refused(post(outsider_of(desk, order), order, "change", body), DENIED)
    refused(post(holder_of(desk, order), order, "change", body), DENIED)
    ok(post(desk.as_(desk.lead), order, "change", body))


def note_add(desk: Desk) -> None:
    order = fresh(desk)
    refused(post(outsider_of(desk, order), order, "notes/add", {"body": "No"}), NOT_YOURS)
    ok(post(holder_of(desk, order), order, "notes/add", {"body": "Pulled the deed"}), 201)


def note_remove(desk: Desk) -> None:
    order = fresh(desk)
    holder = holder_of(desk, order)
    made = ok(post(holder, order, "notes/add", {"body": "Mine"}), 201)
    path = f"notes/{made['id']}/remove"
    refused(post(outsider_of(desk, order), order, path), NOT_YOURS)
    ok(post(holder, order, path), 204)


def cost_add(desk: Desk) -> None:
    order = fresh(desk)
    refused(charge(outsider_of(desk, order), order, COPY), NOT_HOLDER)
    ok(charge(holder_of(desk, order), order, COPY), 201)


def cost_remove(desk: Desk) -> None:
    order = fresh(desk)
    holder = holder_of(desk, order)
    made = ok(charge(holder, order, COPY), 201)
    path = f"costs/{made['id']}/remove"
    refused(post(outsider_of(desk, order), order, path), NOT_HOLDER)
    ok(post(holder, order, path), 204)


def move(desk: Desk) -> None:
    order = fresh(desk)
    refused(go(outsider_of(desk, order), order, "wip"), NOT_HOLDER)
    ok(go(holder_of(desk, order), order, "wip"))


def cancel(desk: Desk) -> None:
    order = fresh(desk)
    body = {**seen(order), "reason": "Client withdrew"}
    refused(post(outsider_of(desk, order), order, "cancel", body), DENIED)
    refused(post(holder_of(desk, order), order, "cancel", body), DENIED)
    ok(post(desk.as_(desk.lead), order, "cancel", body))


def reopen(desk: Desk) -> None:
    order = fresh(desk)
    lead = desk.as_(desk.lead)
    gone = {**order, **ok(post(lead, order, "cancel", {**seen(order), "reason": "Mistake"}))}
    body = {**seen(gone), "reason": "Client is back"}
    refused(post(outsider_of(desk, order), order, "reopen", body), DENIED)
    refused(post(holder_of(desk, order), order, "reopen", body), DENIED)
    ok(post(lead, order, "reopen", body))


def rating(desk: Desk) -> None:
    order = fresh(desk)
    holder = holder_of(desk, order)
    order = moved(holder, moved(holder, order, "wip"), "search_qc")
    refused(
        rate(outsider_of(desk, order, "search_qc"), order, "search"), (403, "quality.not_qc_holder")
    )
    refused(rate(holder, order, "search"), (403, "quality.self_rating"))
    ok(rate(holder_of(desk, order, "search_qc"), order, "search"))


def assign(desk: Desk) -> None:
    order = fresh(desk)
    lead = desk.as_(desk.lead)
    ok(post(lead, order, "stages/typing/unassign"))
    pick = {"staff_member_id": str(desk.crew["tara"].member)}
    refused(post(outsider_of(desk, order, "typing"), order, "stages/typing/assign", pick), DENIED)
    ok(post(lead, order, "stages/typing/assign", pick))


def reassign(desk: Desk) -> None:
    order = fresh(desk)
    held = desk.holder(order, "typing")
    other = next(desk.crew[n] for n in ("tess", "tara") if desk.crew[n] != held)
    pick = {"staff_member_id": str(other.member)}
    refused(post(outsider_of(desk, order, "typing"), order, "stages/typing/reassign", pick), DENIED)
    refused(post(staff(desk, held), order, "stages/typing/reassign", pick), DENIED)
    ok(post(desk.as_(desk.lead), order, "stages/typing/reassign", pick))


def unassign(desk: Desk) -> None:
    order = fresh(desk)
    refused(post(outsider_of(desk, order, "typing"), order, "stages/typing/unassign"), DENIED)
    refused(post(holder_of(desk, order, "typing"), order, "stages/typing/unassign"), DENIED)
    ok(post(desk.as_(desk.lead), order, "stages/typing/unassign"))


def assign_all(desk: Desk) -> None:
    order = fresh(desk)
    lead = desk.as_(desk.lead)
    ok(post(lead, order, "stages/typing/unassign"))
    refused(post(outsider_of(desk, order), order, "stages/assign-all"), DENIED)
    refused(post(holder_of(desk, order), order, "stages/assign-all"), DENIED)
    ok(post(lead, order, "stages/assign-all"))


def start(desk: Desk) -> None:
    order = fresh(desk)
    refused(post(outsider_of(desk, order), order, "stages/search/start"), NOT_HOLDER)
    ok(post(holder_of(desk, order), order, "stages/search/start"))


def pause(desk: Desk) -> None:
    order = fresh(desk)
    holder = holder_of(desk, order)
    ok(post(holder, order, "stages/search/start"))
    refused(post(outsider_of(desk, order), order, "stages/search/pause"), NOT_HOLDER)
    ok(post(holder, order, "stages/search/pause"))


def create(desk: Desk) -> None:
    who = staff(desk, desk.crew["sam"])
    refused(who.post(f"{ORDERS}/add", json={**desk.ids, **ADDRESS}), DENIED)
    add(desk.as_(desk.admin), desk.ids)


def replace(desk: Desk) -> None:
    refused(staff(desk, desk.crew["sam"]).post("/api/assignment/replace"), DENIED)
    ok(desk.as_(desk.admin).post("/api/assignment/replace"))


def give_out(desk: Desk) -> None:
    order = fresh(desk)
    with desk.owner.begin() as db:
        db.execute(
            text("UPDATE orders SET give_out_pending = true WHERE id = :id"), {"id": order["id"]}
        )
    body = {"order_ids": [order["id"]]}
    refused(holder_of(desk, order).post("/api/assignment/give-out", json=body), DENIED)
    done = ok(desk.as_(desk.lead).post("/api/assignment/give-out", json=body))
    assert [o["order_id"] for o in done["orders"]] == [order["id"]]


def key(method: str, path: str) -> str:
    return f"{method} {path.replace(':uuid', '')}"


CASES: dict[str, Case] = {
    "POST /api/orders/add": create,
    "POST /api/orders/{order_id}/change": change,
    "POST /api/orders/{order_id}/notes/add": note_add,
    "POST /api/orders/{order_id}/notes/{note_id}/remove": note_remove,
    "POST /api/orders/{order_id}/costs/add": cost_add,
    "POST /api/orders/{order_id}/costs/{cost_id}/remove": cost_remove,
    "POST /api/orders/{order_id}/move": move,
    "POST /api/orders/{order_id}/cancel": cancel,
    "POST /api/orders/{order_id}/reopen": reopen,
    "POST /api/orders/{order_id}/ratings/rate": rating,
    "POST /api/orders/{order_id}/stages/{stage}/assign": assign,
    "POST /api/orders/{order_id}/stages/{stage}/reassign": reassign,
    "POST /api/orders/{order_id}/stages/{stage}/start": start,
    "POST /api/orders/{order_id}/stages/{stage}/pause": pause,
    "POST /api/orders/{order_id}/stages/assign-all": assign_all,
    "POST /api/orders/{order_id}/stages/{stage}/unassign": unassign,
    "POST /api/assignment/replace": replace,
    "POST /api/assignment/give-out": give_out,
}
NOT_ORDER_DATA = {"POST /api/quality/settings/change"}


def command_routes() -> set[str]:
    return {
        key(method, route.path)
        for found in (router, quality_router, assignment_router, settings_router)
        for route in found.routes
        if isinstance(route, APIRoute) and route.endpoint.__annotations__.get("ctx") == Command
        for method in route.methods or ()
    }


def test_every_order_write_route_has_a_read_all_refusal_case() -> None:
    settings = {
        key(method, route.path)
        for route in settings_router.routes
        if isinstance(route, APIRoute)
        for method in route.methods or ()
    }
    found = command_routes() - settings - NOT_ORDER_DATA
    assert found == set(CASES)


@pytest.mark.parametrize("name", sorted(CASES))
def test_read_all_never_acts_but_the_assignee_or_lead_does(desk: Desk, name: str) -> None:
    CASES[name](desk)


def test_staff_hold_no_write_beyond_their_stages_and_no_intake() -> None:
    for template in ("processor", "qc"):
        grants = TEMPLATES[template].grants
        assert grants["orders.read_all"] is PermissionScope.COMPANY
        assert grants["orders.view"] is PermissionScope.OWN
        held = capabilities_from(grants)
        assert {"orders.view.all", "orders.move", "orders.edit", "orders.cancel"}.isdisjoint(held)
        assert {"orders.create", "orders.reopen", "assign.manage", "quality.rate"}.isdisjoint(held)
        assert "intake.manage" not in grants


def test_read_all_sees_charges_but_no_fee_rate_or_price_until_pricing(
    desk: Desk,
) -> None:
    order = fresh(desk)
    holder = holder_of(desk, order)
    made = ok(charge(holder, order, COPY), 201)
    outsider = outsider_of(desk, order)
    shown = fetch(outsider, order)
    assert (shown["fee"], shown["fee_breakdown"], shown["rate_card_id"]) == (None, None, None)
    assert [(c["id"], c["description"], c["amount"]) for c in shown["costs"]] == [
        (made["id"], made["description"], "4.50")
    ]
    charged = [a for a in shown["activity"] if a["kind"] == "charge_recorded"]
    assert [(a["data"]["cost_id"], a["data"]["amount"]) for a in charged] == [(made["id"], "4.50")]
    assert all(o["fee"] is None for o in ok(outsider.get(ORDERS)))
    assert fetch(holder, order)["fee"] is None
    priced = ok(billing(desk.served, desk.tenant).get(f"{ORDERS}/{order['id']}"))
    assert priced["fee"] is not None


def test_read_all_widens_seeing_only_and_removing_it_narrows_staff_to_their_own(
    desk: Desk,
) -> None:
    order = fresh(desk)
    typist = outsider_of(desk, order, "typing").who
    wide = staff(desk, typist)
    plain = WithGrants(
        desk.served,
        desk.tenant,
        typist,
        {k: v for k, v in TEMPLATES["processor"].grants.items() if k != "orders.read_all"},
    )
    path = f"{ORDERS}/{order['id']}"
    assert wide.get(path).status_code == 200
    assert wide.get(f"{path}/ratings").status_code == 200
    assert wide.get(f"{path}/neighbours").json()["position"] == 1
    assert order["id"] in {o["id"] for o in ok(wide.get(f"{ORDERS}/list"))["rows"]}
    for tail in ("", "/ratings", "/neighbours"):
        refused_with(plain.get(path + tail), 404, "orders.not_found")
    assert order["id"] not in {o["id"] for o in ok(plain.get(f"{ORDERS}/list"))["rows"]}
    refused(post(wide, order, "notes/add", {"body": "No"}), NOT_YOURS)


def keys(answer: Any) -> list[str]:
    return list(ok(answer)["counts"]["view"])


def test_the_view_counts_follow_what_the_role_can_see(desk: Desk) -> None:
    fresh(desk)
    who = desk.crew["sam"]

    def counted(grants: Mapping[str, PermissionScope]) -> list[str]:
        return keys(WithGrants(desk.served, desk.tenant, who, grants).get(f"{ORDERS}/list"))

    lead_set = [v.value for v in LEAD_VIEWS]
    wide = [v.value for v in READ_ALL_VIEWS]
    own = [v.value for v in STAFF_VIEWS]
    for template in ("admin", "ops", "lead", "sales", "accounts"):
        assert sorted(counted(TEMPLATES[template].grants)) == sorted(lead_set), template
    for template in ("processor", "qc"):
        assert sorted(counted(TEMPLATES[template].grants)) == sorted(wide), template
    plain = {k: v for k, v in TEMPLATES["processor"].grants.items() if k != "orders.read_all"}
    assert sorted(counted(plain)) == sorted(own)
