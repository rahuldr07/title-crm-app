from typing import Any

from tests.assignment.conftest import base, crew, served
from tests.attendance.conftest import Someone
from tests.flows.production import Acting, Desk, add, desk, fetch, ok, refused
from tests.flows.test_orders_staff_follow import staff, stranger
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]


def start(http: Acting, order: dict[str, Any], stage: str = "search") -> Any:
    return http.post(f"{ORDERS}/{order['id']}/stages/{stage}/start")


def pause(http: Acting, order: dict[str, Any], stage: str = "search") -> Any:
    return http.post(f"{ORDERS}/{order['id']}/stages/{stage}/pause")


def stage_of(order: dict[str, Any], stage: str) -> dict[str, Any]:
    return next(s for s in order["stages"] if s["stage"] == stage)


def work_events(desk: Desk, order: dict[str, Any]) -> list[dict[str, Any]]:
    events = fetch(desk.as_(desk.admin), order)["events"]
    return [e for e in events if e["kind"] in ("work_started", "work_stopped")]


def give(desk: Desk, order: dict[str, Any], stage: str, who: Someone) -> dict[str, Any]:
    return ok(
        desk.as_(desk.admin).post(
            f"{ORDERS}/{order['id']}/stages/{stage}/reassign",
            json={"staff_member_id": str(who.member), "override_reason": "test"},
        )
    )


def test_holder_starts_and_pauses(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = staff(desk, desk.holder(order, "search"))
    started = ok(start(holder, order))
    since = stage_of(started, "search")["working_since"]
    assert since is not None
    [event] = work_events(desk, order)
    assert (event["kind"], event["data"]["stage"], event["occurred_at"]) == (
        "work_started",
        "search",
        since,
    )
    paused = ok(pause(holder, order))
    assert stage_of(paused, "search")["working_since"] is None
    last = work_events(desk, order)[-1]
    assert (last["kind"], last["data"]["reason"]) == ("work_stopped", "paused")
    assert last["data"]["seconds"] >= 0


def test_only_the_holder_may_start(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    outsider = staff(desk, stranger(desk, order, "search"))
    refused(start(outsider, order), 403, "orders.not_your_stage")
    refused(start(desk.as_(desk.admin), order), 403, "orders.not_your_stage")
    assert work_events(desk, order) == []


def test_start_needs_the_order_on_that_stage(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    typist = staff(desk, desk.holder(order, "typing"))
    refused(start(typist, order, "typing"), 409, "orders.stage_not_current")


def test_starting_another_stage_stops_the_first(desk: Desk) -> None:
    first = add(desk.as_(desk.admin), desk.ids)
    worker = desk.holder(first, "search")
    second = add(desk.as_(desk.admin), desk.ids)
    if desk.holder(second, "search") != worker:
        second = give(desk, second, "search", worker)
    holder = staff(desk, worker)
    ok(start(holder, first))
    after = ok(start(holder, second))
    assert stage_of(after, "search")["working_since"] is not None
    assert stage_of(fetch(desk.as_(desk.admin), first), "search")["working_since"] is None
    last = work_events(desk, first)[-1]
    assert (last["kind"], last["data"]["reason"]) == ("work_stopped", "switched")


def test_start_twice_is_idempotent(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = staff(desk, desk.holder(order, "search"))
    since = stage_of(ok(start(holder, order)), "search")["working_since"]
    again = ok(start(holder, order))
    assert stage_of(again, "search")["working_since"] == since
    assert [e["kind"] for e in work_events(desk, order)] == ["work_started"]


def test_pause_without_a_mark_is_a_no_op(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = staff(desk, desk.holder(order, "search"))
    assert stage_of(ok(pause(holder, order)), "search")["working_since"] is None
    assert work_events(desk, order) == []
