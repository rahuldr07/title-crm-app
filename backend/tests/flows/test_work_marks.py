from typing import Any

import pytest

from tests.assignment.conftest import base, crew, served
from tests.attendance.conftest import Someone
from tests.conftest import run_jobs
from tests.flows.production import Acting, Desk, add, desk, fetch, moved, ok, refused, seen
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


def started(desk: Desk, stage: str = "search") -> tuple[dict[str, Any], Acting]:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = staff(desk, desk.holder(order, stage))
    return {**order, **ok(start(holder, order, stage))}, holder


def stopped_with(desk: Desk, order: dict[str, Any], stage: str) -> str:
    last = work_events(desk, order)[-1]
    assert last["kind"] == "work_stopped"
    assert last["data"]["stage"] == stage
    assert stage_of(fetch(desk.as_(desk.admin), order), stage)["working_since"] is None
    return last["data"]["reason"]


def test_finishing_stops_work(desk: Desk) -> None:
    order, holder = started(desk)
    order = moved(holder, order, "wip")
    assert stage_of(order, "search")["working_since"] is not None
    moved(holder, order, "search_qc")
    assert stopped_with(desk, order, "search") == "finished"


def test_hold_stops_work_and_start_waits_for_return(desk: Desk) -> None:
    order, holder = started(desk)
    admin = desk.as_(desk.admin)
    held = moved(admin, order, "hold", "Waiting on the county")
    assert stopped_with(desk, order, "search") == "held"
    refused(start(holder, held), 409, "orders.stage_not_current")
    back = moved(admin, held, held["resume_status"])
    assert stage_of(ok(start(holder, back)), "search")["working_since"] is not None


def test_moving_back_stops_work(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = staff(desk, desk.holder(order, "search"))
    order = moved(searcher, moved(searcher, order, "wip"), "search_qc")
    checker = staff(desk, desk.holder(order, "search_qc"))
    order = {**order, **ok(start(checker, order, "search_qc"))}
    moved(desk.as_(desk.admin), order, "search", "Needs another look")
    assert stopped_with(desk, order, "search_qc") == "moved"


def test_reassigning_stops_the_old_holders_work(desk: Desk) -> None:
    order, _ = started(desk)
    after = give(desk, order, "search", stranger(desk, order, "search"))
    assert stage_of(after, "search")["working_since"] is None
    assert stopped_with(desk, order, "search") == "reassigned"


def test_unassigning_stops_work(desk: Desk) -> None:
    order, _ = started(desk)
    ok(desk.as_(desk.admin).post(f"{ORDERS}/{order['id']}/stages/search/unassign"))
    assert stopped_with(desk, order, "search") == "unassigned"


def test_cancelling_stops_work(desk: Desk) -> None:
    order, _ = started(desk)
    ok(
        desk.as_(desk.admin).post(
            f"{ORDERS}/{order['id']}/cancel", json={**seen(order), "reason": "Client withdrew"}
        )
    )
    assert stopped_with(desk, order, "search") == "cancelled"


PUNCH = "/api/attendance/punch"


def punched(desk: Desk, who: Someone, direction: str) -> dict[str, Any]:
    return ok(desk.as_(who).post(PUNCH, json={"direction": direction}), 201)


@pytest.mark.usefixtures("jobs")
async def test_checking_out_stops_work(desk: Desk) -> None:
    order, _ = started(desk)
    worker = desk.holder(order, "search")
    punched(desk, worker, "in")
    punched(desk, worker, "out")
    await run_jobs(desk.engine)
    assert stopped_with(desk, order, "search") == "checked_out"


@pytest.mark.usefixtures("jobs")
async def test_a_mark_left_open_ends_at_the_last_punch_on_the_next_check_in(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    worker = desk.holder(order, "search")
    punched(desk, worker, "in")
    out = punched(desk, worker, "out")
    await run_jobs(desk.engine)
    ok(start(staff(desk, worker), order))
    punched(desk, worker, "in")
    await run_jobs(desk.engine)
    assert stopped_with(desk, order, "search") == "shift_ended"
    last = work_events(desk, order)[-1]
    assert last["data"]["ended_at"] == out["punched_at"].replace("Z", "+00:00")
    assert last["data"]["seconds"] == 0


TIME = "/api/orders/time-worked"


def test_time_worked_adds_up_each_persons_spans_by_stage(desk: Desk) -> None:
    order, holder = started(desk)
    ok(pause(holder, order))
    ok(start(holder, order))
    ok(pause(holder, order))
    worker = str(desk.holder(order, "search").account)
    spans = [e for e in work_events(desk, order) if e["kind"] == "work_stopped"]
    rows = ok(desk.as_(desk.admin).get(TIME, params={"person_id": worker}))
    assert rows == [
        {
            "person_id": worker,
            "stage": "search",
            "seconds": sum(e["data"]["seconds"] for e in spans),
            "spans": 2,
            "orders": 1,
        }
    ]


def test_staff_see_only_their_own_time(desk: Desk) -> None:
    order, holder = started(desk)
    ok(pause(holder, order))
    other = staff(desk, stranger(desk, order, "search"))
    refused(
        other.get(TIME, params={"person_id": str(holder.who.account)}),
        403,
        "permissions.missing",
    )
    assert ok(other.get(TIME)) == []
    assert [r["spans"] for r in ok(holder.get(TIME))] == [1]
