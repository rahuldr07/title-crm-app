import asyncio
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import BOSS, LEAD, Crew, Hiring, acts, by_stage, seed, staffer
from tests.assignment.test_placement import off_roster
from tests.orders.test_orders import ADDRESS, ORDERS, create, move, waive_ratings

Served = tuple[FastAPI, TestClient]
PREVIEW = "/api/orders/{id}/stages/assign-all/preview"
COMMAND = "/api/orders/{id}/stages/assign-all"
OVER = "assignment.over_target"
PEOPLE_RIGHTS = (*BOSS, "people.manage", "people.view")


def preview(http: TestClient, order: dict[str, Any]) -> Any:
    return http.post(PREVIEW.format(id=order["id"]))


def assign_all(http: TestClient, order: dict[str, Any], **body: Any) -> Any:
    return http.post(COMMAND.format(id=order["id"]), json=body)


def by_hand_only(http: TestClient) -> None:
    done = http.post("/api/assignment/settings/change", json={"auto_place": False})
    assert done.status_code == 200, done.text


def put(http: TestClient, order: dict[str, Any], stage: str, who: Any) -> dict[str, Any]:
    done = http.post(
        f"{ORDERS}/{order['id']}/stages/{stage}/assign",
        json={"staff_member_id": str(who.member)},
    )
    assert done.status_code == 200, done.text
    return done.json()


def cover(http: TestClient, name: str, stage: str, *who: Any) -> None:
    made = http.post(
        "/api/assignment/rules/add",
        json={
            "name": name,
            "kind": "cover",
            "stage": stage,
            "person_ids": [str(p.member) for p in who],
        },
    )
    assert made.status_code == 201, made.text


def target(served: Served, tenant: UUID, who: Any, value: int) -> None:
    editor = acts(served, tenant, *PEOPLE_RIGHTS)
    done = editor.post(f"/api/staff/{who.member}/change", json={"daily_target_count": value})
    assert done.status_code == 200, done.text


def test_assign_all_places_every_open_stage_and_leaves_finished_and_held_ones(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    waive_ratings(http)
    by_hand_only(http)
    order = create(http, seed(http))
    put(http, order, "search", crew["sue"])
    order = put(http, order, "typing", crew["tom"])
    for to in ("wip", "search_qc"):
        order = move(http, order, to).json()
    held = by_stage(order)
    assert held["search"]["status"] == "finished"
    assert held["search_qc"]["assignee_id"] is None
    planned = preview(http, order)
    assert planned.status_code == 200, planned.text
    assert [p["stage"] for p in planned.json()["picks"]] == ["search_qc", "typing_qc", "rts"]
    assert planned.json()["left"] == []
    assert planned.json()["over_target"] is False
    done = assign_all(http, order)
    assert done.status_code == 200, done.text
    rows = by_stage(done.json()["order"])
    assert rows["search"]["finished_by_id"] == str(crew["sue"].account)
    assert rows["typing"]["assignee_id"] == str(crew["tom"].account)
    assert rows["typing"]["placement_source"] == "manual"
    for stage in ("search_qc", "typing_qc", "rts"):
        assert rows[stage]["assignee_id"] is not None
        assert rows[stage]["placement_source"] == "manual"
        assert rows[stage]["overridden"] == []
        assert rows[stage]["placement_trace"][-1]["rule"] == "emptiest"
    assert rows["typing_qc"]["assignee_id"] != rows["typing"]["assignee_id"]
    events = http.get(f"{ORDERS}/{order['id']}").json()["events"]
    placed = [e["data"] for e in events if e["data"].get("source") == "assign_all"]
    assert [e["stage"] for e in placed] == ["search_qc", "typing_qc", "rts"]
    again = assign_all(http, done.json()["order"])
    assert (again.status_code, again.json()["picks"]) == (200, [])


async def test_department_and_self_review_hold_between_the_picks_of_one_plan(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    dual = await staffer(
        Hiring(company_engine, tenant, admin, day), "Dual", "typing", "typing_qc", target=50
    )
    for name in ("quin", "quill"):
        await off_roster(company_engine, tenant, admin, crew[name])
    http = acts(served, tenant)
    by_hand_only(http)
    cover(http, "Only Dual types", "typing", dual)
    order = create(http, seed(http))
    planned = preview(http, order).json()
    picks = {p["stage"]: p for p in planned["picks"]}
    left = {p["stage"]: p for p in planned["left"]}
    assert picks["typing"]["name"] == "Dual"
    assert set(left) == {"search_qc", "typing_qc"}
    assert left["typing_qc"]["cause"] == "self_review"
    assert left["search_qc"]["cause"] == "unavailable"
    assert "search" in picks
    assert "rts" in picks
    done = assign_all(http, order)
    assert done.status_code == 200, done.text
    assert {p["stage"] for p in done.json()["left"]} == {"search_qc", "typing_qc"}
    assert by_stage(done.json()["order"])["typing_qc"]["assignee_id"] is None


async def test_coverage_and_availability_still_filter(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    for name in ("tom", "rita"):
        await off_roster(company_engine, tenant, crew.admin, crew[name])
    http = acts(served, tenant)
    by_hand_only(http)
    ids = seed(http)
    level = http.post(
        "/api/assignment/levels/add",
        json={"name": "Georgia only", "states": ["GA"], "all_products": True},
    ).json()
    for name in ("sam", "sue"):
        http.post(
            "/api/assignment/levels/move",
            json={"staff_member_id": str(crew[name].member), "level_id": level["id"]},
        )
    order = create(http, ids, property_state="NY")
    planned = preview(http, order).json()
    causes = {p["stage"]: p["cause"] for p in planned["left"]}
    assert causes == {"search": "coverage", "rts": "unavailable"}


def test_going_past_a_target_needs_confirm_and_a_reason_and_stores_both(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    for name in ("tom", "rita"):
        target(served, tenant, crew[name], 1)
    http = acts(served, tenant)
    by_hand_only(http)
    ids = seed(http)
    put(http, create(http, ids), "rts", crew["tom"])
    put(http, create(http, ids), "rts", crew["rita"])
    order = create(http, ids)
    planned = preview(http, order).json()
    assert planned["over_target"] is True
    rts = next(p for p in planned["picks"] if p["stage"] == "rts")
    assert (rts["name"], rts["load"], rts["target"], rts["over_target"]) == ("Tom", 1, 1, True)
    assert [p["stage"] for p in planned["picks"] if p["over_target"]] == ["rts"]
    blocked = assign_all(http, order)
    assert (blocked.status_code, blocked.json()["code"]) == (409, "assignment.soft_block")
    assert blocked.json()["confirm"] == [OVER]
    assert "Tom is at 1 of a 1 target" in blocked.json()["detail"]
    bare = assign_all(http, order, confirm=[OVER])
    assert (bare.status_code, bare.json()["code"]) == (422, "assignment.reason_required")
    blank = assign_all(http, order, confirm=[OVER], override_reason="   ")
    assert blank.status_code == 422
    assert all(
        s["assignee_id"] is None for s in http.get(f"{ORDERS}/{order['id']}").json()["stages"]
    )
    done = assign_all(http, order, confirm=[OVER], override_reason="Closing the month")
    assert done.status_code == 200, done.text
    rows = by_stage(done.json()["order"])
    assert rows["rts"]["assignee_id"] == str(crew["tom"].account)
    assert (rows["rts"]["overridden"], rows["rts"]["override_reason"]) == (
        [OVER],
        "Closing the month",
    )
    for stage in ("search", "search_qc", "typing", "typing_qc"):
        assert (rows[stage]["overridden"], rows[stage]["override_reason"]) == ([], None)
    events = http.get(f"{ORDERS}/{order['id']}").json()["events"]
    placed = {e["data"]["stage"]: e for e in events if e["data"].get("source") == "assign_all"}
    assert placed["rts"]["reason"] == "Closing the month"
    assert placed["rts"]["data"]["overridden"] == [OVER]
    assert placed["search"]["reason"] is None


async def test_an_earlier_pick_of_the_same_plan_counts_against_the_target(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    duo = await staffer(
        Hiring(company_engine, tenant, admin, day), "Duo", "typing", "rts", target=1
    )
    http = acts(served, tenant)
    by_hand_only(http)
    cover(http, "Only Duo types", "typing", duo)
    cover(http, "Only Duo sends", "rts", duo)
    order = create(http, seed(http))
    picks = {p["stage"]: p for p in preview(http, order).json()["picks"]}
    assert (picks["typing"]["name"], picks["typing"]["load"]) == ("Duo", 0)
    assert picks["typing"]["over_target"] is False
    assert (picks["rts"]["name"], picks["rts"]["load"], picks["rts"]["over_target"]) == (
        "Duo",
        1,
        True,
    )


def test_the_preview_is_what_the_command_does(served: Served, tenant: UUID, crew: Crew) -> None:
    for name in ("tom", "rita"):
        target(served, tenant, crew[name], 0)
    http = acts(served, tenant)
    by_hand_only(http)
    ids = seed(http)
    create(http, ids)
    order = create(http, ids)
    put(http, order, "search", crew["sue"])
    planned = preview(http, order)
    assert planned.status_code == 200, planned.text
    done = assign_all(http, order, confirm=[OVER], override_reason="Short-staffed")
    assert done.status_code == 200, done.text
    shown = done.json()
    shown.pop("order")
    assert shown == planned.json()
    rows = by_stage(http.get(f"{ORDERS}/{order['id']}").json())
    for pick in shown["picks"]:
        assert rows[pick["stage"]]["assignee_id"] == pick["account_id"]
        assert rows[pick["stage"]]["planned_on"] == pick["day"]


def test_assign_all_needs_assign_manage_and_an_open_order(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    by_hand_only(http)
    order = create(http, seed(http))
    staff = acts(served, tenant, *crew["sam"].capabilities, who=crew["sam"].account)
    reader = acts(served, tenant, "orders.view", "orders.view.all", "assign.view")
    for who in (staff, reader):
        for answer in (preview(who, order), assign_all(who, order)):
            assert (answer.status_code, answer.json()["code"]) == (403, "permissions.missing")
    lead = acts(served, tenant, *LEAD)
    assert preview(lead, order).status_code == 200
    assert assign_all(lead, order).status_code == 200
    boss = acts(served, tenant)
    current = boss.get(f"{ORDERS}/{order['id']}").json()
    gone = boss.post(
        f"{ORDERS}/{order['id']}/cancel",
        json={
            "expected_status": current["status"],
            "lock_version": current["lock_version"],
            "reason": "Duplicate",
        },
    )
    assert gone.status_code == 200, gone.text
    for answer in (preview(boss, order), assign_all(boss, order)):
        assert (answer.status_code, answer.json()["code"]) == (409, "orders.locked")


def test_another_company_cannot_plan_or_place_an_order(
    served: Served, tenant: UUID, crew: Crew, other_tenant: UUID
) -> None:
    http = acts(served, tenant)
    by_hand_only(http)
    order = create(http, seed(http))
    stranger = acts(served, other_tenant)
    for answer in (preview(stranger, order), assign_all(stranger, order)):
        assert answer.status_code == 404
    mine = acts(served, tenant)
    assert all(
        s["assignee_id"] is None for s in mine.get(f"{ORDERS}/{order['id']}").json()["stages"]
    )


@pytest.mark.concurrency
async def test_assign_all_and_a_new_order_at_once_never_both_take_the_last_place(
    served: Served, tenant: UUID, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    hiring = Hiring(company_engine, tenant, admin, day)
    for stage in ("search", "search_qc", "typing", "typing_qc", "rts"):
        await staffer(hiring, stage.title(), stage, target=1)
    http = acts(served, tenant)
    ids = seed(http)
    by_hand_only(http)
    waiting = create(http, ids)
    assert (
        http.post("/api/assignment/settings/change", json={"auto_place": True}).status_code == 200
    )

    def plan() -> Any:
        return http.post(COMMAND.format(id=waiting["id"]), json={})

    def arrive() -> Any:
        return http.post(f"{ORDERS}/add", json={**ids, **ADDRESS})

    planned, arrived = await asyncio.gather(asyncio.to_thread(plan), asyncio.to_thread(arrive))
    assert arrived.status_code == 201, arrived.text
    people = http.get("/api/assignment/capacity").json()["people"]
    assert all(p["load"] <= p["target"] for p in people), people
    assert sum(p["load"] for p in people) == 5
    if planned.status_code == 200:
        assert len(planned.json()["picks"]) == 5
        assert all(s["assignee_id"] is None for s in arrived.json()["stages"])
    else:
        assert (planned.status_code, planned.json()["code"]) == (409, "assignment.soft_block")
        assert all(s["assignee_id"] is not None for s in arrived.json()["stages"])
