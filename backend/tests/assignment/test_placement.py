from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import (
    BOSS,
    LEAD,
    STAGES,
    Crew,
    Hiring,
    acts,
    by_stage,
    seed,
    staffer,
)
from tests.attendance.conftest import holiday
from tests.orders.test_orders import ORDERS, create
from titlecrm.modules.assignment.rules import Cause

ASSIGN = "/api/orders/{id}/stages/{stage}/assign"
REASSIGN = "/api/orders/{id}/stages/{stage}/reassign"
Served = tuple[FastAPI, TestClient]


def account(crew: Crew, name: str) -> str:
    return str(crew[name].account)


def put(http: TestClient, order: dict[str, Any], stage: str, who: Any, **extra: Any) -> Any:
    return http.post(
        ASSIGN.format(id=order["id"], stage=stage),
        json={"staff_member_id": str(who.member), **extra},
    )


def test_creating_an_order_places_every_stage_with_a_trace(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = create(http, ids, property_state="NY")
    held = by_stage(made)
    assert set(held) == set(STAGES)
    for stage in STAGES:
        row = held[stage]
        assert row["assignee_id"] is not None
        assert row["placement_source"] == "auto"
        assert row["status"] == "assigned"
        assert row["planned_on"] is not None
        steps = [step["rule"] for step in row["placement_trace"]]
        assert steps[0] == "department"
        assert steps[-1] == "emptiest"
    assert held["search"]["assignee_id"] != held["search_qc"]["assignee_id"]
    assert held["typing"]["assignee_id"] != held["typing_qc"]["assignee_id"]
    searchers = {account(crew, "sam"), account(crew, "sue")}
    assert held["search"]["assignee_id"] in searchers
    assert held["rts"]["assignee_id"] in {account(crew, "tom"), account(crew, "rita")}


def test_load_is_one_number_per_person_per_day_across_every_stage(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    for _ in range(4):
        create(http, ids)
    rows = {r["name"]: r for r in http.get("/api/assignment/capacity").json()["people"]}
    assert sum(r["load"] for r in rows.values()) == 20
    searchers = [rows[n]["load"] for n in ("Sam", "Sue", "Tom")]
    assert max(searchers) - min(searchers) <= 1
    assert all(r["room"] == r["target"] - r["load"] for r in rows.values())


def test_a_tie_goes_to_the_earlier_person_on_the_roster(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    first = by_stage(create(http, seed(http)))
    assert first["search"]["assignee_id"] == account(crew, "sam")
    assert first["search_qc"]["assignee_id"] == account(crew, "quin")


def test_no_stage_is_ever_checked_by_the_person_who_worked_it(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    for _ in range(6):
        held = by_stage(create(http, ids))
        assert held["search"]["assignee_id"] != held["search_qc"]["assignee_id"]
        assert held["typing"]["assignee_id"] != held["typing_qc"]["assignee_id"]


def test_a_stage_with_nobody_eligible_stays_unplaced_and_is_listed_by_cause(
    served: Served, tenant: UUID, base: Any, company_engine: Any
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = create(http, ids)
    assert {s["status"] for s in made["stages"]} == {"unplaced"}
    listing = http.get("/api/assignment/exceptions").json()
    assert listing["total"] == 5
    assert [g["cause"] for g in listing["groups"]] == [Cause.NO_CANDIDATE.value]
    assert listing["groups"][0]["count"] == 5
    assert listing["groups"][0]["stages"][0]["number"] == made["number"]


def test_a_hand_placement_in_the_department_with_room_just_works(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    answer = put(http, made, "search", crew["sue"])
    assert answer.status_code == 200, answer.text
    row = by_stage(answer.json())["search"]
    assert row["assignee_id"] == account(crew, "sue")
    assert row["placement_source"] == "manual"
    assert row["override_reason"] is None
    assert row["overridden"] == []
    kinds = [e["kind"] for e in http.get(f"{ORDERS}/{made['id']}").json()["events"]]
    assert kinds[-1] == "placed"


def test_a_person_outside_the_department_is_refused_with_no_way_round(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    first = put(http, made, "search", crew["rita"])
    assert (first.status_code, first.json()["code"]) == (403, "permissions.hard_block")
    again = put(
        http,
        made,
        "search",
        crew["rita"],
        confirm=["assignment.over_target"],
        override_reason="please",
    )
    assert (again.status_code, again.json()["code"]) == (403, "permissions.hard_block")


async def test_self_review_is_refused_in_both_directions_even_with_a_reason(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    dual = await staffer(
        Hiring(company_engine, tenant, admin, day), "Dual", "search", "search_qc", target=50
    )
    http = acts(served, tenant)
    made = create(http, seed(http))
    done = put(http, made, "search", dual)
    assert done.status_code == 200, done.text
    forward = put(http, made, "search_qc", dual)
    assert (forward.status_code, forward.json()["code"]) == (403, "permissions.hard_block")
    assert "Self-review" in forward.json()["detail"]
    held = by_stage(http.get(f"{ORDERS}/{made['id']}").json())
    assert held["search_qc"]["assignee_id"] != str(dual.account)
    other = next(
        p
        for p in (crew["quin"], crew["quill"])
        if str(p.account) != held["search_qc"]["assignee_id"]
    )
    assert put(http, made, "search_qc", other).status_code == 200
    swapped = put(http, made, "search_qc", dual)
    assert swapped.status_code == 403
    reverse = put(http, made, "search", other)
    assert reverse.status_code == 403
    assert reverse.json()["code"] == "permissions.hard_block"
    with_reason = put(
        http, made, "search_qc", dual, confirm=["assignment.over_target"], override_reason="x"
    )
    assert with_reason.status_code == 403


def set_target(http: TestClient, served: Served, tenant: UUID, who: Any, target: int) -> None:
    editor = acts(served, tenant, *BOSS, "people.manage", "people.view")
    done = editor.post(f"/api/staff/{who.member}/change", json={"daily_target_count": target})
    assert done.status_code == 200, done.text
    acts(served, tenant)


def test_going_past_a_daily_target_is_a_soft_block_a_lead_confirms_with_a_reason(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    set_target(http, served, tenant, crew["rita"], 1)
    set_target(http, served, tenant, crew["tom"], 1)
    first = create(http, ids)
    second = create(http, ids)
    third = create(http, ids)
    assert by_stage(third)["rts"]["assignee_id"] is None
    blocked = put(http, third, "rts", crew["rita"])
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "assignment.soft_block"
    assert blocked.json()["confirm"] == ["assignment.over_target"]
    bare = put(http, third, "rts", crew["rita"], confirm=["assignment.over_target"])
    assert bare.status_code == 422
    assert bare.json()["code"] == "assignment.reason_required"
    forced = put(
        http,
        third,
        "rts",
        crew["rita"],
        confirm=["assignment.over_target"],
        override_reason="Rush for the key client",
    )
    assert forced.status_code == 200, forced.text
    row = by_stage(forced.json())["rts"]
    assert row["assignee_id"] == account(crew, "rita")
    assert row["overridden"] == ["assignment.over_target"]
    assert row["override_reason"] == "Rush for the key client"
    assert row["placement_source"] == "manual"
    assert first["id"] != second["id"]


async def test_a_person_not_at_work_that_day_is_a_soft_block_not_a_hard_one(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    off = datetime.now(UTC).date() + timedelta(days=3)
    await holiday(company_engine, tenant, off)
    body = {"staff_member_id": str(crew["sam"].member), "planned_on": off.isoformat()}
    path = ASSIGN.format(id=made["id"], stage="search")
    blocked = http.post(path, json=body)
    assert blocked.status_code == 409
    assert blocked.json()["confirm"] == ["assignment.unavailable"]
    done = http.post(
        path,
        json={**body, "confirm": ["assignment.unavailable"], "override_reason": "Covering a gap"},
    )
    assert done.status_code == 200, done.text
    row = by_stage(done.json())["search"]
    assert row["planned_on"] == off.isoformat()
    assert row["overridden"] == ["assignment.unavailable"]


def test_placing_needs_assign_manage_and_reading_needs_assign_view(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    reader = acts(served, tenant, "orders.view", "orders.view.all", "assign.view")
    denied = put(reader, made, "search", crew["sue"])
    assert (denied.status_code, denied.json()["code"]) == (403, "permissions.missing")
    nothing = acts(served, tenant, "orders.view")
    for path in ("/api/assignment/exceptions", "/api/assignment/capacity", "/api/assignment/rules"):
        assert nothing.get(path).status_code == 403, path
    assert nothing.post("/api/assignment/replace").status_code == 403
    lead = acts(served, tenant, *LEAD)
    assert (
        lead.post(
            "/api/assignment/rules/add",
            json={"name": "x", "kind": "block", "state": "NY"},
        ).status_code
        == 403
    )


def test_a_lead_can_reassign_an_open_stage_and_unassign_it(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant, *LEAD)
    made = create(http, seed(http))
    held = by_stage(made)["rts"]["assignee_id"]
    other = crew["rita"] if held == account(crew, "tom") else crew["tom"]
    moved = http.post(
        REASSIGN.format(id=made["id"], stage="rts"), json={"staff_member_id": str(other.member)}
    )
    assert moved.status_code == 200, moved.text
    assert by_stage(moved.json())["rts"]["assignee_id"] == str(other.account)
    cleared = http.post(f"{ORDERS}/{made['id']}/stages/rts/unassign")
    assert cleared.status_code == 200
    row = by_stage(cleared.json())["rts"]
    assert (row["assignee_id"], row["status"], row["planned_on"]) == (None, "unplaced", None)
    again = http.post(
        REASSIGN.format(id=made["id"], stage="rts"), json={"staff_member_id": str(other.member)}
    )
    assert again.status_code == 409
    assert again.json()["code"] == "assignment.not_placed"


def test_a_finished_stage_cannot_be_placed(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    http.post("/api/quality/settings/change", json={"rating_required": False})
    made = create(http, ids)
    state = made
    for to in ("wip", "search_qc"):
        step = http.post(
            f"{ORDERS}/{made['id']}/move",
            json={
                "to": to,
                "expected_status": state["status"],
                "lock_version": state["lock_version"],
            },
        )
        assert step.status_code == 200, step.text
        state = step.json()
    answer = put(http, made, "search", crew["sue"])
    assert answer.status_code == 409
    assert answer.json()["code"] == "orders.stage_finished"


def test_my_work_lists_only_my_open_placed_stages_for_the_day(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    for _ in range(3):
        create(http, ids)
    mine = acts(served, tenant, "assign.own", who=crew["sam"].account)
    work = mine.get("/api/assignment/my-work").json()
    assert work["staff_member_id"] == str(crew["sam"].member)
    assert work["target"] == 10
    assert work["load"] == len(work["items"]) > 0
    assert {i["stage"] for i in work["items"]} <= {"search", "typing"}
    other = mine.get("/api/assignment/my-work", params={"staff_member_id": str(crew["sue"].member)})
    assert other.status_code == 403
    boss = acts(served, tenant)
    theirs = boss.get(
        "/api/assignment/my-work", params={"staff_member_id": str(crew["sue"].member)}
    )
    assert theirs.status_code == 200
    assert theirs.json()["staff_member_id"] == str(crew["sue"].member)


def test_staff_without_view_all_see_only_the_orders_they_hold(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = [create(http, ids) for _ in range(2)]
    sam_stages = {
        m["id"] for m in made if account(crew, "rita") in {s["assignee_id"] for s in m["stages"]}
    }
    mine = acts(served, tenant, "orders.view", who=crew["rita"].account)
    shown = {o["id"] for o in mine.get(ORDERS).json()}
    assert shown == sam_stages
    assert shown != {m["id"] for m in made}
    for m in made:
        wanted = mine.get(f"{ORDERS}/{m['id']}").status_code
        assert wanted == (200 if m["id"] in sam_stages else 404)
    everything = acts(served, tenant, "orders.view", "orders.view.all", who=crew["rita"].account)
    assert {o["id"] for o in everything.get(ORDERS).json()} == {m["id"] for m in made}


def test_another_company_sees_none_of_it(
    served: Served, tenant: UUID, crew: Crew, other_tenant: UUID
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    stranger = acts(served, other_tenant)
    assert stranger.get(f"{ORDERS}/{made['id']}").status_code == 404
    answer = stranger.get("/api/assignment/capacity")
    assert answer.status_code == 200, answer.text
    assert answer.json()["people"] == []
    assert stranger.get("/api/assignment/exceptions").json()["total"] == 0
    wrong = stranger.post(
        ASSIGN.format(id=made["id"], stage="search"),
        json={"staff_member_id": str(crew["sue"].member)},
    )
    assert wrong.status_code == 404
