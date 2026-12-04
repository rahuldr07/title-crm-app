from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import BOSS, Crew, acts, base, by_stage, crew, seed, served
from tests.assignment.test_give_out import GIVE, PREVIEW, WAITING, waiting
from tests.assignment.test_placement import off_roster, planned_back, staff_today
from tests.attendance.conftest import hire
from tests.conftest import run_jobs
from tests.orders.test_orders import ORDERS, create, move
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.modules.notifications.models import Notification
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["base", "crew", "served"]

Served = tuple[FastAPI, TestClient]


def order(http: TestClient, made: dict[str, Any]) -> dict[str, Any]:
    found = http.get(f"{ORDERS}/{made['id']}")
    assert found.status_code == 200, found.text
    return found.json()


def give(http: TestClient, *orders: dict[str, Any]) -> dict[str, Any]:
    done = http.post(GIVE, json={"order_ids": [o["id"] for o in orders]})
    assert done.status_code == 200, done.text
    return done.json()


def holders(found: dict[str, Any]) -> set[str | None]:
    return {s["assignee_id"] for s in found["stages"]}


async def notices(engine: AsyncEngine, tenant: UUID) -> list[Notification]:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("tests.read"), tenant_id=tenant)
    async with transaction(engine, ctx, read_only=True) as read:
        return list(await read.db.scalars(select(Notification).order_by(Notification.created_at)))


async def test_a_mail_order_waits_with_no_holders_and_shows_only_under_to_give_out(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    found = order(http, made)
    assert found["give_out_pending"] is True
    assert holders(found) == {None}
    assert {s["status"] for s in found["stages"]} == {"unplaced"}
    listed = http.get(WAITING).json()
    assert (listed["total"], [o["order_id"] for o in listed["orders"]]) == (1, [made["id"]])
    assert http.get("/api/assignment/exceptions").json()["total"] == 0
    nobody = http.get(f"{ORDERS}/list", params={"view": "nobody"}).json()["rows"]
    assert made["id"] not in [r["id"] for r in nobody]


def test_a_typed_order_is_placed_as_before(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    assert made["give_out_pending"] is False
    assert None not in holders(made)
    assert {s["placement_source"] for s in made["stages"]} == {"auto"}
    assert http.get(WAITING).json()["total"] == 0


async def test_the_nightly_pass_carries_a_hand_placed_stage_and_places_nothing_else(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    put = http.post(
        f"{ORDERS}/{made['id']}/stages/search/assign",
        json={"staff_member_id": str(crew["sue"].member)},
    )
    assert put.status_code == 200, put.text
    await planned_back(company_engine, tenant, made, staff_today() - timedelta(days=1))
    done = http.post("/api/assignment/replace")
    assert done.status_code == 200, done.text
    found = by_stage(order(http, made))
    assert found["search"]["assignee_id"] == str(crew["sue"].account)
    assert found["search"]["planned_on"] == staff_today().isoformat()
    assert {found[s]["assignee_id"] for s in ("search_qc", "typing", "typing_qc", "rts")} == {None}
    assert order(http, made)["give_out_pending"] is True


async def test_a_move_leaves_a_waiting_order_unplaced(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    moved = move(http, made, "wip")
    assert moved.status_code == 200, moved.text
    assert holders(moved.json()) == {None}
    assert moved.json()["give_out_pending"] is True


async def test_the_preview_writes_nothing_and_the_commit_places_once(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    before = order(http, made)
    shown = http.post(PREVIEW, json={"order_ids": [made["id"]]})
    assert shown.status_code == 200, shown.text
    assert len(shown.json()["orders"][0]["stages"]) == 5
    assert order(http, made) == before
    done = give(http, made)
    assert done["skipped"] == []
    found = order(http, made)
    assert found["give_out_pending"] is False
    assert None not in holders(found)
    assert {s["placement_source"] for s in found["stages"]} == {"given_out"}
    placed = [e["data"] for e in found["events"] if e["kind"] == "placed"]
    assert sorted(e["stage"] for e in placed) == sorted(
        ["search", "search_qc", "typing", "typing_qc", "rts"]
    )
    assert {(e["source"], e["from"]) for e in placed} == {("given_out", None)}
    assert http.get(WAITING).json()["total"] == 0
    again = give(http, made)
    assert (again["orders"], again["skipped"]) == ([], [made["number"]])
    assert order(http, made)["stages"] == found["stages"]


async def test_a_stage_no_one_can_take_goes_to_the_exceptions_and_the_flag_clears(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    for name in ("sam", "sue"):
        await off_roster(company_engine, tenant, crew.admin, crew[name])
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    done = give(http, made)
    left = by_stage(done["orders"][0])["search"]
    assert (left["person_id"], left["cause"]) == (None, "unavailable")
    found = order(http, made)
    assert found["give_out_pending"] is False
    assert by_stage(found)["search"]["assignee_id"] is None
    listing = http.get("/api/assignment/exceptions").json()
    assert listing["total"] == 1
    assert listing["groups"][0]["stages"][0]["number"] == made["number"]
    nobody = http.get(f"{ORDERS}/list", params={"view": "nobody"}).json()["rows"]
    assert [r["id"] for r in nobody] == [made["id"]]


async def test_give_out_needs_assign_manage_and_the_given_list_assign_view(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    body = {"order_ids": [made["id"]]}
    processor = acts(served, tenant, "orders.view", "assign.own", who=crew["sam"].account)
    assert processor.get(WAITING).status_code == 403
    assert processor.post(PREVIEW, json=body).status_code == 403
    assert processor.post(GIVE, json=body).status_code == 403
    assert processor.get("/api/assignment/given").status_code == 403
    viewer = acts(served, tenant, "orders.view", "assign.view")
    assert viewer.get("/api/assignment/given").status_code == 200
    assert viewer.post(GIVE, json=body).status_code == 403
    assert order(acts(served, tenant), made)["give_out_pending"] is True


async def test_give_out_places_with_automatic_placement_switched_off(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    off = http.post("/api/assignment/settings/change", json={"auto_place": False})
    assert off.status_code == 200, off.text
    made = await waiting(company_engine, tenant, crew, seed(http))
    give(http, made)
    assert None not in holders(order(http, made))


async def test_assign_all_on_a_waiting_order_clears_the_flag(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    done = http.post(f"{ORDERS}/{made['id']}/stages/assign-all", json={})
    assert done.status_code == 200, done.text
    found = order(http, made)
    assert found["give_out_pending"] is False
    assert {s["placement_source"] for s in found["stages"]} == {"manual"}
    assert http.get(WAITING).json()["total"] == 0


async def test_a_commit_names_its_orders_and_a_press_takes_at_most_200(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    bodies: tuple[dict[str, list[str] | None], ...] = ({}, {"order_ids": []}, {"order_ids": None})
    for body in bodies:
        assert http.post(GIVE, json=body).status_code == 422, body
    many = {"order_ids": [str(UUID(int=n)) for n in range(1, 202)]}
    assert http.post(GIVE, json=many).status_code == 422
    assert http.post(PREVIEW, json=many).status_code == 422
    assert http.post(PREVIEW, json={}).status_code == 200


async def test_a_cancelled_waiting_order_is_left_out_and_skipped(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    gone = http.post(
        f"{ORDERS}/{made['id']}/cancel",
        json={
            "expected_status": made["status"],
            "lock_version": made["lock_version"],
            "reason": "x",
        },
    )
    assert gone.status_code == 200, gone.text
    assert http.get(WAITING).json()["total"] == 0
    done = give(http, made)
    assert (done["orders"], done["skipped"]) == ([], [made["number"]])


async def test_the_dashboard_counts_orders_to_give_out_for_those_who_may(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    for _ in range(2):
        await waiting(company_engine, tenant, crew, ids)
    create(http, ids)
    shown = acts(served, tenant, *BOSS, "dashboard.view").get("/api/dashboard")
    assert shown.status_code == 200, shown.text
    assert shown.json()["to_give_out"] == 2
    others = acts(served, tenant, "dashboard.view", *(c for c in BOSS if c != "assign.manage"))
    assert others.get("/api/dashboard").json()["to_give_out"] is None


async def test_checkpoints_restart_at_give_out_and_never_pass_the_due_time(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    fresh = await waiting(company_engine, tenant, crew, ids)
    late = await waiting(
        company_engine,
        tenant,
        crew,
        ids,
        received_at=(datetime.now(UTC) - timedelta(days=3)).isoformat(),
    )
    assert late["due_at"] < datetime.now(UTC).isoformat()
    shown = http.post(PREVIEW, json={"order_ids": [late["id"]]}).json()["orders"][0]
    assert {s["checkpoint_at"] for s in shown["stages"]} == {late["due_at"]}
    give(http, fresh, late)
    old = {s["stage"]: s["checkpoint_at"] for s in fresh["stages"]}
    after = order(http, fresh)
    for stage in after["stages"]:
        assert old[stage["stage"]] <= stage["checkpoint_at"] <= after["due_at"]
    assert {s["checkpoint_at"] for s in order(http, late)["stages"]} == {late["due_at"]}


async def test_a_rush_mail_order_tells_every_lead_once_and_a_typed_one_does_not(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, jobs: None
) -> None:
    lead = await hire(company_engine, tenant, BuiltinRole.LEAD)
    http = acts(served, tenant)
    ids = seed(http)
    create(http, ids, tier="rush")
    rush = await waiting(company_engine, tenant, crew, ids, tier="rush")
    await run_jobs(company_engine)
    await run_jobs(company_engine)
    told = await notices(company_engine, tenant)
    mine = [n for n in told if n.account_id == lead.account]
    assert [(n.title, n.link) for n in mine] == [
        (f"Rush order {rush['number']} is waiting to be given out", "/team?tab=give")
    ]
    assert all(n.account_id != crew.admin.account for n in told)
    assert all(n.account_id != crew["sam"].account for n in told)


async def test_a_rush_order_cancelled_before_the_notice_runs_tells_no_one(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, jobs: None
) -> None:
    await hire(company_engine, tenant, BuiltinRole.LEAD)
    http = acts(served, tenant)
    rush = await waiting(company_engine, tenant, crew, seed(http), tier="rush")
    gone = http.post(
        f"{ORDERS}/{rush['id']}/cancel",
        json={
            "expected_status": rush["status"],
            "lock_version": rush["lock_version"],
            "reason": "x",
        },
    )
    assert gone.status_code == 200, gone.text
    await run_jobs(company_engine)
    assert [n for n in await notices(company_engine, tenant) if "Rush" in n.title] == []
