from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import BOSS, Crew, Hiring, acts, seed, staffer, transfer
from tests.assignment.test_placement import off_roster, set_target, staff_today
from tests.attendance.conftest import acting
from tests.orders.test_orders import ADDRESS
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.modules.orders.schemas import OrderCreate
from titlecrm.modules.orders.service import create_order
from titlecrm.modules.staff.models import Department

Served = tuple[FastAPI, TestClient]
WAITING = "/api/assignment/waiting"
PREVIEW = "/api/assignment/give-out/preview"
GIVE = "/api/assignment/give-out"
LEVELS = "/api/assignment/levels"


async def waiting(
    engine: AsyncEngine, tenant: UUID, crew: Crew, ids: dict[str, str], **extra: Any
) -> dict[str, Any]:
    body = OrderCreate.model_validate({**ids, **ADDRESS, **extra})
    now = datetime.now(UTC)
    async with transaction(
        engine, acting(tenant, crew.admin, now, frozenset({"orders.create"}))
    ) as ctx:
        made = await create_order(ctx, body, wait=True)
    return made.model_dump(mode="json")


def planned(http: TestClient, *orders: dict[str, Any]) -> list[dict[str, Any]]:
    body: dict[str, list[str]] = {"order_ids": [o["id"] for o in orders]} if orders else {}
    answer = http.post(PREVIEW, json=body)
    assert answer.status_code == 200, answer.text
    return answer.json()["orders"]


def stages(order: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {s["stage"]: s for s in order["stages"]}


async def test_a_rush_order_takes_the_one_free_person_before_an_earlier_standard_order(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    await off_roster(company_engine, tenant, crew.admin, crew["sue"])
    set_target(http, served, tenant, crew["sam"], 1)
    standard = await waiting(company_engine, tenant, crew, ids)
    rush = await waiting(company_engine, tenant, crew, ids, tier="rush")
    http = acts(served, tenant)
    assert [o["number"] for o in http.get(WAITING).json()["orders"]] == [
        rush["number"],
        standard["number"],
    ]
    first, second = planned(http)
    assert (first["number"], second["number"]) == (rush["number"], standard["number"])
    assert stages(first)["search"]["person_name"] == "Sam"
    left = stages(second)["search"]
    assert (left["person_id"], left["cause"], left["load"], left["target"]) == (
        None,
        "at_target",
        None,
        None,
    )
    assert left["advice"]


async def test_loads_are_shared_across_the_orders_of_one_press(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = [await waiting(company_engine, tenant, crew, ids) for _ in range(3)]
    shown = planned(acts(served, tenant), *made)
    searchers = [stages(o)["search"]["person_name"] for o in shown]
    assert searchers == ["Sam", "Sue", "Sam"]
    assert {stages(o)["search"]["load"] for o in shown} == {0}
    assert {stages(o)["search"]["target"] for o in shown} == {10}
    assert stages(shown[2])["search"]["reason"] == "Most room: 1 of 10 before this"


async def test_give_out_never_passes_a_target_even_with_the_target_rule_off(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    for name in ("sam", "sue"):
        set_target(http, served, tenant, crew[name], 1)
    off = http.post("/api/assignment/settings/change", json={"enforce_target": False})
    assert off.status_code == 200, off.text
    made = [await waiting(company_engine, tenant, crew, ids) for _ in range(3)]
    http = acts(served, tenant)
    done = http.post(GIVE, json={"order_ids": [o["id"] for o in made]})
    assert done.status_code == 200, done.text
    searchers = [stages(o)["search"] for o in done.json()["orders"]]
    assert [s["person_name"] for s in searchers] == ["Sam", "Sue", None]
    assert searchers[2]["cause"] == "at_target"
    rows = {r["name"]: r for r in http.get("/api/assignment/capacity").json()["people"]}
    assert (rows["Sam"]["load"], rows["Sue"]["load"]) == (1, 1)


async def test_a_level_limits_who_searches_and_its_name_is_shown(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    narrow = http.post(f"{LEVELS}/add", json={"name": "Juniors", "states": ["GA"]}).json()
    wide = http.post(f"{LEVELS}/add", json={"name": "Seniors", "all_products": True}).json()
    for name, level in (("sam", narrow), ("sue", wide)):
        moved = http.post(
            f"{LEVELS}/move",
            json={"staff_member_id": str(crew[name].member), "level_id": level["id"]},
        )
        assert moved.status_code == 200, moved.text
    made = [await waiting(company_engine, tenant, crew, ids) for _ in range(2)]
    shown = planned(acts(served, tenant), *made)
    for order in shown:
        search = stages(order)["search"]
        assert (search["person_name"], search["level_name"]) == ("Sue", "Seniors")
        assert [(t["rule"], t["left"]) for t in search["trace"]][-2:] == [
            ("product", 1),
            ("emptiest", 1),
        ]


async def test_a_person_on_leave_today_is_passed_over(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    boss = acts(served, tenant, *crew.admin.capabilities, who=crew.admin.account)
    kinds = boss.post("/api/leave/types/install-defaults")
    assert kinds.status_code == 201, kinds.text
    casual = next(t["id"] for t in kinds.json() if t["code"] == "casual")
    today = staff_today().isoformat()
    sam = crew["sam"]
    asked = acts(served, tenant, *sam.capabilities, who=sam.account).post(
        "/api/leave/requests/add",
        json={"leave_type_id": casual, "starts_on": today, "ends_on": today, "reason": "Away"},
    )
    assert asked.status_code == 201, asked.text
    boss = acts(served, tenant, *crew.admin.capabilities, who=crew.admin.account)
    decided = boss.post(
        f"/api/leave/requests/{asked.json()['id']}/decide", json={"decision": "approved"}
    )
    assert decided.status_code == 204, decided.text
    http = acts(served, tenant)
    ids = seed(http)
    made = [await waiting(company_engine, tenant, crew, ids) for _ in range(2)]
    shown = planned(acts(served, tenant), *made)
    assert [stages(o)["search"]["person_name"] for o in shown] == ["Sue", "Sue"]


async def test_a_block_rule_leaves_its_stage_for_a_person(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    rule = {"name": "Nobody sends MGR", "kind": "block", "stage": "rts", **ids}
    rule.pop("product_id")
    assert http.post("/api/assignment/rules/add", json=rule).status_code == 201
    made = await waiting(company_engine, tenant, crew, ids)
    [shown] = planned(acts(served, tenant), made)
    held = stages(shown)
    assert (held["rts"]["person_id"], held["rts"]["cause"]) == (None, "all_blocked")
    assert held["rts"]["trace"][-1]["rule"] == "rule:Nobody sends MGR"
    assert held["typing"]["person_name"] in {"Tess", "Tara"}


async def test_no_one_checks_a_stage_they_worked_even_when_it_was_placed_by_hand(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    dual = await staffer(Hiring(company_engine, tenant, admin, day), "Dual", "search", target=50)
    for name in ("quin", "quill"):
        await off_roster(company_engine, tenant, admin, crew[name])
    http = acts(served, tenant)
    made = await waiting(company_engine, tenant, crew, seed(http))
    put = http.post(
        f"/api/orders/{made['id']}/stages/search/assign",
        json={"staff_member_id": str(dual.member)},
    )
    assert put.status_code == 200, put.text
    await transfer(served, company_engine, tenant, dual, "search_qc")
    [shown] = planned(acts(served, tenant), made)
    held = stages(shown)
    assert "search" not in held
    assert (held["search_qc"]["person_id"], held["search_qc"]["cause"]) == (None, "self_review")


async def test_a_department_switched_off_keeps_its_stage_for_a_person(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(
            update(Department).where(Department.code == "rts").values(is_auto_assigned=False)
        )
    http = acts(served, tenant, *BOSS)
    made = await waiting(company_engine, tenant, crew, seed(http))
    done = acts(served, tenant).post(GIVE, json={"order_ids": [made["id"]]})
    assert done.status_code == 200, done.text
    held = stages(done.json()["orders"][0])
    assert (held["rts"]["person_id"], held["rts"]["cause"]) == (None, "awaiting")
    assert held["search"]["person_name"] == "Sam"
