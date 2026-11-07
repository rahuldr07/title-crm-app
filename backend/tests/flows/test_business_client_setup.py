from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture
from tests.orders.test_orders import ADDRESS

__all__ = ["crew_fixture", "world_fixture"]

CLIENTS = "/api/clients"
RATES = "/api/rate-cards"
CHICAGO = ZoneInfo("America/Chicago")


def order(world: World, ids: dict[str, str], **extra: Any) -> Any:
    return world.acting("admin").post("/api/orders/add", json={**ids, **ADDRESS, **extra})


def set_up(world: World) -> dict[str, Any]:
    admin = world.acting("admin")
    made = admin.post(
        f"{CLIENTS}/add",
        json={
            "code": "RIDG",
            "name": "Ridgeline Title",
            "payment_terms_days": 15,
            "timezone": "America/Chicago",
            "billing_email": "AP@Ridgeline.example",
            "phone": "+1 512 555 0100",
            "deal_value": "4800.00",
        },
    )
    assert made.status_code == 201, made.text
    client = made.json()
    assert (client["billing_email"], client["payment_terms_days"], client["deal_value"]) == (
        "ap@ridgeline.example",
        15,
        "4800.00",
    )
    url = f"{CLIENTS}/{client['id']}"
    bad = admin.post(f"{url}/change", json={"billing_email": "billing at ridgeline"})
    assert bad.status_code == 422
    changed = admin.post(
        f"{url}/change",
        json={"billing_email": "billing@ridgeline.example", "phone": None, "priority_divisor": 3},
    ).json()
    assert (changed["billing_email"], changed["phone"], changed["priority_divisor"]) == (
        "billing@ridgeline.example",
        None,
        3,
    )
    return client


def price(world: World, ids: dict[str, str], on: date) -> tuple[str, str, str]:
    found = world.acting("admin").get(f"{RATES}/lookup", params={**ids, "on": on.isoformat()})
    body = found.json()
    return body["standard"], body["priority"], body["rush"]


def rate_and_order(world: World, client: dict[str, Any]) -> dict[str, str]:
    admin = world.acting("admin")
    product = admin.post(
        "/api/products/add", json={"code": "COS", "name": "Current Owner Search"}
    ).json()
    ids = {"client_id": client["id"], "product_id": product["id"]}
    general = {"product_id": product["id"], "effective_from": "2020-01-01", "amount": "25.00"}
    assert admin.post(f"{RATES}/add", json=general).json()["client_id"] is None
    own = admin.post(
        f"{RATES}/add", json={**ids, "effective_from": "2020-01-01", "amount": "21.00"}
    ).json()
    again = admin.post(f"{RATES}/add", json={**ids, "effective_from": "2020-01-01", "amount": "1"})
    assert problem(again) == (409, "clients.rate_exists")
    today = datetime.now(CHICAGO).date()
    later = today + timedelta(days=10)
    admin.post(f"{RATES}/add", json={**ids, "effective_from": later.isoformat(), "amount": "19.50"})
    assert price(world, ids, today) == ("21.00", "25.00", "30.00")
    assert price(world, ids, later) == ("19.50", "23.50", "28.50")
    admin.post("/api/promise-rules/add", json={**ids, "promise_hours": 24})
    first = order(world, ids, tier="priority")
    assert first.status_code == 201, first.text
    assert (first.json()["fee"], first.json()["turnaround_hours"]) == ("25.00", 8)
    admin.post(f"{RATES}/{own['id']}/change", json={"amount": "23.00"})
    second = order(world, ids).json()
    assert second["fee"] == "23.00"
    assert admin.get(f"/api/orders/{first.json()['id']}").json()["fee"] == "25.00"
    assert admin.post(f"{RATES}/{own['id']}/remove").status_code == 204
    kept = admin.get(f"/api/orders/{second['id']}").json()
    assert (kept["fee"], kept["rate_card_id"]) == ("23.00", None)
    assert price(world, ids, today) == ("25.00", "29.00", "34.00")
    return ids


def remove_or_keep(world: World, client: dict[str, Any], ids: dict[str, str]) -> None:
    admin = world.acting("admin")
    url = f"{CLIENTS}/{client['id']}"
    spare = admin.post(f"{CLIENTS}/add", json={"code": "TEMP", "name": "Typo Client"}).json()
    assert admin.post(f"{CLIENTS}/{spare['id']}/remove").status_code == 204
    in_use = admin.post(f"{url}/remove")
    assert problem(in_use) == (409, "clients.in_use")
    assert in_use.json()["detail"].endswith("Mark it inactive instead.")
    assert admin.post(f"{url}/deactivate").json()["active"] is False
    assert problem(order(world, ids)) == (409, "clients.client_inactive")
    assert admin.post(f"{url}/activate").json()["active"] is True
    assert order(world, ids).status_code == 201
    assert [row["code"] for row in admin.get(CLIENTS).json()] == ["RIDG"]


def refusals(world: World, client: dict[str, Any], ids: dict[str, str]) -> None:
    url = f"{CLIENTS}/{client['id']}"
    billing = world.acting("billing")
    assert problem(billing.post(f"{CLIENTS}/add", json={"code": "BILL", "name": "x"})) == DENIED
    card = {**ids, "effective_from": "2030-01-01", "amount": "1.00"}
    assert problem(billing.post(f"{RATES}/add", json=card)) == DENIED
    assert problem(billing.post(f"{url}/remove")) == DENIED
    for who in ("lead", "sales", "staff"):
        other = world.acting(who)
        assert problem(other.get(CLIENTS)) == DENIED, who
        assert problem(other.post(f"{url}/change", json={"name": "x"})) == DENIED, who
        lookup = {**ids, "on": "2026-01-01"}
        assert problem(other.get(f"{RATES}/lookup", params=lookup)) == DENIED, who


def test_a_client_is_set_up_priced_and_kept_from_removal_once_used(world: World) -> None:
    client = set_up(world)
    ids = rate_and_order(world, client)
    remove_or_keep(world, client, ids)
    refusals(world, client, ids)
