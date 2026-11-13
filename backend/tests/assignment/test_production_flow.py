from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import (
    BOSS,
    LEAD,
    Crew,
    Hiring,
    acts,
    by_stage,
    seed,
    staffer,
    transfer,
)
from tests.orders.test_orders import ORDERS, create, move

Served = tuple[FastAPI, TestClient]
STAFF = ("orders.view", "orders.move.own", "quality.rate.own", "quality.own")
QC_HOLDER = STAFF
RATER = (*BOSS, "orders.move.own", "quality.rate", "quality.rate.own")
GOOD = {"accuracy": 5, "completeness": 5, "format": 5}
REASSIGN = "/api/orders/{id}/stages/{stage}/reassign"


def holder(order: dict[str, Any], stage: str) -> UUID:
    return UUID(by_stage(order)[stage]["assignee_id"])


def step(http: TestClient, order: dict[str, Any], to: str) -> dict[str, Any]:
    moved = move(http, order, to)
    assert moved.status_code == 200, moved.text
    return {**order, **moved.json()}


def rate(http: TestClient, order: dict[str, Any], stage: str = "search") -> Any:
    return http.post(f"{ORDERS}/{order['id']}/ratings/rate", json={"stage": stage, **GOOD})


def test_a_lead_moving_the_order_on_records_the_assignee_as_the_finisher(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    lead = acts(served, tenant, *LEAD, "orders.move.own")
    made = create(lead, seed(lead))
    searcher = holder(made, "search")
    order = step(lead, step(lead, made, "wip"), "search_qc")
    assert by_stage(order)["search"]["finished_by_id"] == str(searcher)


def test_one_admin_takes_an_order_through_qc_once_the_qc_holder_rates(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    boss = acts(served, tenant, *RATER)
    made = create(boss, seed(boss))
    order = step(boss, step(boss, made, "wip"), "search_qc")
    checker = acts(served, tenant, *QC_HOLDER, "quality.rate", who=holder(order, "search_qc"))
    rated = rate(checker, order)
    assert rated.status_code == 200, rated.text
    assert rated.json()["rated_id"] == str(holder(order, "search"))
    boss = acts(served, tenant, *RATER)
    assert move(boss, order, "typing").status_code == 200


async def test_whoever_did_the_search_cannot_check_it_after_a_lead_moved_it_on(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, base: Any
) -> None:
    admin, day = base
    dual = await staffer(Hiring(company_engine, tenant, admin, day), "Dual", "search", target=50)
    boss = acts(served, tenant, *RATER)
    made = create(boss, seed(boss))
    placed = boss.post(
        REASSIGN.format(id=made["id"], stage="search"),
        json={"staff_member_id": str(dual.member)},
    )
    assert placed.status_code == 200, placed.text
    order = step(boss, step(boss, {**made, **placed.json()}, "wip"), "search_qc")
    assert by_stage(order)["search"]["finished_by_id"] == str(dual.account)
    await transfer(served, company_engine, tenant, dual, "search_qc")
    boss = acts(served, tenant, *RATER)
    checking = boss.post(
        REASSIGN.format(id=made["id"], stage="search_qc"),
        json={"staff_member_id": str(dual.member)},
    )
    assert (checking.status_code, checking.json()["code"]) == (403, "permissions.hard_block")
    assert "Self-review" in checking.json()["detail"]


def test_the_holder_moves_their_own_stage_on_and_is_its_finisher(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    boss = acts(served, tenant, *RATER)
    made = create(boss, seed(boss))
    mine = acts(served, tenant, *STAFF, who=holder(made, "search"))
    order = step(mine, step(mine, made, "wip"), "search_qc")
    assert by_stage(order)["search"]["finished_by_id"] == str(holder(made, "search"))


def test_a_holder_cannot_branch_go_back_or_move_a_stage_they_do_not_hold(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    boss = acts(served, tenant, *RATER)
    made = create(boss, seed(boss))
    other = acts(served, tenant, *STAFF, who=holder(made, "search_qc"))
    refused = move(other, made, "wip")
    assert (refused.status_code, refused.json()["code"]) == (403, "orders.not_your_stage")
    mine = acts(served, tenant, *STAFF, who=holder(made, "search"))
    order = step(mine, made, "wip")
    for to, reason in (("search", None), ("hold", "Waiting on the county")):
        answer = move(mine, order, to, reason)
        assert (answer.status_code, answer.json()["code"]) == (403, "orders.not_your_stage")
    boss = acts(served, tenant, *RATER)
    held = move(boss, order, "hold", "Waiting on the county")
    assert held.status_code == 200, held.text
    mine = acts(served, tenant, *STAFF, who=holder(made, "search"))
    stuck = move(mine, {**order, **held.json()}, "wip")
    assert (stuck.status_code, stuck.json()["code"]) == (409, "orders.waiting_on_status")
    assert stuck.json()["detail"] == (
        f"{made['number']} is on Hold, so WIP waits until a lead or an admin takes it off Hold."
    )
    other = acts(served, tenant, *STAFF, who=holder(made, "search_qc"))
    elsewhere = move(other, {**order, **held.json()}, "wip")
    assert (elsewhere.status_code, elsewhere.json()["code"]) == (403, "orders.not_your_stage")


def test_the_qc_holder_rates_with_the_base_capability_and_others_are_refused(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    boss = acts(served, tenant, *RATER)
    made = create(boss, seed(boss))
    order = step(boss, step(boss, made, "wip"), "search_qc")
    refused = rate(boss, order)
    assert (refused.status_code, refused.json()["code"]) == (403, "quality.not_qc_holder")
    checker = acts(served, tenant, *QC_HOLDER, who=holder(order, "search_qc"))
    assert rate(checker, order).status_code == 200


def test_an_unheld_qc_stage_is_rated_by_a_lead_not_by_staff(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    boss = acts(served, tenant, *RATER)
    made = create(boss, seed(boss))
    order = step(boss, step(boss, made, "wip"), "search_qc")
    cleared = boss.post(f"{ORDERS}/{order['id']}/stages/search_qc/unassign")
    assert cleared.status_code == 200, cleared.text
    staff = acts(served, tenant, *STAFF, who=holder(made, "rts"))
    refused = rate(staff, order)
    assert (refused.status_code, refused.json()["code"]) == (403, "quality.not_qc_holder")
    lead = acts(served, tenant, *LEAD, "orders.move.own", "quality.rate", "quality.rate.own")
    assert rate(lead, order).status_code == 200
    assert move(lead, {**order, **cleared.json()}, "typing").status_code == 200
