import asyncio
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.core.test_dependencies import serve
from tests.permissions.conftest import person
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Conflict
from titlecrm.main import create_app
from titlecrm.modules.clients import service as clients_service
from titlecrm.modules.clients.schemas import ClientCreate, ProductCreate, RateCardCreate
from titlecrm.modules.orders import service
from titlecrm.modules.orders.schemas import OrderCreate, OrderMove
from titlecrm.modules.sla import service as sla_service
from titlecrm.modules.sla.schemas import PromiseRuleCreate

PEOPLE: dict[UUID, UUID] = {}
ORDERS = "/api/orders"
ALL = (
    "orders.view",
    "orders.create",
    "orders.move",
    "orders.cancel",
    "orders.reopen",
    "pricing",
    "clients.manage",
    "rates.manage",
    "rates.view",
    "settings.workflow.manage",
)
ADDRESS = {
    "property_street": "12 Elm St",
    "property_city": "Albany",
    "property_state": "NY",
}


@pytest.fixture(autouse=True)
async def staff(company_engine: AsyncEngine, tenant: UUID) -> None:
    PEOPLE[tenant] = await person(company_engine, tenant)


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


def admin(served: tuple[FastAPI, TestClient], tenant: UUID, *capabilities: str) -> TestClient:
    app, http = served
    who = Identity(tenant, UserActor(PEOPLE[tenant]), frozenset(capabilities or ALL))
    app.dependency_overrides[identity] = lambda: who
    return http


def seed(http: TestClient, code: str = "MGR", hours: int = 24, **client: Any) -> dict[str, str]:
    made = http.post("/api/clients/add", json={"code": code, "name": f"Client {code}", **client})
    product = http.post("/api/products/add", json={"code": f"P{code}", "name": "Product"})
    ids = {"client_id": made.json()["id"], "product_id": product.json()["id"]}
    http.post(
        "/api/rate-cards/add",
        json={**ids, "effective_from": "2020-01-01", "amount": "30.00"},
    )
    http.post("/api/promise-rules/add", json={**ids, "promise_hours": hours})
    return ids


def create(http: TestClient, ids: dict[str, str], **extra: Any) -> dict[str, Any]:
    made = http.post(f"{ORDERS}/add", json={**ids, **ADDRESS, **extra})
    assert made.status_code == 201, made.text
    return made.json()


def move(
    http: TestClient, order: dict[str, Any], to: str, reason: str | None = None, **extra: Any
) -> Any:
    return http.post(
        f"{ORDERS}/{order['id']}/move",
        json={
            "to": to,
            "expected_status": order["status"],
            "lock_version": order["lock_version"],
            "reason": reason,
            **extra,
        },
    )


def test_creation_prices_and_dates_the_order_and_makes_five_stages(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    received = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)
    made = create(
        http,
        ids,
        client_file_number="F-77",
        received_at=received.isoformat(),
        property_zip="12207",
    )
    assert made["number"] == "ORD-00001"
    assert (made["status"], made["tier"], made["standing"]) == ("search", "standard", "late")
    assert made["fee"] == "30.00"
    assert made["due_at"] == "2026-10-02T09:00:00Z"
    assert (made["promise_hours"], made["turnaround_hours"], made["lock_version"]) == (24, 24, 0)
    assert made["fee_breakdown"]["total"] == "30.00"
    assert made["fee_breakdown"]["clock"] == "calendar"
    assert made["rate_card_id"] is not None
    assert [s["stage"] for s in made["stages"]] == [
        "search",
        "search_qc",
        "typing",
        "typing_qc",
        "rts",
    ]
    assert {s["status"] for s in made["stages"]} == {"unplaced"}
    assert [e["kind"] for e in made["events"]] == ["created"]
    assert create(http, ids)["number"] == "ORD-00002"


@pytest.mark.parametrize(
    ("tier", "fee", "hours"),
    [("standard", "30.00", 24), ("priority", "34.00", 12), ("rush", "39.00", 6)],
)
def test_tiers_set_the_price_and_the_due_time(
    served: tuple[FastAPI, TestClient], tenant: UUID, tier: str, fee: str, hours: int
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    received = datetime(2026, 10, 1, 0, 0, tzinfo=UTC)
    made = create(http, ids, tier=tier, received_at=received.isoformat())
    assert made["fee"] == fee
    assert made["turnaround_hours"] == hours
    due = received + timedelta(hours=hours)
    assert made["due_at"] == due.strftime("%Y-%m-%dT%H:%M:%SZ")
    assert made["fee_breakdown"]["tier"] == tier


def test_a_clients_own_divisors_and_minimum_override_the_tier_rule(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, priority_divisor=3, rush_divisor=12, rush_minimum_hours=6)
    priority = create(http, ids, tier="priority")
    rush = create(http, ids, tier="rush")
    assert priority["turnaround_hours"] == 8
    assert rush["turnaround_hours"] == 6


def test_a_short_promise_is_never_stretched_to_the_four_hour_floor(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, hours=3)
    assert create(http, ids, tier="rush")["turnaround_hours"] == 3
    other = seed(http, code="OTH", hours=8)
    assert create(http, other, tier="rush")["turnaround_hours"] == 4


def test_the_price_is_frozen_when_the_rate_changes_later(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    made = create(http, ids)
    card = http.get("/api/rate-cards", params={"client_id": ids["client_id"]}).json()[0]
    http.post(f"/api/rate-cards/{card['id']}/change", json={"amount": "99.00"})
    again = http.get(f"{ORDERS}/{made['id']}").json()
    assert again["fee"] == "30.00"
    assert create(http, ids)["fee"] == "99.00"


def test_creation_refusals(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    bare = http.post("/api/clients/add", json={"code": "BARE", "name": "No rates"}).json()
    product = http.post("/api/products/add", json={"code": "ZZ", "name": "Zed"}).json()
    nothing = {"client_id": bare["id"], "product_id": product["id"], **ADDRESS}
    assert problem(http.post(f"{ORDERS}/add", json=nothing)) == (404, "clients.no_rate")
    unknown = {**ids, **ADDRESS, "county_id": "0192f3a0-0000-7000-8000-000000000000"}
    assert problem(http.post(f"{ORDERS}/add", json=unknown)) == (404, "counties.not_found")
    future = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    assert problem(http.post(f"{ORDERS}/add", json={**ids, **ADDRESS, "received_at": future})) == (
        422,
        "orders.received_in_future",
    )
    http.post(f"/api/clients/{ids['client_id']}/deactivate")
    assert problem(http.post(f"{ORDERS}/add", json={**ids, **ADDRESS})) == (
        409,
        "clients.client_inactive",
    )
    assert http.post(f"{ORDERS}/add", json={**ids, "property_street": "x"}).status_code == 422


def test_a_county_can_be_attached(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant, *ALL, "counties.manage", "counties.view")
    ids = seed(http)
    county = http.post("/api/counties/add", json={"state": "NY", "name": "Albany"}).json()
    made = create(http, ids, county_id=county["id"])
    assert made["county_id"] == county["id"]


def test_the_happy_path_moves_through_every_status_to_sent_and_records_events(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    for step, to in enumerate(
        ["wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent"], start=1
    ):
        moved = move(http, order, to)
        assert moved.status_code == 200, moved.text
        order = {**order, **moved.json()}
        assert order["lock_version"] == step
    assert order["standing"] == "done"
    assert {s["status"] for s in order["stages"]} == {"finished"}
    detail = http.get(f"{ORDERS}/{order['id']}").json()
    assert [e["kind"] for e in detail["events"]] == ["created", *["moved"] * 7]
    assert detail["events"][-1]["from_status_code"] == "upload"
    assert detail["events"][-1]["to_status_code"] == "sent"
    assert detail["delivered_at"] is not None
    assert problem(move(http, order, "search")) == (409, "orders.locked")


def test_an_exception_needs_a_reason_pauses_the_clock_and_returns_with_a_pushed_due_time(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    assert problem(move(http, order, "hold")) == (422, "orders.reason_required")
    held = move(http, order, "hold", "Waiting on client", note="called twice").json()
    assert (held["status"], held["resume_status"], held["standing"]) == ("hold", "search", "paused")
    assert held["paused_at"] is not None
    back = move(http, held, "search").json()
    assert (back["status"], back["resume_status"], back["paused_at"]) == ("search", None, None)
    assert back["due_at"] >= order["due_at"]
    events = http.get(f"{ORDERS}/{order['id']}").json()["events"]
    assert (events[1]["reason"], events[1]["note"]) == ("Waiting on client", "called twice")
    assert "due_at_was" in events[2]["data"]


def test_a_move_from_a_stage_reopens_later_stages_when_going_back(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    for to in ("wip", "search_qc", "typing", "typing_qc"):
        order = {**order, **move(http, order, to).json()}
    back = move(http, order, "search_qc").json()
    stages = {s["stage"]: s["status"] for s in back["stages"]}
    assert stages == {
        "search": "finished",
        "search_qc": "in_progress",
        "typing": "unplaced",
        "typing_qc": "unplaced",
        "rts": "unplaced",
    }


def test_cancel_and_reopen_record_who_why_and_notes(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    seen = {"expected_status": "search", "lock_version": 0}
    url = f"{ORDERS}/{order['id']}"
    assert http.post(f"{url}/cancel", json={**seen}).status_code == 422
    canceled = http.post(f"{url}/cancel", json={**seen, "reason": "Duplicate", "note": "see ORD-9"})
    assert canceled.status_code == 200
    body = canceled.json()
    assert (body["status"], body["standing"], body["cancel_reason"], body["cancel_note"]) == (
        "canceled",
        "canceled",
        "Duplicate",
        "see ORD-9",
    )
    assert body["cancelled_by_id"] is not None
    assert body["cancelled_at"] is not None
    assert problem(move(http, {**order, **body}, "search")) == (409, "orders.locked")
    assert problem(
        http.post(
            f"{url}/reopen",
            json={"expected_status": "canceled", "lock_version": 1, "reason": "x"},
        )
    ) == (409, "orders.locked")


def test_reopen_a_sent_order_with_a_reason(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    for to in ("wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent"):
        order = {**order, **move(http, order, to).json()}
    url = f"{ORDERS}/{order['id']}/reopen"
    seen = {"expected_status": "sent", "lock_version": order["lock_version"]}
    assert http.post(url, json=seen).status_code == 422
    reopened = http.post(url, json={**seen, "reason": "Wrong parcel", "to": "typing"}).json()
    assert (reopened["status"], reopened["reopen_reason"], reopened["delivered_at"]) == (
        "typing",
        "Wrong parcel",
        None,
    )
    assert reopened["reopened_by_id"] is not None
    stages = {s["stage"]: s["status"] for s in reopened["stages"]}
    assert stages["search_qc"] == "finished"
    assert stages["typing"] == "in_progress"
    events = http.get(f"{ORDERS}/{order['id']}").json()["events"]
    assert events[-1]["kind"] == "reopened"
    assert events[-1]["reason"] == "Wrong parcel"


def test_a_stale_status_or_version_is_a_409(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    moved = {**order, **move(http, order, "wip").json()}
    assert problem(move(http, order, "wip")) == (409, "orders.status_changed")
    stale_version = {**moved, "lock_version": 0}
    assert problem(move(http, stale_version, "search_qc")) == (409, "orders.version_changed")
    assert move(http, moved, "search_qc").status_code == 200


def test_list_filters_search_and_page(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant)
    first, second = seed(http), seed(http, code="OTH")
    base = datetime(2026, 9, 1, tzinfo=UTC)
    one = create(
        http,
        first,
        client_file_number="LN-100",
        received_at=base.isoformat(),
        property_street="9 Oak Lane",
    )
    two = create(http, second, received_at=(base + timedelta(days=1)).isoformat())
    three = create(http, first, received_at=(base + timedelta(days=2)).isoformat())
    move(http, three, "wip")
    listed = http.get(ORDERS).json()
    assert [o["id"] for o in listed] == [three["id"], two["id"], one["id"]]
    by_client = http.get(ORDERS, params={"client_id": second["client_id"]}).json()
    assert [o["id"] for o in by_client] == [two["id"]]
    assert [o["id"] for o in http.get(ORDERS, params={"status": "wip"}).json()] == [three["id"]]
    assert [o["id"] for o in http.get(ORDERS, params={"q": "ln-100"}).json()] == [one["id"]]
    assert [o["id"] for o in http.get(ORDERS, params={"q": "oak lane"}).json()] == [one["id"]]
    assert [o["id"] for o in http.get(ORDERS, params={"q": "ORD-00002"}).json()] == [two["id"]]
    assert http.get(ORDERS, params={"q": "%"}).json() == []
    page = http.get(ORDERS, params={"limit": 2}).json()
    rest = http.get(
        ORDERS,
        params={"before_received_at": page[-1]["received_at"], "before_id": page[-1]["id"]},
    ).json()
    assert [o["id"] for o in rest] == [one["id"]]
    assert http.get(ORDERS, params={"before_id": one["id"]}).status_code == 422
    assert len(listed[0]["stages"]) == 5


def test_capabilities_gate_every_route_and_pricing_hides_the_fee(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = create(http, ids)
    seen = {"expected_status": "search", "lock_version": 0}
    for held, action in [
        ("orders.view", lambda: http.get(ORDERS)),
        ("orders.view", lambda: http.get(f"{ORDERS}/{order['id']}")),
        ("orders.create", lambda: http.post(f"{ORDERS}/add", json={**ids, **ADDRESS})),
        ("orders.move", lambda: move(http, order, "wip")),
        (
            "orders.cancel",
            lambda: http.post(f"{ORDERS}/{order['id']}/cancel", json={**seen, "reason": "x"}),
        ),
        (
            "orders.reopen",
            lambda: http.post(f"{ORDERS}/{order['id']}/reopen", json={**seen, "reason": "x"}),
        ),
    ]:
        others = tuple(c for c in ALL if c != held)
        admin(served, tenant, *others)
        assert problem(action()) == (403, "permissions.missing"), held
    admin(served, tenant, "orders.view")
    detail = http.get(f"{ORDERS}/{order['id']}").json()
    assert (detail["fee"], detail["fee_breakdown"]) == (None, None)
    assert http.get(ORDERS).json()[0]["fee"] is None
    admin(served, tenant, "orders.view", "pricing")
    assert http.get(f"{ORDERS}/{order['id']}").json()["fee"] == "30.00"


def test_another_company_cannot_see_or_change_the_order(
    served: tuple[FastAPI, TestClient], tenant: UUID, other_tenant: UUID
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    admin(served, other_tenant)
    assert http.get(ORDERS).json() == []
    assert problem(http.get(f"{ORDERS}/{order['id']}")) == (404, "orders.not_found")
    assert problem(move(http, order, "wip")) == (404, "orders.not_found")
    mine = seed(http)
    assert create(http, mine)["number"] == "ORD-00001"


def cancel_without_reason(owner: Engine, tenant: UUID, order_id: str) -> None:
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant)})
        db.execute(
            text("UPDATE orders SET status_code = 'canceled' WHERE id = :o"), {"o": order_id}
        )


def test_the_database_keeps_exactly_five_unique_stages_and_a_reasoned_cancel(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    order = create(http, seed(http))
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant)})
        count = db.execute(
            text("SELECT count(*) FROM order_stages WHERE order_id = :o"), {"o": order["id"]}
        ).scalar_one()
        assert count == 5
    with pytest.raises(IntegrityError):
        cancel_without_reason(owner, tenant, order["id"])


async def contend(
    engine: AsyncEngine, ctx: RequestContext, order_id: UUID, gate: asyncio.Barrier, body: OrderMove
) -> str:
    try:
        async with transaction(engine, ctx) as scoped:
            await gate.wait()
            await service.move_order(scoped, order_id, body)
    except Conflict as refused:
        return refused.code
    return "moved"


@pytest.mark.concurrency
async def test_two_people_moving_the_same_order_at_once_one_wins_and_one_gets_409(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    setup = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(PEOPLE[tenant]),
        tenant_id=tenant,
        capabilities=frozenset(
            {
                "orders.create",
                "orders.move",
                "clients.manage",
                "rates.manage",
                "settings.workflow.manage",
            }
        ),
    )
    async with transaction(company_engine, setup) as scoped:
        made = await clients_service.create_client(scoped, ClientCreate(code="RACE", name="Race"))
        product = await clients_service.create_product(
            scoped, ProductCreate(code="PRACE", name="Race product")
        )
        await clients_service.create_rate_card(
            scoped,
            RateCardCreate.model_validate(
                {
                    "client_id": made.id,
                    "product_id": product.id,
                    "effective_from": "2020-01-01",
                    "amount": "30.00",
                }
            ),
        )
        await sla_service.create_promise_rule(
            scoped, PromiseRuleCreate(client_id=made.id, product_id=product.id, promise_hours=24)
        )
        order = await service.create_order(
            scoped,
            OrderCreate(
                client_id=made.id,
                product_id=product.id,
                property_street="1 Main",
                property_city="Troy",
                property_state="NY",
            ),
        )
    gate = asyncio.Barrier(2)
    first = OrderMove(to="wip", expected_status=order.status, lock_version=order.lock_version)
    outcomes = await asyncio.gather(
        contend(company_engine, setup, order.id, gate, first),
        contend(company_engine, setup, order.id, gate, first),
    )
    assert sorted(outcomes) == ["moved", "orders.status_changed"]
    second = OrderMove(to="search_qc", expected_status="wip", lock_version=1)
    again = await asyncio.gather(
        contend(company_engine, setup, order.id, gate, second),
        contend(company_engine, setup, order.id, gate, second),
    )
    assert sorted(again) == ["moved", "orders.status_changed"]
    stale = OrderMove(to="typing", expected_status="search_qc", lock_version=1)
    assert await contend(company_engine, setup, order.id, asyncio.Barrier(1), stale) == (
        "orders.version_changed"
    )
