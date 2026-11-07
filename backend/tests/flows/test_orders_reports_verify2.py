import asyncio
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import Engine, update

from tests.assignment.conftest import acts, base, by_stage, crew, served
from tests.assignment.test_placement import off_roster
from tests.assignment.test_replace import pending
from tests.attendance.conftest import holiday
from tests.conftest import run_jobs
from tests.flows.production import (
    DENIED,
    EXCEPTIONS,
    Desk,
    add,
    desk,
    fetch,
    moved,
    ok,
    queue,
    refused,
    seen,
    staff_today,
)
from tests.flows.test_orders_adversarial import (
    Step,
    as_of,
    attempt,
    other_in,
    stage_path,
    stranger,
)
from tests.orders.test_orders import ORDERS
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.modules.orders import service
from titlecrm.modules.orders.models import Order
from titlecrm.modules.orders.schemas import OrderReopen
from titlecrm.modules.staff.models import Department

__all__ = ["base", "crew", "desk", "served"]

REASON = "The client sent the file again"


def waive_ratings(desk: Desk) -> None:
    ok(desk.as_(desk.admin).post("/api/quality/settings/change", json={"rating_required": False}))


def on_typing(desk: Desk) -> dict[str, Any]:
    waive_ratings(desk)
    order = add(desk.as_(desk.admin), desk.ids)
    lead = desk.as_(desk.lead)
    for to in ("wip", "search_qc", "typing"):
        order = moved(lead, order, to)
    return order


def cancel(desk: Desk, order: dict[str, Any]) -> dict[str, Any]:
    body = {**seen(order), "reason": "Client withdrew the file"}
    return {**order, **ok(desk.as_(desk.admin).post(f"{ORDERS}/{order['id']}/cancel", json=body))}


def reopen(desk: Desk, order: dict[str, Any], who: Any = None, **extra: Any) -> Any:
    body = {**seen(order), "reason": REASON, **extra}
    return desk.as_(who or desk.admin).post(f"{ORDERS}/{order['id']}/reopen", json=body)


def counts(desk: Desk) -> tuple[int, int, int]:
    lead = desk.as_(desk.lead)
    return (
        ok(lead.get(EXCEPTIONS))["total"],
        ok(lead.get("/api/badges"))["exceptions"],
        ok(lead.get("/api/dashboard"))["unassigned"],
    )


async def test_a_canceled_order_reopens_where_it_left_and_every_wrong_reopen_is_refused(
    desk: Desk,
) -> None:
    order = on_typing(desk)
    typist = desk.holder(order, "typing")
    gone = cancel(desk, order)
    assert (gone["status"], gone["resume_status"]) == ("canceled", "typing")
    forward = refused(reopen(desk, gone, to="typing_qc"), 409, "orders.reopen_forward")
    assert forward["detail"].startswith(f"{gone['number']} was canceled on Typing")
    refused(reopen(desk, gone, to="rts"), 409, "orders.reopen_forward")
    refused(reopen(desk, gone, to="hold"), 422, "orders.reopen_target")
    refused(reopen(desk, gone, typist), *DENIED)
    refused(reopen(desk, gone, reason=" "), 422, "orders.reason_required")
    stale = {"lock_version": gone["lock_version"] - 1}
    refused(reopen(desk, gone, **stale), 409, "orders.version_changed")
    them = await stranger(desk)
    body = {**seen(gone), "reason": REASON}
    refused(them.post(f"{ORDERS}/{gone['id']}/reopen", json=body), 404, "orders.not_found")
    assert fetch(desk.as_(desk.admin), gone)["status"] == "canceled"

    back = {**gone, **ok(reopen(desk, gone))}
    assert (back["status"], back["resume_status"], back["cancelled_at"]) == ("typing", None, None)
    assert (back["cancel_reason"], back["cancel_note"], back["cancelled_by_id"]) == (
        None,
        None,
        None,
    )
    assert back["sla_standing"] is not None
    rows = by_stage(back)
    assert [rows[s]["status"] for s in ("search", "search_qc")] == ["finished", "finished"]
    assert rows["typing"]["status"] == "in_progress"
    assert (back["number"], "typing") in queue(desk, desk.holder(back, "typing"))
    kinds = [e["kind"] for e in fetch(desk.as_(desk.admin), back)["events"]]
    assert ("cancelled" in kinds, kinds[-1]) == (True, "reopened")
    refused(reopen(desk, back), 409, "orders.not_sent")


async def test_a_canceled_held_order_comes_back_on_its_stage_or_an_earlier_one(
    desk: Desk,
) -> None:
    order = on_typing(desk)
    held = moved(desk.as_(desk.lead), order, "hold", "Client asked us to wait")
    assert (held["status"], held["resume_status"]) == ("hold", "typing")
    gone = cancel(desk, held)
    assert gone["resume_status"] == "typing"
    refused(reopen(desk, gone, to="typing_qc"), 409, "orders.reopen_forward")
    back = {**gone, **ok(reopen(desk, gone, to="search"))}
    assert (back["status"], back["resume_status"]) == ("search", None)
    rows = by_stage(back)
    assert rows["search"]["status"] == "in_progress"
    assert all(rows[s]["finished_by_id"] is None for s in ("search", "search_qc", "typing"))
    assert all(rows[s]["assignee_id"] is not None for s in rows)


async def test_an_order_canceled_with_no_status_on_record_comes_back_only_at_the_start(
    desk: Desk,
) -> None:
    gone = cancel(desk, on_typing(desk))
    async with transaction(desk.engine, company(desk.tenant)) as ctx:
        await ctx.db.execute(
            update(Order).where(Order.id == UUID(gone["id"])).values(resume_status_code=None)
        )
    gone = fetch(desk.as_(desk.admin), gone)
    assert gone["resume_status"] is None
    refused(reopen(desk, gone, to="typing"), 409, "orders.reopen_forward")
    back = ok(reopen(desk, gone))
    assert back["status"] == "search"


async def test_an_order_canceled_while_paused_comes_back_with_its_paused_time_credited(
    desk: Desk,
) -> None:
    admin, lead = desk.as_(desk.admin), desk.as_(desk.lead)
    held = [moved(lead, add(admin, desk.ids), "hold", "Client asked us to wait") for _ in "ab"]
    async with transaction(desk.engine, company(desk.tenant)) as ctx:
        await ctx.db.execute(
            update(Order)
            .where(Order.id.in_([UUID(o["id"]) for o in held]))
            .values(paused_at=Order.paused_at - timedelta(days=3))
        )
    held = [fetch(admin, o) for o in held]
    resumed = moved(lead, held[0], "search")
    gone = cancel(desk, held[1])
    back = fetch(admin, {**gone, **ok(reopen(desk, gone))})

    def moved_by(before: dict[str, Any], after: dict[str, Any]) -> list[timedelta]:
        due = datetime.fromisoformat(after["due_at"]) - datetime.fromisoformat(before["due_at"])
        mark = by_stage(after)["rts"]["checkpoint_at"]
        was = by_stage(before)["rts"]["checkpoint_at"]
        return [due, datetime.fromisoformat(mark) - datetime.fromisoformat(was)]

    credit = (timedelta(days=3), timedelta(days=3, minutes=5))
    for before, after in ((held[0], resumed), (held[1], back)):
        assert all(credit[0] <= d < credit[1] for d in moved_by(before, after))
    assert back["paused_at"] is None


@pytest.mark.concurrency
async def test_two_admins_reopening_one_canceled_order_at_once_get_one_reopen_and_one_409(
    desk: Desk,
) -> None:
    gone = cancel(desk, add(desk.as_(desk.admin), desk.ids))
    gate = asyncio.Barrier(2)
    body = OrderReopen(
        expected_status=gone["status"], lock_version=gone["lock_version"], reason=REASON
    )

    def step() -> Step:
        return lambda ctx: service.reopen_order(ctx, UUID(gone["id"]), body)

    outcomes = await asyncio.gather(
        attempt(desk.engine, as_of(desk, desk.admin), gate, step()),
        attempt(desk.engine, as_of(desk, desk.admin), gate, step()),
    )
    assert sorted(outcomes) == ["done", "orders.status_changed"]
    kinds = [e["kind"] for e in fetch(desk.as_(desk.admin), gone)["events"]]
    assert kinds.count("reopened") == 1


def test_an_assign_naming_a_holder_the_stage_no_longer_has_is_refused_as_stale(
    desk: Desk,
) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    lead = desk.as_(desk.lead)
    first = desk.holder(order, "search")
    taker = other_in(desk, order, "search", "sam", "sue")
    ok(lead.post(stage_path(order, "search", "unassign")))
    stale = {"staff_member_id": str(taker.member), "expected_assignee_id": str(first.account)}
    refused(
        lead.post(stage_path(order, "search", "assign"), json=stale),
        409,
        "assignment.holder_changed",
    )
    refused(
        lead.post(stage_path(order, "search", "reassign"), json=stale),
        409,
        "assignment.not_placed",
    )
    placed = ok(
        lead.post(
            stage_path(order, "search", "assign"), json={**stale, "expected_assignee_id": None}
        )
    )
    assert by_stage(placed)["search"]["assignee_id"] == str(taker.account)
    wrong = {"staff_member_id": str(first.member), "expected_assignee_id": str(first.account)}
    before = len(fetch(lead, order)["events"])
    refused(
        lead.post(stage_path(order, "search", "reassign"), json=wrong),
        409,
        "assignment.holder_changed",
    )
    after = fetch(lead, order)
    assert (by_stage(after)["search"]["assignee_id"], len(after["events"])) == (
        str(taker.account),
        before,
    )


def test_placing_a_stage_again_leaves_every_checkpoint_where_the_receipt_put_it(
    desk: Desk,
) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    lead = desk.as_(desk.lead)

    def marks(found: dict[str, Any]) -> dict[str, str]:
        return {stage: row["checkpoint_at"] for stage, row in by_stage(found).items()}

    placed = marks(order)
    taker = other_in(desk, order, "search", "sam", "sue")
    by_hand = {"staff_member_id": str(taker.member)}
    ok(lead.post(stage_path(order, "search", "reassign"), json=by_hand))
    ok(lead.post(stage_path(order, "typing", "unassign")))
    again = ok(lead.post(f"{ORDERS}/{order['id']}/stages/assign-all", json={}))["order"]
    assert by_stage(again)["typing"]["assignee_id"] is not None
    assert marks(again) == marks(fetch(lead, order)) == placed


def test_an_unassign_naming_a_holder_the_stage_no_longer_has_is_refused_as_stale(
    desk: Desk,
) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    lead = desk.as_(desk.lead)
    first = desk.holder(order, "search")
    taker = other_in(desk, order, "search", "sam", "sue")
    by_hand = {"staff_member_id": str(taker.member)}
    ok(lead.post(stage_path(order, "search", "reassign"), json=by_hand))
    path = stage_path(order, "search", "unassign")
    stale = lead.post(path, json={"expected_assignee_id": str(first.account)})
    refused(stale, 409, "assignment.holder_changed")
    assert by_stage(fetch(lead, order))["search"]["assignee_id"] == str(taker.account)
    holder = {"expected_assignee_id": str(taker.account)}
    cleared = ok(lead.post(path, json=holder))
    assert by_stage(cleared)["search"]["assignee_id"] is None
    refused(lead.post(path, json=holder), 409, "assignment.not_placed")


async def test_unassigned_and_the_badge_follow_the_exceptions_list_through_hold_cancel_reopen(
    desk: Desk,
) -> None:
    admin = desk.as_(desk.admin)
    first = add(admin, desk.ids)
    second = add(admin, desk.ids)
    lead = desk.as_(desk.lead)
    ok(lead.post(stage_path(first, "rts", "unassign")))
    ok(lead.post(stage_path(second, "search", "unassign")))
    assert counts(desk) == (2, 2, 2)
    held = moved(lead, fetch(lead, first), "hold", "Client asked us to wait")
    assert by_stage(fetch(lead, held))["rts"]["assignee_id"] is not None
    assert counts(desk) == (1, 1, 1)
    ok(lead.post(stage_path(held, "rts", "unassign")))
    assert counts(desk) == (2, 2, 2)
    gone = cancel(desk, fetch(lead, held))
    assert counts(desk) == (1, 1, 1)
    ok(reopen(desk, gone))
    total = counts(desk)
    assert total[0] == total[1] == total[2]
    them = await stranger(desk)
    assert ok(them.get("/api/badges"))["exceptions"] == 0
    assert ok(them.get("/api/dashboard"))["unassigned"] == 0
    legacy = acts(
        desk.served, desk.tenant, "dashboard.view", "orders.view", "badges.view", "assign.view"
    )
    assert legacy.get("/api/badges").json()["exceptions"] == total[1]


@pytest.mark.usefixtures("jobs")
async def test_approved_leave_today_counts_toward_the_nobody_available_alert(desk: Desk) -> None:
    lead = desk.as_(desk.lead)
    await off_roster(desk.engine, desk.tenant, desk.admin, desk.crew["tom"])
    assert "thin_departments" not in {a["kind"] for a in ok(lead.get("/api/alerts"))}
    boss = desk.as_(desk.admin)
    kinds = ok(boss.post("/api/leave/types/install-defaults"), 201)
    paid = next(t["id"] for t in kinds if t["code"] == "paid")
    today = staff_today().isoformat()
    asked = ok(
        desk.as_("rita").post(
            "/api/leave/requests/add",
            json={"leave_type_id": paid, "starts_on": today, "ends_on": today, "reason": "Wedding"},
        ),
        201,
    )
    ok(
        boss.post(f"/api/leave/requests/{asked['id']}/decide", json={"decision": "approved"}),
        204,
    )
    found = {a["kind"]: a for a in ok(lead.get("/api/alerts"))}["thin_departments"]
    assert (found["names"], found["count"]) == (["RTS"], 1)


async def test_a_staff_holiday_today_flags_every_pipeline_department(desk: Desk) -> None:
    them = await stranger(desk)
    await holiday(desk.engine, them.tenant, staff_today())
    lead = desk.as_(desk.lead)
    assert "thin_departments" not in {a["kind"] for a in ok(lead.get("/api/alerts"))}
    await holiday(desk.engine, desk.tenant, staff_today())
    found = {a["kind"]: a for a in ok(lead.get("/api/alerts"))}["thin_departments"]
    assert found["count"] == len(found["names"]) == 5


async def test_a_custom_pipeline_department_with_everyone_away_today_is_flagged(
    desk: Desk,
) -> None:
    admin, lead = desk.as_(desk.admin), desk.as_(desk.lead)
    made = ok(admin.post("/api/departments/add", json={"name": "Recording"}), 201)
    async with transaction(desk.engine, company(desk.tenant)) as ctx:
        await ctx.db.execute(
            update(Department).where(Department.id == UUID(made["id"])).values(pipeline_position=6)
        )
    tom = desk.crew["tom"]
    held = ok(admin.get(f"/api/staff/{tom.member}"))["department_ids"]
    change = {"department_ids": [*held, made["id"]]}
    ok(admin.post(f"/api/staff/{tom.member}/change", json=change))
    assert "thin_departments" not in {a["kind"] for a in ok(lead.get("/api/alerts"))}
    await off_roster(desk.engine, desk.tenant, desk.admin, tom)
    found = {a["kind"]: a for a in ok(lead.get("/api/alerts"))}["thin_departments"]
    assert (found["names"], found["count"]) == (["Recording"], 1)


@pytest.mark.usefixtures("jobs")
async def test_two_department_changes_before_the_job_runs_queue_one_job_that_moves_both(
    desk: Desk, owner: Engine
) -> None:
    admin = desk.as_(desk.admin)
    made = [add(admin, desk.ids) for _ in range(4)]
    sam = desk.crew["sam"]
    typed = next(o for o in made if desk.holder(o, "search") != sam)
    by_hand = {"staff_member_id": str(sam.member)}
    ok(desk.as_(desk.lead).post(stage_path(typed, "typing", "reassign"), json=by_hand))
    made = [fetch(admin, o) for o in made]
    mine = {
        stage: [o for o in made if desk.holder(o, stage) == sam] for stage in ("search", "typing")
    }
    assert mine["search"]
    assert mine["typing"]
    departments = {d["code"]: d["id"] for d in ok(admin.get("/api/departments"))}
    change = f"/api/staff/{sam.member}/change"
    refused(desk.as_(sam).post(change, json={"department_ids": []}), *DENIED)
    grown = [departments["search"], departments["typing"], departments["rts"]]
    ok(admin.post(change, json={"department_ids": grown}))
    assert pending(owner, desk.tenant) == 0
    ok(admin.post(change, json={"department_ids": [departments["typing"], departments["rts"]]}))
    ok(admin.post(change, json={"department_ids": [departments["rts"]]}))
    assert pending(owner, desk.tenant) == 1
    await run_jobs(desk.engine)
    for stage, orders in mine.items():
        for order in orders:
            holder = by_stage(fetch(admin, order))[stage]["assignee_id"]
            assert holder not in (None, str(sam.account)), (stage, order["number"])
