from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.assignment.conftest import BOSS, Crew, acts, seed
from tests.orders.test_orders import ADDRESS, ORDERS, create
from titlecrm.modules.orders.rules import Stage

Served = tuple[FastAPI, TestClient]
BACK = (*BOSS, "orders.backdate")
RECEIVED = datetime(2026, 10, 1, 9, 0, tzinfo=UTC)


def body(ids: dict[str, str], **extra: Any) -> dict[str, Any]:
    return {**ids, **ADDRESS, "received_at": RECEIVED.isoformat(), **extra}


def preview(http: TestClient, ids: dict[str, str], **extra: Any) -> Any:
    return http.post(f"{ORDERS}/preview", json=body(ids, **extra))


def test_preview_then_create_agree_on_due_fee_checkpoints_and_first_assignee(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant, *BACK)
    ids = seed(http)
    for tier in ("standard", "priority", "rush"):
        shown = preview(http, ids, tier=tier)
        assert shown.status_code == 200, shown.text
        shown = shown.json()
        made = create(http, ids, tier=tier, received_at=RECEIVED.isoformat())
        assert shown["due_at"] == made["due_at"]
        assert shown["pricing"]["fee"] == made["fee"]
        assert shown["pricing"]["breakdown"] == made["fee_breakdown"]
        assert shown["turnaround_hours"] == made["turnaround_hours"]
        held = {s["stage"]: s for s in made["stages"]}
        assert shown["checkpoints"].keys() == held.keys()
        for stage, at in shown["checkpoints"].items():
            assert at == held[stage]["checkpoint_at"]
        first = shown["first_assignee"]
        assert first["stage"] == Stage.SEARCH.value
        assert first["account_id"] == held["search"]["assignee_id"]
        assert first["trace"] == held["search"]["placement_trace"]


def test_preview_writes_nothing(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant, *BACK)
    ids = seed(http)
    assert preview(http, ids).status_code == 200
    assert http.get(ORDERS).json() == []
    assert create(http, ids)["number"] == "ORD-00001"


def test_preview_shows_both_zones(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant, *BACK)
    shown = preview(http, seed(http)).json()
    assert shown["client_zone"] == "America/New_York"
    assert shown["staff_zone"] == "Asia/Kolkata"
    assert shown["due_client"].endswith("-04:00")
    assert shown["due_staff"].endswith("+05:30")
    assert shown["due_at"] == "2026-10-02T09:00:00Z"


def test_the_fee_is_hidden_without_pricing(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant, *BACK)
    ids = seed(http)
    plain = acts(served, tenant, "orders.create", "orders.view", "orders.backdate")
    shown = preview(plain, ids)
    assert shown.status_code == 200
    assert shown.json()["pricing"] is None
    assert "30.00" not in shown.text
    assert shown.json()["first_assignee"]["account_id"] is not None


def test_preview_needs_the_create_capability(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant, *BACK)
    ids = seed(http)
    denied = preview(acts(served, tenant, "orders.view", "orders.backdate"), ids)
    assert denied.status_code == 403


def test_a_county_reports_its_links(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant, *BACK, "counties.manage", "counties.view")
    ids = seed(http)
    county = http.post("/api/counties/add", json={"state": "NY", "name": "Albany"})
    assert county.status_code == 201, county.text
    got = preview(http, ids, county_id=county.json()["id"])
    assert got.status_code == 200, got.text
    shown = got.json()["county"]
    assert (shown["name"], shown["exists"], shown["links"]) == ("Albany", True, [])
    assert shown["healthy"] is False


def test_validation_errors_match_create(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant, *BACK)
    ids = seed(http)
    cases: list[dict[str, Any]] = [
        {"received_at": "1999-01-01T00:00:00Z"},
        {"received_at": "2999-01-01T00:00:00Z"},
        {"county_id": "00000000-0000-0000-0000-000000000001"},
        {"property_state": "ny"},
        {"tier": "bogus"},
        {"client_id": "00000000-0000-0000-0000-000000000001"},
    ]
    for extra in cases:
        same = {**body(ids), **extra}
        a = http.post(f"{ORDERS}/preview", json=same)
        b = http.post(f"{ORDERS}/add", json=same)
        assert a.status_code == b.status_code, extra
        assert a.status_code >= 400
        drop = {"instance", "request_id"}
        first = {k: v for k, v in a.json().items() if k not in drop}
        assert first == {k: v for k, v in b.json().items() if k not in drop}, extra


def test_the_trace_and_cause_detail_need_assign_view(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant, *BACK)
    ids = seed(http)
    seen = preview(http, ids).json()["assignees"]
    assert any(row["trace"] for row in seen)
    plain = acts(served, tenant, "orders.create", "orders.view", "orders.backdate")
    shown = preview(plain, ids).json()["assignees"]
    assert all(row["trace"] == [] and row["detail"] is None for row in shown)
    assert any(row["account_id"] is not None for row in shown)
