from typing import Any
from uuid import UUID, uuid7

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.company.test_company import problem
from tests.orders.test_orders import (
    ADDRESS,
    ALL,
    ORDERS,
    PEOPLE,
    admin,
    create,
    move,
    seed,
    served,
    staff,
    waive_ratings,
)
from titlecrm.core.catalogue import PermissionScope, grants_of
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity

__all__ = ["served", "staff"]
Served = tuple[FastAPI, TestClient]
EDITOR = ("orders.view", "orders.view.all", "orders.edit")
DETAILS = {
    "parcel_number": "12-34",
    "effective_on": "2026-09-15",
    "instructions": "Hold for DOT",
    "buyers": ["Jane Doe", "Ann Lee"],
    "sellers": ["John Roe"],
}


def test_an_order_keeps_its_parcel_dates_instructions_and_parties(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = create(http, seed(http), **DETAILS)
    found = http.get(f"{ORDERS}/{made['id']}").json()
    assert {k: found[k] for k in DETAILS} == DETAILS
    listed = http.get(ORDERS).json()[0]
    assert listed["parcel_number"] == "12-34"
    assert "buyers" not in listed


def test_a_blank_party_name_is_refused(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    answer = http.post(f"{ORDERS}/add", json={**ids, **ADDRESS, "buyers": ["  "]})
    assert answer.status_code == 422


def change(http: TestClient, order: dict[str, Any], **fields: Any) -> Any:
    seen = {"expected_status": order["status"], "lock_version": order["lock_version"]}
    return http.post(f"{ORDERS}/{order['id']}/change", json={**seen, **fields})


def test_a_lead_edits_the_details_and_the_history_says_what_changed(
    served: Served, tenant: UUID
) -> None:
    made = create(admin(served, tenant), seed(admin(served, tenant)), **DETAILS)
    lead = admin(served, tenant, *EDITOR)
    edited = change(lead, made, instructions="Call first", buyers=["Kim Wu"], parcel_number=None)
    assert edited.status_code == 200, edited.text
    found = edited.json()
    assert (found["instructions"], found["buyers"], found["sellers"]) == (
        "Call first",
        ["Kim Wu"],
        ["John Roe"],
    )
    assert (found["parcel_number"], found["lock_version"]) == (None, made["lock_version"] + 1)
    assert found["events"][-1]["kind"] == "changed"
    assert found["events"][-1]["data"] == {"fields": ["buyers", "instructions", "parcel_number"]}


def test_an_edit_needs_the_current_version_an_open_order_and_orders_edit(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = create(http, seed(http))
    assert problem(change(admin(served, tenant, "orders.view"), made, instructions="x")) == (
        403,
        "permissions.missing",
    )
    lead = admin(served, tenant, *EDITOR)
    assert change(lead, made, instructions="x").status_code == 200
    assert problem(change(lead, made, instructions="y")) == (409, "orders.version_changed")
    http = admin(served, tenant)
    seen = {"expected_status": "search", "lock_version": made["lock_version"] + 1}
    cancelled = http.post(f"{ORDERS}/{made['id']}/cancel", json={**seen, "reason": "Dup"})
    assert cancelled.status_code == 200, cancelled.text
    lead = admin(served, tenant, *EDITOR)
    assert problem(change(lead, cancelled.json(), instructions="z")) == (409, "orders.locked")


def note(http: TestClient, order: dict[str, Any], body: str) -> Any:
    return http.post(f"{ORDERS}/{order['id']}/notes/add", json={"body": body})


def working(served: Served, tenant: UUID, scope: PermissionScope | None) -> TestClient:
    app, http = served
    held = frozenset(ALL)
    extra = {} if scope is None else {"orders.work": scope}
    found = Identity(tenant, UserActor(PEOPLE[tenant]), held, granted={**grants_of(held), **extra})
    app.dependency_overrides[identity] = lambda: found
    return http


def test_a_note_needs_orders_work_reaching_the_order_and_only_its_author_removes_it(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = create(http, seed(http))
    for scope in (None, PermissionScope.OWN):
        assert problem(note(working(served, tenant, scope), made, "x")) == (
            403,
            "orders.not_your_order",
        )
    http = working(served, tenant, PermissionScope.DEPARTMENT)
    added = note(http, made, "Called the county")
    assert added.status_code == 201, added.text
    gone = f"{ORDERS}/{made['id']}/notes/{added.json()['id']}/remove"
    shown = http.get(f"{ORDERS}/{made['id']}").json()["notes"]
    assert [(n["body"], n["visibility"]) for n in shown] == [("Called the county", "internal")]
    app, _ = served
    other = Identity(tenant, UserActor(uuid7()), frozenset(ALL))
    app.dependency_overrides[identity] = lambda: other
    assert problem(http.post(gone)) == (403, "orders.not_your_note")
    http = working(served, tenant, PermissionScope.COMPANY)
    assert http.post(gone).status_code == 204
    assert http.get(f"{ORDERS}/{made['id']}").json()["notes"] == []
    assert problem(http.post(gone)) == (404, "orders.note_not_found")
    assert note(http, made, "   ").status_code == 422


def test_a_pricing_holder_records_costs_others_see_without_billable_but_cannot_add(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = create(http, seed(http))
    costs = f"{ORDERS}/{made['id']}/costs"
    added = http.post(f"{costs}/add", json={"description": "County copy fee", "amount": "12.50"})
    assert added.status_code == 201, added.text
    found = http.get(f"{ORDERS}/{made['id']}").json()["costs"]
    assert [(c["description"], c["amount"], c["billable"]) for c in found] == [
        ("County copy fee", "12.50", True)
    ]
    assert http.post(f"{costs}/add", json={"description": "x", "amount": "-1"}).status_code == 422
    viewer = admin(served, tenant, "orders.view", "orders.view.all")
    seen = viewer.get(f"{ORDERS}/{made['id']}").json()["costs"]
    assert [(c["amount"], c["billable"]) for c in seen] == [("12.50", None)]
    assert problem(viewer.post(f"{costs}/add", json={"description": "x", "amount": "1"})) == (
        403,
        "orders.not_your_stage",
    )
    http = admin(served, tenant)
    assert http.post(f"{costs}/{added.json()['id']}/remove").status_code == 204
    assert http.get(f"{ORDERS}/{made['id']}").json()["costs"] == []


def sent(http: TestClient, order: dict[str, Any], **extra: Any) -> dict[str, Any]:
    for to in ("wip", "search_qc", "typing", "typing_qc", "rts", "upload"):
        order = {**order, **move(http, order, to).json()}
    moved = move(http, order, "sent", **extra)
    assert moved.status_code == 200, moved.text
    return {**order, **moved.json()}


def test_sending_records_how_the_order_was_delivered(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    waive_ratings(http)
    ids = seed(http)
    assert sent(http, create(http, ids), delivery_method="qualia")["delivery_method"] == "qualia"
    order = sent(http, create(http, ids))
    assert order["delivery_method"] == "email"
    seen = {"expected_status": "sent", "lock_version": order["lock_version"]}
    again = http.post(f"{ORDERS}/{order['id']}/reopen", json={**seen, "reason": "Wrong parcel"})
    assert again.json()["delivery_method"] is None
    early = move(http, create(http, ids), "wip", delivery_method="email")
    assert problem(early) == (422, "orders.delivery_only_on_send")
