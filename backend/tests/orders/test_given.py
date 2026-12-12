from datetime import timedelta
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import (
    Crew,
    acts,
    base,
    by_stage,
    crew,
    seed,
    served,
    transfer,
)
from tests.assignment.test_give_out import GIVE, waiting
from tests.assignment.test_placement import planned_back, staff_today
from tests.orders.test_orders import ORDERS, create, move

__all__ = ["base", "crew", "served"]

Served = tuple[FastAPI, TestClient]
GIVEN = "/api/assignment/given"
LEVELS = "/api/assignment/levels"


def given(http: TestClient, **params: str) -> dict[str, Any]:
    found = http.get(GIVEN, params=params)
    assert found.status_code == 200, found.text
    return found.json()


def numbers(listed: dict[str, Any]) -> set[str]:
    return {r["number"] for r in listed["rows"]}


def test_a_day_lists_every_open_placed_stage_with_its_department_and_person(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = [create(http, ids) for _ in range(2)]
    listed = given(http)
    assert listed["day"] == staff_today().isoformat()
    assert len(listed["rows"]) == 10
    assert numbers(listed) == {m["number"] for m in made}
    first = listed["rows"][0]
    assert (first["stage"], first["department_name"], first["source"]) == (
        "search",
        "Search",
        "auto",
    )
    orders = [r["department_order"] for r in listed["rows"]]
    assert orders == sorted(orders)
    people = {p["person_name"]: p for p in listed["people"]}
    assert (people["Sam"]["count"], people["Sam"]["load"], people["Sam"]["target"]) == (1, 1, 10)
    assert people["Sam"]["staff_member_id"] == str(crew["sam"].member)
    assert sum(p["count"] for p in listed["people"]) == 10
    sam = given(http, person=str(crew["sam"].account))
    assert {r["person_name"] for r in sam["rows"]} == {"Sam"}
    assert [p["person_name"] for p in sam["people"]] == ["Sam"]


async def test_carried_work_moves_to_the_day_it_is_planned_on(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    yesterday = staff_today() - timedelta(days=1)
    await planned_back(company_engine, tenant, made, yesterday)
    assert numbers(given(http)) == set()
    assert numbers(given(http, day=yesterday.isoformat())) == {made["number"]}
    assert http.post("/api/assignment/replace").status_code == 200
    assert numbers(given(http)) == {made["number"]}
    assert numbers(given(http, day=yesterday.isoformat())) == set()


def test_a_cancelled_order_drops_out_and_a_held_one_stays(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    gone, held = create(http, ids), create(http, ids)
    cancelled = http.post(
        f"{ORDERS}/{gone['id']}/cancel",
        json={
            "expected_status": gone["status"],
            "lock_version": gone["lock_version"],
            "reason": "x",
        },
    )
    assert cancelled.status_code == 200, cancelled.text
    assert move(http, held, "hold", "Waiting on client").status_code == 200
    assert numbers(given(http)) == {held["number"]}


def test_a_level_name_is_shown_on_the_row_and_the_person(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    level = http.post(f"{LEVELS}/add", json={"name": "Seniors", "all_products": True}).json()
    moved = http.post(
        f"{LEVELS}/move",
        json={"staff_member_id": str(crew["sam"].member), "level_id": level["id"]},
    )
    assert moved.status_code == 200, moved.text
    create(http, seed(http))
    listed = given(http)
    rows = {r["person_name"]: r for r in listed["rows"]}
    assert (rows["Sam"]["level_name"], rows["Quin"]["level_name"]) == ("Seniors", None)
    people = {p["person_name"]: p for p in listed["people"]}
    assert people["Sam"]["level_name"] == "Seniors"


async def test_someone_moved_between_departments_shows_under_each_with_one_count(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    sam = crew["sam"]
    assert by_stage(made)["search"]["assignee_id"] == str(sam.account)
    await transfer(served, company_engine, tenant, sam, "typing")
    http = acts(served, tenant)
    put = http.post(
        f"{ORDERS}/{made['id']}/stages/typing/reassign",
        json={"staff_member_id": str(sam.member)},
    )
    assert put.status_code == 200, put.text
    listed = given(http, person=str(sam.account))
    assert {(r["stage"], r["department_name"]) for r in listed["rows"]} == {
        ("search", "Search"),
        ("typing", "Typing"),
    }
    [person] = listed["people"]
    assert (person["count"], person["load"]) == (2, 2)


async def test_a_giver_without_a_staff_record_is_named_by_their_account(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    done = http.post(GIVE, json={"order_ids": [made["id"]]})
    assert done.status_code == 200, done.text
    rows = given(http)["rows"]
    assert {(r["source"], r["placed_by_name"]) for r in rows} == {("given_out", "Asha Rao")}
    stages = http.get(f"{ORDERS}/{made['id']}").json()["stages"]
    assert {s["placed_by_name"] for s in stages} == {"Asha Rao"}


def test_finished_work_stays_on_its_day_with_the_steps_that_placed_it(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    for to in ("wip", "search_qc"):
        made = {**made, **move(http, made, to).json()}
    assert by_stage(made)["search"]["status"] == "finished"
    rows = {r["stage"]: r for r in given(http)["rows"]}
    assert len(rows) == 5
    steps = [s["rule"] for s in rows["search"]["trace"]]
    assert (steps[0], steps[-1]) == ("department", "emptiest")
    assert all(isinstance(s["left"], int) and s["note"] for s in rows["search"]["trace"])
