from typing import Any

from tests.assignment.conftest import acts, base, crew, served
from tests.flows.production import Desk, add, desk, moved, ok
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]

LIST = f"{ORDERS}/list"


def mine(desk: Desk, order: dict[str, Any], stage: str, *grants: str) -> Any:
    holder = desk.holder(order, stage)
    return acts(desk.served, desk.tenant, *grants, who=holder.account)


def test_staff_with_only_their_own_scope_list_and_count_just_what_they_work(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    one = add(admin, desk.ids)
    add(admin, desk.ids)
    first = desk.holder(one, "search")
    http = mine(desk, one, "search", "orders.view")
    seen = ok(http.get(LIST, params={"limit": 100}))
    assert one["id"] in {r["id"] for r in seen["rows"]}
    assert seen["total"] == len(seen["rows"]) == seen["counts"]["view"]["all"]
    working = ok(http.get(LIST, params={"view": "mine_now", "limit": 100}))
    assert one["id"] in {r["id"] for r in working["rows"]}
    assert {r["holder_id"] for r in working["rows"]} == {str(first.account)}
    assert working["counts"]["with"]["me"] == working["total"]
    assert working["counts"]["view"]["mine_now"] == working["total"]
    assert ok(http.get(LIST, params={"with": "me", "limit": 100}))["total"] == working["total"]


def test_a_lead_sees_every_holder_and_the_stage_the_order_has_reached(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    holder = desk.holder(order, "search")
    listed = ok(admin.get(LIST, params={"with": str(holder.account), "limit": 100}))
    assert order["id"] in {r["id"] for r in listed["rows"]}
    assert listed["counts"]["with"][str(holder.account)] >= 1
    order = moved(desk.as_(holder), order, "wip")
    order = moved(desk.as_(holder), order, "search_qc")
    checker = desk.holder(order, "search_qc")
    checking = acts(desk.served, desk.tenant, "orders.view", "orders.view.all", who=checker.account)
    to_check = ok(checking.get(LIST, params={"view": "to_check", "limit": 100}))
    assert order["id"] in {r["id"] for r in to_check["rows"]}
    coming = ok(checking.get(LIST, params={"view": "coming", "limit": 100}))
    assert order["id"] not in {r["id"] for r in coming["rows"]}
    finished = ok(
        acts(desk.served, desk.tenant, "orders.view", "orders.view.all", who=holder.account).get(
            LIST, params={"view": "finished", "limit": 100}
        )
    )
    assert order["id"] in {r["id"] for r in finished["rows"]}
    by_stage = ok(admin.get(LIST, params={"sort": "stage", "dir": "desc", "limit": 100}))
    assert by_stage["rows"][0]["id"] == order["id"]
    by_holder = ok(admin.get(LIST, params={"sort": "holder", "limit": 100}))
    assert len(by_holder["rows"]) == by_holder["total"]
