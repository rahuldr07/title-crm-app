import asyncio
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import (
    BOSS,
    NIGHTLY,
    Crew,
    Hiring,
    acts,
    by_stage,
    codes,
    seed,
    staffer,
)
from tests.assignment.test_placement import mine, staff_today
from tests.attendance.conftest import holiday
from tests.conftest import run_jobs
from tests.orders.test_orders import ORDERS, create
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.core.models import Schedule
from titlecrm.core.schedules import dispatch_due

Served = tuple[FastAPI, TestClient]
ASSIGN = "/api/orders/{id}/stages/{stage}/assign"
REASSIGN = "/api/orders/{id}/stages/{stage}/reassign"
PEOPLE_RIGHTS = (*BOSS, "people.manage", "people.view")


def holder(http: TestClient, order: dict[str, Any], stage: str) -> str | None:
    found = by_stage(http.get(f"{ORDERS}/{order['id']}").json())[stage]["assignee_id"]
    return None if found is None else str(found)


def pending(owner: Engine, tenant: UUID) -> int:
    with owner.connect() as db:
        return db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = :job AND args ->> 'tenant_id' = :t AND status = 'todo'"
            ),
            {"job": NIGHTLY, "t": str(tenant)},
        ).scalar_one()


async def test_a_person_who_leaves_has_their_open_stages_re_placed_by_the_job(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, jobs: None
) -> None:
    http = acts(served, tenant, *PEOPLE_RIGHTS)
    ids = seed(http)
    made = [create(http, ids) for _ in range(4)]
    leaver = crew["sam"]
    held = [o for o in made if holder(http, o, "search") == str(leaver.account)]
    assert held
    gone = http.post(
        f"/api/staff/{leaver.member}/leave",
        json={"left_on": datetime.now(UTC).date().isoformat(), "reason": "Resigned"},
    )
    assert gone.status_code == 200, gone.text
    await run_jobs(company_engine)
    for order in made:
        for stage in ("search", "typing"):
            assert holder(http, order, stage) != str(leaver.account)
            assert holder(http, order, stage) is not None
    for order in held:
        events = http.get(f"{ORDERS}/{order['id']}").json()["events"]
        placed = [e for e in events if e["kind"] == "placed"]
        assert placed[-1]["data"]["source"] == "replaced"
        assert placed[-1]["data"]["from"] == str(leaver.account)


async def test_the_job_is_safe_to_run_twice(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, jobs: None
) -> None:
    http = acts(served, tenant, *PEOPLE_RIGHTS)
    ids = seed(http)
    made = [create(http, ids) for _ in range(3)]
    http.post(
        f"/api/staff/{crew['sam'].member}/leave",
        json={"left_on": datetime.now(UTC).date().isoformat(), "reason": "Resigned"},
    )
    await run_jobs(company_engine)
    before = {o["id"]: by_stage(http.get(f"{ORDERS}/{o['id']}").json()) for o in made}
    done = http.post("/api/assignment/replace")
    assert done.status_code == 200
    assert done.json()["replaced"] == 0
    assert done.json()["cleared"] == 0
    after = {o["id"]: by_stage(http.get(f"{ORDERS}/{o['id']}").json()) for o in made}
    assert {k: {s: r["assignee_id"] for s, r in v.items()} for k, v in before.items()} == {
        k: {s: r["assignee_id"] for s, r in v.items()} for k, v in after.items()
    }


def test_a_stage_with_nobody_left_to_take_it_is_cleared_and_listed(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant, *PEOPLE_RIGHTS)
    made = create(http, seed(http))
    rita = holder(http, made, "rts")
    keep = "tom" if rita == str(crew["rita"].account) else "rita"
    http.post(
        f"/api/staff/{crew[keep].member}/leave",
        json={"left_on": datetime.now(UTC).date().isoformat(), "reason": "Resigned"},
    )
    http.post("/api/assignment/replace")
    assert holder(http, made, "rts") == rita
    for name in ("tom", "rita"):
        if str(crew[name].account) == rita:
            http.post(
                f"/api/staff/{crew[name].member}/leave",
                json={"left_on": datetime.now(UTC).date().isoformat(), "reason": "Resigned"},
            )
    done = http.post("/api/assignment/replace")
    assert done.json()["cleared"] >= 1
    assert holder(http, made, "rts") is None
    listing = http.get("/api/assignment/exceptions").json()
    causes = {g["cause"]: g for g in listing["groups"]}
    assert "no_candidate" in causes
    assert any(s["stage"] == "rts" for s in causes["no_candidate"]["stages"])


async def test_a_staff_holiday_on_the_planned_day_moves_the_stage_to_someone_available(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    stage = by_stage(made)["search"]
    assert stage["assignee_id"] is not None
    planned = date.fromisoformat(stage["planned_on"])
    await holiday(company_engine, tenant, planned)
    done = http.post("/api/assignment/replace")
    assert done.status_code == 200
    row = by_stage(http.get(f"{ORDERS}/{made['id']}").json())["search"]
    assert row["planned_on"] != stage["planned_on"] or row["assignee_id"] is None


async def test_a_hand_override_survives_the_job_until_the_override_stops_holding(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    http = acts(served, tenant, *PEOPLE_RIGHTS)
    ids = seed(http)
    small = await staffer(Hiring(company_engine, tenant, admin, day), "Small", "rts", target=1)
    first = create(http, ids)
    second = create(http, ids)
    third = create(http, ids)
    target = next(o for o in (first, second, third) if holder(http, o, "rts") != str(small.account))
    forced = http.post(
        REASSIGN.format(id=target["id"], stage="rts"),
        json={
            "staff_member_id": str(small.member),
            "confirm": ["assignment.over_target"],
            "override_reason": "Client asked",
        },
    )
    if forced.status_code == 409:
        assert forced.json()["confirm"] == ["assignment.over_target"]
        forced = http.post(
            REASSIGN.format(id=target["id"], stage="rts"),
            json={
                "staff_member_id": str(small.member),
                "confirm": ["assignment.over_target"],
                "override_reason": "Client asked",
            },
        )
    assert forced.status_code == 200, forced.text
    http.post("/api/assignment/replace")
    assert holder(http, target, "rts") == str(small.account)


def test_an_override_of_one_custom_rule_does_not_cover_a_later_one(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    sam = crew["sam"]
    rule = {"kind": "block", "stage": "search", "person_ids": [str(sam.member)]}
    http.post("/api/assignment/rules/add", json={"name": "No NY for Sam", "state": "NY", **rule})
    made = create(http, ids)
    forced = http.post(
        f"{ORDERS}/{made['id']}/stages/search/reassign",
        json={
            "staff_member_id": str(sam.member),
            "confirm": ["assignment.rule_blocked"],
            "override_reason": "Client asked",
        },
    )
    assert forced.status_code == 200, forced.text
    http.post("/api/assignment/settings/change", json={"on_change": "rerun"})
    later = {"name": "Sam off this client", "client_id": ids["client_id"], **rule}
    assert http.post("/api/assignment/rules/add", json=later).status_code == 201
    http.post("/api/assignment/replace")
    assert holder(http, made, "search") == str(crew["sue"].account)


async def test_the_nightly_schedule_exists_per_company_and_queues_one_job_each(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acts(served, tenant)
    create(http, seed(http))
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        rows = (await ctx.db.scalars(select(Schedule).where(Schedule.job == NIGHTLY))).all()
    assert [(r.time_zone, r.local_time.hour, r.local_time.minute) for r in rows] == [
        ("Asia/Kolkata", 0, 30)
    ]
    soon = datetime.now(UTC) + timedelta(days=1)
    await dispatch_due(company_engine, soon)
    await dispatch_due(company_engine, soon)
    assert pending(owner, tenant) == 1


@pytest.mark.concurrency
async def test_two_placements_at_once_cannot_both_take_the_last_place(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    http = acts(served, tenant)
    ids = seed(http)
    solo = await staffer(Hiring(company_engine, tenant, admin, day), "Solo", "rts", target=1)
    assert (
        http.post("/api/assignment/settings/change", json={"auto_place": False}).status_code == 200
    )
    orders = [create(http, ids) for _ in range(2)]
    assert all(by_stage(o)["rts"]["assignee_id"] is None for o in orders)

    def place(order: dict[str, Any]) -> Any:
        return http.post(
            ASSIGN.format(id=order["id"], stage="rts"),
            json={"staff_member_id": str(solo.member)},
        )

    results = await asyncio.gather(*(asyncio.to_thread(place, o) for o in orders))
    assert sorted(r.status_code for r in results) == [200, 409]
    refused = next(r for r in results if r.status_code == 409)
    assert refused.json()["confirm"] == ["assignment.over_target"]
    row = next(
        p for p in http.get("/api/assignment/capacity").json()["people"] if p["name"] == "Solo"
    )
    assert (row["load"], row["target"]) == (1, 1)


@pytest.mark.concurrency
async def test_concurrent_creates_never_push_anyone_past_their_target(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    editor = acts(served, tenant, *PEOPLE_RIGHTS)
    for name in crew.people:
        done = editor.post(f"/api/staff/{crew[name].member}/change", json={"daily_target_count": 2})
        assert done.status_code == 200
    acts(served, tenant)
    results = await asyncio.gather(
        *(asyncio.to_thread(http.post, f"{ORDERS}/add", json=body(ids)) for _ in range(6))
    )
    assert all(r.status_code == 201 for r in results), [r.text for r in results]
    people = http.get("/api/assignment/capacity").json()["people"]
    assert all(p["load"] <= p["target"] for p in people), people
    assert sum(p["load"] for p in people if p["name"] in {"Rita", "Tom"}) == 4


def body(ids: dict[str, str]) -> dict[str, Any]:
    return {
        **ids,
        "property_street": "12 Elm St",
        "property_city": "Albany",
        "property_state": "NY",
    }


async def test_approved_leave_for_today_hands_the_persons_queue_to_others(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, jobs: None
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = [create(http, ids) for _ in range(3)]
    sam = crew["sam"]
    assert mine(served, tenant, sam)
    boss = acts(served, tenant, *crew.admin.capabilities, who=crew.admin.account)
    kinds = boss.post("/api/leave/types/install-defaults")
    assert kinds.status_code == 201, kinds.text
    paid = next(t["id"] for t in kinds.json() if t["code"] == "paid")
    today = staff_today().isoformat()
    asking = acts(served, tenant, *sam.capabilities, who=sam.account)
    asked = asking.post(
        "/api/leave/requests/add",
        json={"leave_type_id": paid, "starts_on": today, "ends_on": today, "reason": "Wedding"},
    )
    assert asked.status_code == 201, asked.text
    boss = acts(served, tenant, *crew.admin.capabilities, who=crew.admin.account)
    decided = boss.post(
        f"/api/leave/requests/{asked.json()['id']}/decide", json={"decision": "approved"}
    )
    assert decided.status_code == 204, decided.text
    await run_jobs(company_engine)
    assert mine(served, tenant, sam) == []
    http = acts(served, tenant)
    for order in made:
        for stage in ("search", "typing"):
            assert holder(http, order, stage) not in (None, str(sam.account))
    rows = {r["name"]: r for r in http.get("/api/assignment/capacity").json()["people"]}
    assert (rows["Sam"]["available"], rows["Sam"]["away"], rows["Sam"]["load"]) == (
        False,
        "leave",
        0,
    )


@pytest.mark.usefixtures("jobs")
async def test_a_person_moved_out_of_a_department_hands_its_stages_on_through_the_job(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acts(served, tenant, *PEOPLE_RIGHTS)
    ids = seed(http)
    made = [create(http, ids) for _ in range(4)]
    mover = crew["sam"]
    searched = [o for o in made if holder(http, o, "search") == str(mover.account)]
    typed = [o["id"] for o in made if holder(http, o, "typing") == str(mover.account)]
    assert searched
    typing = (await codes(company_engine, tenant))["typing"]
    kept = http.post(f"/api/staff/{mover.member}/change", json={"full_name": "Sam R"})
    assert kept.status_code == 200, kept.text
    assert pending(owner, tenant) == 0
    moved = http.post(f"/api/staff/{mover.member}/change", json={"department_ids": [str(typing)]})
    assert moved.status_code == 200, moved.text
    assert pending(owner, tenant) == 1
    await run_jobs(company_engine)
    for order in searched:
        assert holder(http, order, "search") not in (None, str(mover.account))
        placed = [
            e for e in http.get(f"{ORDERS}/{order['id']}").json()["events"] if e["kind"] == "placed"
        ]
        assert (placed[-1]["data"]["source"], placed[-1]["data"]["from"]) == (
            "replaced",
            str(mover.account),
        )
    assert [o["id"] for o in made if holder(http, o, "typing") == str(mover.account)] == typed
