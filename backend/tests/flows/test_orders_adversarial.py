import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import acts, base, by_stage, crew, served
from tests.attendance.conftest import IST, Someone, acting, hire
from tests.conftest import provision
from tests.flows.production import (
    DENIED,
    EXCEPTIONS,
    WORK,
    Acting,
    Desk,
    add,
    desk,
    fetch,
    go,
    moved,
    ok,
    queue,
    rate,
    refused,
    seen,
)
from tests.invoices.test_invoices import deliver, draft, issue
from tests.orders.test_orders import ADDRESS, ORDERS
from titlecrm.core.catalogue import TEMPLATES, capabilities_from
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.modules.orders import service
from titlecrm.modules.orders.rules import Stage
from titlecrm.modules.orders.schemas import OrderCancel, OrderMove, StageAssign
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["base", "crew", "desk", "served"]

NEW_YORK = ZoneInfo("America/New_York")
NOBODY = "00000000-0000-4000-8000-000000000001"
STAGE = f"{ORDERS}/{{id}}/stages/{{stage}}/{{verb}}"
LOCKED = (409, "orders.locked")
GONE = (404, "orders.not_found")
type Step = Callable[[RequestContext], Awaitable[Any]]


def stage_path(order: dict[str, Any], stage: str, verb: str) -> str:
    return STAGE.format(id=order["id"], stage=stage, verb=verb)


def place(
    http: Acting, order: dict[str, Any], stage: str, who: Someone, verb: str = "assign"
) -> Any:
    return http.post(stage_path(order, stage, verb), json={"staff_member_id": str(who.member)})


def other_in(desk: Desk, order: dict[str, Any], stage: str, *names: str) -> Someone:
    held = by_stage(order)[stage]["assignee_id"]
    return next(desk.crew[n] for n in names if str(desk.crew[n].account) != held)


async def stranger(desk: Desk) -> Acting:
    other = await provision(desk.engine)
    boss = await hire(desk.engine, other, BuiltinRole.ADMIN)
    return Acting(desk.served, other, boss)


async def attempt(
    engine: AsyncEngine, ctx: RequestContext, gate: asyncio.Barrier, step: Step
) -> str:
    try:
        async with transaction(engine, ctx) as scoped:
            await gate.wait()
            await step(scoped)
    except Problem as refusal:
        return refusal.code
    return "done"


def as_of(desk: Desk, who: Someone) -> RequestContext:
    return acting(desk.tenant, who, datetime.now(UTC))


def first_of_last_month() -> date:
    first = datetime.now(NEW_YORK).date().replace(day=1)
    return (first - timedelta(days=1)).replace(day=1)


def at_ny(day: date, hour: int, minute: int = 0) -> str:
    return datetime.combine(day, time(hour, minute), NEW_YORK).isoformat()


async def test_a_second_company_cannot_see_or_touch_the_first_companys_orders(
    desk: Desk,
) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    searcher = desk.holder(order, "search")
    rule = ok(
        admin.post(
            "/api/assignment/rules/add",
            json={
                "name": "Sam on searches",
                "kind": "cover",
                "stage": "search",
                "person_ids": [str(desk.crew["sam"].member)],
            },
        ),
        201,
    )
    them = await stranger(desk)
    rule_draft = {"rule_id": rule["id"], "change": {"enabled": False}}
    refused(
        them.post("/api/assignment/rules/preview", json=rule_draft),
        404,
        "assignment.rule_not_found",
    )
    refused(
        them.post(f"/api/assignment/rules/{rule['id']}/change", json={"enabled": False}),
        404,
        "assignment.rule_not_found",
    )
    assert ok(them.get("/api/assignment/rules"))["custom"] == []
    for path in (f"{ORDERS}/{order['id']}", f"{ORDERS}/{order['id']}/ratings"):
        refused(them.get(path), *GONE)
    assert ok(them.get(ORDERS)) == []
    assert ok(them.get(ORDERS, params={"q": order["number"]})) == []
    writes: dict[str, dict[str, Any] | None] = {
        "move": {**seen(order), "to": "wip"},
        "cancel": {**seen(order), "reason": "Not ours"},
        "reopen": {**seen(order), "reason": "Not ours"},
        "change": {**seen(order), "property_city": "Elsewhere"},
        "notes/add": {"body": "Hello"},
        "costs/add": {"description": "Copy", "amount": "5.00"},
        "ratings/rate": {"stage": "search", "accuracy": 5, "completeness": 5, "format": 5},
        "stages/assign-all": {},
        "stages/assign-all/preview": None,
        "stages/search/unassign": None,
    }
    for verb, body in writes.items():
        refused(them.post(f"{ORDERS}/{order['id']}/{verb}", json=body), *GONE)
    for verb in ("assign", "reassign"):
        refused(place(them, order, "search_qc", desk.crew["quin"], verb), *GONE)
    assert ok(them.get(EXCEPTIONS))["total"] == 0
    board = ok(them.get("/api/assignment/capacity"))["people"]
    assert [p["account_id"] for p in board] == [str(them.who.account)]
    peek = ok(them.get(WORK, params={"staff_member_id": str(searcher.member)}))
    assert (peek["items"], peek["load"], peek["target"]) == ([], 0, None)
    dry = ok(
        them.post(
            "/api/assignment/rules/preview",
            json={"rule": {"name": "Everything to nobody", "kind": "block", "stage": "search"}},
        )
    )
    assert dry["effects"] == []
    refused(
        them.post(f"{ORDERS}/add", json={**desk.ids, **ADDRESS}), 404, "clients.client_not_found"
    )
    refused(
        them.post(f"{ORDERS}/preview", json={**desk.ids, **ADDRESS}),
        404,
        "clients.client_not_found",
    )

    mine = desk.as_(desk.lead)
    own = await stranger(desk)
    refused(place(mine, order, "search", own.who, "reassign"), 422, "assignment.person_not_active")
    after = fetch(desk.as_(desk.admin), order)
    assert (after["lock_version"], after["status"], after["notes"], after["costs"]) == (
        0,
        "search",
        [],
        [],
    )
    assert [s["assignee_id"] for s in after["stages"]] == [
        s["assignee_id"] for s in order["stages"]
    ]
    assert [e["kind"] for e in after["events"]] == ["created"]


def test_the_wrong_role_or_department_is_refused_with_the_right_error(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = desk.holder(order, "search")
    holders = {
        desk.holder(order, stage) for stage in ("search", "search_qc", "typing", "typing_qc", "rts")
    }
    idle = next(p for p in desk.crew.people.values() if p not in holders)
    refused(desk.as_(idle).get(f"{ORDERS}/{order['id']}"), *GONE)
    refused(go(desk.as_(idle), order, "wip"), *GONE)
    mine = desk.as_(searcher)
    refusals: tuple[tuple[str, dict[str, Any] | None], ...] = (
        (f"{ORDERS}/{order['id']}/cancel", {**seen(order), "reason": "Mine to drop"}),
        (f"{ORDERS}/{order['id']}/change", {**seen(order), "property_city": "Troy"}),
        (f"{ORDERS}/{order['id']}/stages/assign-all", {}),
        (f"{ORDERS}/{order['id']}/stages/rts/unassign", None),
        ("/api/assignment/replace", None),
        (f"{ORDERS}/add", {**desk.ids, **ADDRESS}),
        (f"{ORDERS}/{order['id']}/costs/add", {"description": "Copy", "amount": "5.00"}),
    )
    for path, body in refusals:
        refused(mine.post(path, json=body), *DENIED)
    refused(place(mine, order, "search", searcher), *DENIED)
    for path in (EXCEPTIONS, "/api/assignment/capacity"):
        refused(mine.get(path), *DENIED)
    refused(go(mine, order, "hold", "Waiting on the county"), 403, "orders.not_your_stage")
    refused(go(mine, order, "search_qc"), 409, "orders.move_not_allowed")
    assert fetch(mine, order)["fee"] is None
    lead = desk.as_(desk.lead)
    refused(lead.post(f"{ORDERS}/add", json={**desk.ids, **ADDRESS}), *DENIED)
    refused(
        lead.post(
            "/api/assignment/rules/preview",
            json={"rule": {"name": "x", "kind": "block", "stage": "search"}},
        ),
        *DENIED,
    )

    refused(
        place(lead, order, "search", desk.crew["quin"], "reassign"), 403, "permissions.hard_block"
    )
    refused(place(lead, order, "rts", desk.crew["sam"], "reassign"), 403, "permissions.hard_block")


def test_assigning_a_stage_someone_already_took_is_answered_409(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    lead = desk.as_(desk.lead)
    taker = other_in(desk, order, "search", "sam", "sue")
    refused(place(lead, order, "search", taker), 409, "assignment.already_placed")
    assert (
        by_stage(fetch(lead, order))["search"]["assignee_id"]
        == by_stage(order)["search"]["assignee_id"]
    )
    ok(lead.post(stage_path(order, "search", "unassign")))
    refused(lead.post(stage_path(order, "search", "unassign")), 409, "assignment.not_placed")
    refused(place(lead, order, "search", taker, "reassign"), 409, "assignment.not_placed")
    placed = ok(place(lead, order, "search", taker))
    assert by_stage(placed)["search"]["assignee_id"] == str(taker.account)
    refused(place(lead, order, "search", taker), 409, "assignment.already_placed")


@pytest.mark.concurrency
async def test_two_leads_assigning_one_waiting_stage_at_once_get_one_placement_and_one_409(
    desk: Desk,
) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    ok(desk.as_(desk.lead).post(stage_path(order, "search", "unassign")))
    sam, sue = desk.crew["sam"], desk.crew["sue"]
    gate = asyncio.Barrier(2)

    def put(who: Someone) -> Step:
        body = StageAssign(staff_member_id=who.member)
        return lambda ctx: service.assign_stage(ctx, UUID(order["id"]), Stage.SEARCH, body)

    outcomes = await asyncio.gather(
        attempt(desk.engine, as_of(desk, desk.lead), gate, put(sam)),
        attempt(desk.engine, as_of(desk, desk.admin), gate, put(sue)),
    )
    assert sorted(outcomes) == ["assignment.already_placed", "done"]
    held = by_stage(fetch(desk.as_(desk.lead), order))["search"]["assignee_id"]
    winner = sam if outcomes[0] == "done" else sue
    assert held == str(winner.account)
    placed = [e for e in fetch(desk.as_(desk.lead), order)["events"] if e["kind"] == "placed"]
    assert [e["data"]["to"] for e in placed] == [None, str(winner.account)]


def test_a_reassign_from_a_holder_who_changed_is_answered_409(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    lead = desk.as_(desk.lead)
    first = desk.holder(order, "search")
    taker = other_in(desk, order, "search", "sam", "sue")
    path = stage_path(order, "search", "reassign")
    seen_first = {"expected_assignee_id": str(first.account)}
    ok(lead.post(path, json={"staff_member_id": str(taker.member), **seen_first}))
    stale = {"staff_member_id": str(first.member), **seen_first}
    refused(lead.post(path, json=stale), 409, "assignment.holder_changed")
    assert by_stage(fetch(lead, order))["search"]["assignee_id"] == str(taker.account)
    fresh = {**stale, "expected_assignee_id": str(taker.account)}
    assert by_stage(ok(lead.post(path, json=fresh)))["search"]["assignee_id"] == str(first.account)


@pytest.mark.concurrency
async def test_two_leads_reassigning_one_placed_stage_at_once_get_one_change_and_one_409(
    desk: Desk,
) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    seen_holder = UUID(by_stage(order)["search"]["assignee_id"])
    taker = other_in(desk, order, "search", "sam", "sue")
    gate = asyncio.Barrier(2)
    body = StageAssign(staff_member_id=taker.member, expected_assignee_id=seen_holder)

    def put() -> Step:
        return lambda ctx: service.reassign_stage(ctx, UUID(order["id"]), Stage.SEARCH, body)

    outcomes = await asyncio.gather(
        attempt(desk.engine, as_of(desk, desk.lead), gate, put()),
        attempt(desk.engine, as_of(desk, desk.admin), gate, put()),
    )
    assert sorted(outcomes) == ["assignment.holder_changed", "done"]
    after = fetch(desk.as_(desk.lead), order)
    assert by_stage(after)["search"]["assignee_id"] == str(taker.account)
    manual = [
        e for e in after["events"] if e["kind"] == "placed" and e["data"]["source"] == "manual"
    ]
    assert [(e["data"]["from"], e["data"]["to"]) for e in manual] == [
        (str(seen_holder), str(taker.account))
    ]


@pytest.mark.concurrency
async def test_a_cancel_and_a_move_at_the_same_moment_leave_one_winner(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    gate = asyncio.Barrier(2)
    order_id = UUID(order["id"])
    moving = OrderMove(to="wip", expected_status="search", lock_version=0)
    cancelling = OrderCancel(expected_status="search", lock_version=0, reason="Duplicate")
    outcomes = await asyncio.gather(
        attempt(
            desk.engine,
            as_of(desk, desk.holder(order, "search")),
            gate,
            lambda ctx: service.move_order(ctx, order_id, moving),
        ),
        attempt(
            desk.engine,
            as_of(desk, desk.admin),
            gate,
            lambda ctx: service.cancel_order(ctx, order_id, cancelling),
        ),
    )
    assert sorted(outcomes) == ["done", "orders.status_changed"]
    after = fetch(desk.as_(desk.admin), order)
    assert after["status"] == ("wip" if outcomes[0] == "done" else "canceled")
    assert after["lock_version"] == 1
    assert len([e for e in after["events"] if e["kind"] in ("moved", "cancelled")]) == 1


def test_a_closed_order_refuses_every_placement_change(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    gone = ok(admin.post(f"{ORDERS}/{order['id']}/cancel", json={**seen(order), "reason": "Dup"}))
    lead = desk.as_(desk.lead)
    for stage in ("typing", "rts"):
        refused(lead.post(stage_path(gone, stage, "unassign")), *LOCKED)
    refused(place(lead, gone, "typing", desk.crew["sam"], "reassign"), *LOCKED)
    refused(lead.post(f"{ORDERS}/{order['id']}/stages/assign-all/preview"), *LOCKED)
    refused(lead.post(f"{ORDERS}/{order['id']}/stages/assign-all", json={}), *LOCKED)
    refused(
        lead.post(f"{ORDERS}/{order['id']}/change", json={**seen(gone), "property_city": "Troy"}),
        *LOCKED,
    )
    checker = desk.as_(desk.holder(order, "search_qc"))
    refused(rate(checker, gone, "search"), *LOCKED)
    after = fetch(admin, gone)
    assert [s["assignee_id"] for s in after["stages"]] == [s["assignee_id"] for s in gone["stages"]]
    assert [e["kind"] for e in after["events"]] == ["created", "cancelled"]


def test_running_a_step_twice_changes_nothing_the_second_time(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    searcher = desk.as_(desk.holder(order, "search"))
    once = moved(searcher, order, "wip")
    refused(go(searcher, order, "wip"), 409, "orders.status_changed")
    lead = desk.as_(desk.lead)
    ok(lead.post(stage_path(once, "rts", "unassign")))
    first = ok(lead.post(f"{ORDERS}/{order['id']}/stages/assign-all", json={}))
    assert [p["stage"] for p in first["picks"]] == ["rts"]
    again = ok(lead.post(f"{ORDERS}/{order['id']}/stages/assign-all", json={}))
    assert (again["picks"], again["left"]) == ([], [])
    assert again["order"]["stages"] == first["order"]["stages"]
    refused(
        lead.post(
            f"{ORDERS}/{order['id']}/stages/rts/assign",
            json={"staff_member_id": str(desk.crew["rita"].member)},
        ),
        409,
        "assignment.already_placed",
    )
    rerun = ok(lead.post("/api/assignment/replace"))
    assert rerun == {"placed": 0, "replaced": 0, "cleared": 0, "kept": 0, "carried": 0}
    body = {**seen(first["order"]), "reason": "Client withdrew"}
    gone = ok(admin.post(f"{ORDERS}/{order['id']}/cancel", json=body))
    refused(admin.post(f"{ORDERS}/{order['id']}/cancel", json=body), 409, "orders.status_changed")
    refused(admin.post(f"{ORDERS}/{order['id']}/cancel", json={**body, **seen(gone)}), *LOCKED)
    events = [e["kind"] for e in fetch(admin, gone)["events"]]
    assert (events.count("moved"), events.count("cancelled"), events.count("placed")) == (1, 1, 2)


def test_the_fee_takes_the_rate_card_of_the_clients_day_across_a_month_boundary(
    desk: Desk,
) -> None:
    admin = desk.as_(desk.admin)
    first = first_of_last_month()
    ok(
        admin.post(
            "/api/rate-cards/add",
            json={
                **desk.ids,
                "effective_from": first.isoformat(),
                "amount": "45.55",
                "priority_surcharge": "4.45",
                "rush_surcharge": "0.01",
            },
        ),
        201,
    )
    eve = first - timedelta(days=1)
    late = add(admin, desk.ids, received_at=at_ny(eve, 23, 30))
    early = add(admin, desk.ids, received_at=at_ny(first, 0, 30), tier="rush")
    priority = add(admin, desk.ids, received_at=at_ny(first, 0, 30), tier="priority")
    assert (late["fee"], early["fee"], priority["fee"]) == ("30.00", "45.56", "50.00")
    assert (
        early["fee_breakdown"].items()
        >= {"base": "45.55", "surcharge": "0.01", "total": "45.56"}.items()
    )
    assert datetime.fromisoformat(late["received_at"]).astimezone(IST).date() == first
    preview = ok(
        admin.post(
            f"{ORDERS}/preview", json={**desk.ids, **ADDRESS, "received_at": at_ny(eve, 23, 30)}
        )
    )
    assert preview["pricing"]["fee"] == "30.00"
    assert (preview["client_zone"], preview["staff_zone"]) == ("America/New_York", "Asia/Kolkata")
    due_client = datetime.fromisoformat(preview["due_client"])
    due_staff = datetime.fromisoformat(preview["due_staff"])
    assert due_client == due_staff == datetime.fromisoformat(preview["due_at"])
    assert (due_client.utcoffset(), due_staff.utcoffset()) == (
        due_client.astimezone(NEW_YORK).utcoffset(),
        timedelta(hours=5, minutes=30),
    )
    assert due_client.date() == first
    lead = desk.as_(desk.lead)
    assert fetch(lead, late)["fee"] is None
    for amount in ("10.005", "-1.00", 10.5, "1e3"):
        refused(
            admin.post(
                f"{ORDERS}/{late['id']}/costs/add", json={"description": "Copy", "amount": amount}
            ),
            422,
            "invalid",
        )
    ok(
        admin.post(
            f"{ORDERS}/{late['id']}/costs/add", json={"description": "Copy", "amount": "0.10"}
        ),
        201,
    )
    ok(
        admin.post(
            f"{ORDERS}/{late['id']}/costs/add", json={"description": "Copy", "amount": "0.20"}
        ),
        201,
    )
    assert [c["amount"] for c in fetch(admin, late)["costs"]] == ["0.20", "0.10"]


def test_a_business_hours_deadline_crosses_the_weekend_the_clock_change_and_the_month(
    desk: Desk,
) -> None:
    admin = desk.as_(desk.admin)
    ok(admin.post("/api/sla/settings/change", json={"clock_mode": "business_hours"}))
    rule = next(
        r
        for r in ok(admin.get("/api/promise-rules"))
        if (r["client_id"], r["product_id"]) == (desk.ids["client_id"], desk.ids["product_id"])
    )
    ok(admin.post(f"/api/promise-rules/{rule['id']}/change", json={"promise_hours": 4}))
    friday = datetime(2026, 10, 30, 17, 0, tzinfo=NEW_YORK)
    order = add(admin, desk.ids, received_at=friday.isoformat())
    assert order["due_at"] == "2026-11-02T17:00:00Z"
    due = datetime.fromisoformat(order["due_at"])
    assert due.astimezone(NEW_YORK).isoformat() == "2026-11-02T12:00:00-05:00"
    assert due.astimezone(IST).isoformat() == "2026-11-02T22:30:00+05:30"
    assert order["fee_breakdown"]["clock"] == "business_hours"


async def test_ratings_fall_in_the_staff_zones_month_and_average_from_exact_sums(
    desk: Desk, owner: Engine
) -> None:
    admin = desk.as_(desk.admin)
    scores = ((5, 5, 4), (5, 5, 4), (4, 4, 4))
    rated: list[str] = []
    for accuracy, completeness, form in scores:
        order = add(admin, desk.ids)
        order = moved(desk.as_(desk.lead), moved(desk.as_(desk.lead), order, "wip"), "search_qc")
        given = ok(
            rate(
                desk.as_(desk.holder(order, "search_qc")),
                order,
                "search",
                accuracy=accuracy,
                completeness=completeness,
                format=form,
            )
        )
        rated.append(given["id"])
    assert ok(desk.as_(desk.lead).get(f"{ORDERS}/{order['id']}/ratings"))[0]["overall"] == "4.00"
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(desk.tenant)})
        db.execute(
            text("UPDATE order_ratings SET rated_at = :at WHERE id = ANY(CAST(:ids AS uuid[]))"),
            {"at": datetime(2026, 10, 31, 20, 0, tzinfo=UTC), "ids": rated},
        )
    lead = desk.as_(desk.lead)
    november = ok(
        lead.get("/api/quality/departments", params={"since": "2026-11-01", "until": "2026-11-30"})
    )
    october = ok(
        lead.get("/api/quality/departments", params={"since": "2026-10-01", "until": "2026-10-31"})
    )
    assert october == []
    assert [(d["department"], d["count"], d["overall"], d["accuracy"]) for d in november] == [
        ("search", 3, "4.44", "4.67")
    ]


def test_a_role_from_the_new_catalogue_works_through_the_legacy_capabilities(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher, checker = desk.holder(order, "search"), desk.holder(order, "search_qc")
    processor = capabilities_from(TEMPLATES["processor"].grants)
    assert {"orders.view", "orders.move.own", "quality.rate.own", "assign.own"} <= processor
    assert not {"orders.view.all", "orders.move", "assign.view", "pricing"} & processor
    worker = Acting(desk.served, desk.tenant, Someone(searcher.account, searcher.member, processor))
    assert [o["id"] for o in ok(worker.get(ORDERS))] == [order["id"]]
    assert (order["number"], "search") in [
        (i["number"], i["stage"]) for i in ok(worker.get(WORK))["items"]
    ]
    order = moved(worker, moved(worker, order, "wip"), "search_qc")
    refused(
        worker.post(f"{ORDERS}/{order['id']}/cancel", json={**seen(order), "reason": "x"}), *DENIED
    )
    qc = Acting(desk.served, desk.tenant, Someone(checker.account, checker.member, processor))
    ok(rate(qc, order, "search"))
    order = moved(qc, order, "typing")
    lead = capabilities_from(TEMPLATES["lead"].grants)
    assert {
        "orders.view.all",
        "orders.move",
        "orders.cancel",
        "assign.manage",
        "assign.view",
    } <= lead
    boss = Acting(desk.served, desk.tenant, Someone(desk.lead.account, desk.lead.member, lead))
    other = add(desk.as_(desk.admin), desk.ids)
    assert {o["id"] for o in ok(boss.get(ORDERS))} == {order["id"], other["id"]}
    ok(boss.post(stage_path(other, "rts", "unassign")))
    assert ok(boss.get(EXCEPTIONS))["total"] == 1
    refused(boss.post(f"{ORDERS}/add", json={**desk.ids, **ADDRESS}), *DENIED)
    old_names = Acting(
        desk.served,
        desk.tenant,
        Someone(desk.lead.account, desk.lead.member, frozenset({"orders.view", "orders.view.all"})),
    )
    assert {o["id"] for o in ok(old_names.get(ORDERS))} == {order["id"], other["id"]}
    own_only = Acting(
        desk.served,
        desk.tenant,
        Someone(desk.lead.account, desk.lead.member, frozenset({"orders.view"})),
    )
    assert ok(own_only.get(ORDERS)) == []


def test_a_rule_dry_run_refuses_what_saving_the_rule_would_refuse(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    add(admin, desk.ids)
    sam = str(desk.crew["sam"].member)
    for rule, code in (
        ({"kind": "cover", "client_id": NOBODY, "person_ids": [sam]}, "clients.client_not_found"),
        ({"kind": "cover", "product_id": NOBODY, "person_ids": [sam]}, "clients.product_not_found"),
        ({"kind": "block", "county_id": NOBODY}, "counties.not_found"),
        ({"kind": "cover", "stage": "search", "person_ids": [NOBODY]}, "staff.not_found"),
    ):
        drafted = {"name": "Check", **rule}
        refused(admin.post("/api/assignment/rules/preview", json={"rule": drafted}), 404, code)
        refused(admin.post("/api/assignment/rules/add", json=drafted), 404, code)
    made = ok(
        admin.post(
            "/api/assignment/rules/add",
            json={
                "name": "Sam on searches",
                "kind": "cover",
                "stage": "search",
                "person_ids": [sam],
            },
        ),
        201,
    )
    for change, code in (
        ({"client_id": NOBODY}, "clients.client_not_found"),
        ({"person_ids": [NOBODY]}, "staff.not_found"),
    ):
        draft = {"rule_id": made["id"], "change": change}
        refused(admin.post("/api/assignment/rules/preview", json=draft), 404, code)
        refused(admin.post(f"/api/assignment/rules/{made['id']}/change", json=change), 404, code)


def test_a_held_order_keeps_its_queue_entry_and_only_a_lead_clears_it(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = desk.holder(order, "search")
    lead = desk.as_(desk.lead)
    for status in ("hold", "doc_req", "fee_approval", "eff_date", "clarification"):
        refused(go(lead, order, status, " "), 422, "orders.reason_required")
    held = moved(lead, order, "clarification", "Which parcel?")
    assert (held["number"], "search") in queue(desk, searcher)
    work = ok(desk.as_(searcher).get(WORK))
    assert [i["order_status"] for i in work["items"] if i["number"] == held["number"]] == [
        "clarification"
    ]
    refused(go(desk.as_(searcher), held, "search"), 409, "orders.waiting_on_status")
    refused(go(lead, held, "wip"), 409, "orders.move_not_allowed")
    refused(go(lead, held, "canceled", "x"), 422, "orders.use_cancel")
    back = moved(lead, held, "search")
    assert (back["status"], back["paused_at"], back["resume_status"]) == ("search", None, None)
    refused(go(lead, back, "search"), 422, "orders.same_status")


def test_an_order_on_an_issued_invoice_stays_as_billed(desk: Desk) -> None:
    http = acts(desk.served, desk.tenant, *desk.admin.capabilities, who=desk.admin.account)
    order = deliver(http, desk.ids)
    billed = issue(http, draft(http, desk.ids))
    admin = desk.as_(desk.admin)
    reopen = {**seen(order), "reason": "Client found a missing lien", "to": "typing"}
    refused(admin.post(f"{ORDERS}/{order['id']}/reopen", json=reopen), 409, "orders.invoiced")
    body = {**seen(order), "reason": "Duplicate"}
    refused(admin.post(f"{ORDERS}/{order['id']}/cancel", json=body), *LOCKED)
    refused(
        admin.post(f"{ORDERS}/{order['id']}/change", json={**seen(order), "property_city": "Troy"}),
        *LOCKED,
    )
    refused(go(admin, order, "rts"), *LOCKED)
    for verb in ("assign-all", "assign-all/preview"):
        refused(admin.post(f"{ORDERS}/{order['id']}/stages/{verb}", json={}), *LOCKED)
    after = fetch(admin, order)
    assert (after["status"], after["fee"], after["delivered_at"], after["lock_version"]) == (
        "sent",
        order["fee"],
        order["delivered_at"],
        order["lock_version"],
    )
    invoice = ok(admin.get(f"/api/invoices/{billed['id']}"))
    assert invoice["total"] == billed["total"] == order["fee"]
