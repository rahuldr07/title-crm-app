from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import update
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
    transfer,
)
from tests.attendance.conftest import IST, MONDAY, Someone, acting, holiday, moment
from tests.orders.test_orders import ORDERS, create, move, waive_ratings
from tests.permissions.conftest import company
from titlecrm.core.database import lock_assignment, transaction
from titlecrm.modules.assignment import departments_without_cover
from titlecrm.modules.assignment.rules import Cause
from titlecrm.modules.attendance import service as attendance
from titlecrm.modules.attendance.schemas import PatternSet
from titlecrm.modules.orders import waiting_count
from titlecrm.modules.orders.models import OrderStage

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


def swap(http: TestClient, order: dict[str, Any], stage: str, who: Any, **extra: Any) -> Any:
    return http.post(
        REASSIGN.format(id=order["id"], stage=stage),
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
    answer = swap(http, made, "search", crew["sue"])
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
    first = swap(http, made, "search", crew["rita"])
    assert (first.status_code, first.json()["code"]) == (403, "permissions.hard_block")
    again = swap(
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
    dual = await staffer(Hiring(company_engine, tenant, admin, day), "Dual", "search", target=50)
    http = acts(served, tenant)
    made = create(http, seed(http))
    done = swap(http, made, "search", dual)
    assert done.status_code == 200, done.text
    await transfer(served, company_engine, tenant, dual, "search_qc")
    http = acts(served, tenant)
    forward = swap(http, made, "search_qc", dual)
    assert (forward.status_code, forward.json()["code"]) == (403, "permissions.hard_block")
    assert "Self-review" in forward.json()["detail"]
    held = by_stage(http.get(f"{ORDERS}/{made['id']}").json())
    assert held["search_qc"]["assignee_id"] != str(dual.account)
    other = next(
        p
        for p in (crew["quin"], crew["quill"])
        if str(p.account) != held["search_qc"]["assignee_id"]
    )
    assert swap(http, made, "search_qc", other).status_code == 200
    swapped = swap(http, made, "search_qc", dual)
    assert swapped.status_code == 403
    reverse = swap(http, made, "search", other)
    assert reverse.status_code == 403
    assert reverse.json()["code"] == "permissions.hard_block"
    with_reason = swap(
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
    path = REASSIGN.format(id=made["id"], stage="search")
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
            json={"name": "x", "kind": "block", "stage": "rts"},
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


def staff_today() -> date:
    return datetime.now(IST).date()


async def off_roster(engine: AsyncEngine, tenant: UUID, admin: Someone, who: Someone) -> None:
    async with transaction(engine, acting(tenant, admin, moment(MONDAY, 1))) as ctx:
        await attendance.set_pattern(
            ctx, PatternSet(staff_member_id=who.member, days=dict.fromkeys(range(1, 8)))
        )


async def planned_back(engine: AsyncEngine, tenant: UUID, order: dict[str, Any], day: date) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        await lock_assignment(ctx)
        await ctx.db.execute(
            update(OrderStage)
            .where(OrderStage.order_id == UUID(order["id"]), OrderStage.assignee_id.is_not(None))
            .values(planned_on=day)
        )


async def waiting_now(engine: AsyncEngine, tenant: UUID) -> int:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return await waiting_count(ctx)


def mine(served: Served, tenant: UUID, who: Someone) -> list[dict[str, Any]]:
    answer = acts(served, tenant, *who.capabilities, who=who.account).get("/api/assignment/my-work")
    assert answer.status_code == 200, answer.text
    return answer.json()["items"]


def capacity(http: TestClient, **params: str) -> dict[str, dict[str, Any]]:
    rows = http.get("/api/assignment/capacity", params=params).json()["people"]
    return {row["name"]: row for row in rows}


def holder_of(crew: Crew, order: dict[str, Any], stage: str) -> Someone:
    held = by_stage(order)[stage]["assignee_id"]
    return next(p for p in crew.people.values() if str(p.account) == held)


async def test_a_cancelled_order_leaves_my_work_the_load_and_the_exceptions(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    searcher = holder_of(crew, made, "search")
    assert [i["order_id"] for i in mine(served, tenant, searcher)] == [made["id"]]
    http = acts(served, tenant)
    loaded = capacity(http)
    cleared = http.post(f"{ORDERS}/{made['id']}/stages/rts/unassign").json()
    assert http.get("/api/assignment/exceptions").json()["total"] == 1
    assert await waiting_now(company_engine, tenant) == 1
    gone = http.post(
        f"{ORDERS}/{made['id']}/cancel",
        json={
            "expected_status": cleared["status"],
            "lock_version": cleared["lock_version"],
            "reason": "Client withdrew",
        },
    )
    assert gone.status_code == 200, gone.text
    assert mine(served, tenant, searcher) == []
    http = acts(served, tenant)
    after = capacity(http)
    assert sum(r["load"] for r in after.values()) == sum(r["load"] for r in loaded.values()) - 5
    assert http.get("/api/assignment/exceptions").json()["total"] == 0
    assert await waiting_now(company_engine, tenant) == 0


def test_a_move_into_a_stage_left_unplaced_places_it(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    waive_ratings(http)
    made = create(http, seed(http))
    cleared = http.post(f"{ORDERS}/{made['id']}/stages/search_qc/unassign").json()
    assert by_stage(cleared)["search_qc"]["assignee_id"] is None
    at_wip = move(http, cleared, "wip").json()
    entered = move(http, at_wip, "search_qc")
    assert entered.status_code == 200, entered.text
    row = by_stage(entered.json())["search_qc"]
    assert row["assignee_id"] in {account(crew, "quin"), account(crew, "quill")}
    assert (row["placement_source"], row["status"]) == ("auto", "in_progress")


async def test_a_stage_someone_could_take_waits_as_not_given_to_anyone_until_assigned(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    http.post(f"{ORDERS}/{made['id']}/stages/search/unassign")
    listing = http.get("/api/assignment/exceptions").json()
    assert (listing["total"], listing["ready"]) == (1, 1)
    group = listing["groups"][0]
    assert (group["cause"], group["title"]) == ("unplaced", "Not given to anyone yet")
    assert group["advice"] == "Pick a person, or use Assign all."
    assert group["stages"][0]["detail"] == "Nobody has it yet; the rules would give it to Sam"
    assert await waiting_now(company_engine, tenant) == 1
    assert put(http, made, "search", crew["sue"]).status_code == 200
    after = http.get("/api/assignment/exceptions").json()
    assert (after["total"], after["ready"], after["groups"]) == (0, 0, [])
    assert await waiting_now(company_engine, tenant) == 0


async def test_exceptions_put_the_earliest_due_first_and_count_every_waiting_stage(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    soon = create(http, seed(http))
    blocked = seed(http, "BLK")
    rule = {"name": "Nobody on BLK sends", "kind": "block", "stage": "rts", **blocked}
    rule.pop("product_id")
    assert http.post("/api/assignment/rules/add", json=rule).status_code == 201
    late = create(http, blocked, received_at=(datetime.now(UTC) - timedelta(days=2)).isoformat())
    assert late["standing"] == "late"
    assert by_stage(late)["rts"]["assignee_id"] is None
    http.post(f"{ORDERS}/{soon['id']}/stages/typing/unassign")
    listing = http.get("/api/assignment/exceptions").json()
    assert [g["cause"] for g in listing["groups"]] == ["all_blocked", "unplaced"]
    assert [g["stages"][0]["number"] for g in listing["groups"]] == [
        late["number"],
        soon["number"],
    ]
    assert listing["total"] == 2 == await waiting_now(company_engine, tenant)


async def test_a_reopened_stage_planned_on_an_earlier_day_is_back_in_todays_queue(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    waive_ratings(http)
    order = create(http, seed(http))
    for to in ("wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent"):
        order = move(http, order, to).json()
    yesterday = staff_today() - timedelta(days=1)
    await planned_back(company_engine, tenant, order, yesterday)
    typist = holder_of(crew, order, "typing")
    assert all(i["order_id"] != order["id"] for i in mine(served, tenant, typist))
    http = acts(served, tenant)
    reopened = http.post(
        f"{ORDERS}/{order['id']}/reopen",
        json={
            "expected_status": "sent",
            "lock_version": order["lock_version"],
            "reason": "Client found a missing lien",
            "to": "typing",
        },
    )
    assert reopened.status_code == 200, reopened.text
    rows = by_stage(reopened.json())
    assert {rows[s]["planned_on"] for s in ("typing", "typing_qc", "rts")} == {
        staff_today().isoformat()
    }
    assert {rows[s]["planned_on"] for s in ("search", "search_qc")} == {yesterday.isoformat()}
    queued = [i for i in mine(served, tenant, typist) if i["order_id"] == order["id"]]
    assert "typing" in [i["stage"] for i in queued]


async def test_a_move_back_puts_the_reopened_stage_in_its_holders_queue_today(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    waive_ratings(http)
    order = create(http, seed(http))
    for to in ("wip", "search_qc", "typing"):
        order = move(http, order, to).json()
    await planned_back(company_engine, tenant, order, staff_today() - timedelta(days=1))
    searcher = holder_of(crew, order, "search")
    assert mine(served, tenant, searcher) == []
    http = acts(served, tenant)
    back = move(http, order, "search", "The search missed a judgment")
    assert back.status_code == 200, back.text
    assert by_stage(back.json())["search"]["planned_on"] == staff_today().isoformat()
    assert [i["stage"] for i in mine(served, tenant, searcher)] == ["search"]


async def test_capacity_says_why_someone_is_away(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    await off_roster(company_engine, tenant, crew.admin, crew["rita"])
    http = acts(served, tenant)
    rows = capacity(http, day=staff_today().isoformat())
    assert (rows["Rita"]["available"], rows["Rita"]["away"]) == (False, "off_roster")
    assert (rows["Tom"]["available"], rows["Tom"]["away"]) == (True, None)
    tomorrow = staff_today() + timedelta(days=1)
    await holiday(company_engine, tenant, tomorrow)
    later = capacity(http, day=tomorrow.isoformat())
    assert {r["away"] for r in later.values()} == {"holiday"}


async def test_a_department_whose_people_are_all_away_today_has_no_cover(
    company_engine: AsyncEngine, tenant: UUID, crew: Crew
) -> None:
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        assert await departments_without_cover(ctx, STAGES) == []
    for name in ("tom", "rita"):
        await off_roster(company_engine, tenant, crew.admin, crew[name])
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        assert await departments_without_cover(ctx, STAGES) == ["RTS"]
        assert await departments_without_cover(ctx, ["rts", "search"]) == ["RTS"]
