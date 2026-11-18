from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select

from tests.assignment.conftest import base, crew, served
from tests.flows.production import Desk, add, desk, fetch, go, moved, ok, rate, refused
from tests.orders.test_orders import ORDERS
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.modules.orders.models import OrderWait

__all__ = ["base", "crew", "desk", "served"]
DOCS = "Need the prior policy from the client"


async def waits_of(desk: Desk, order: dict[str, Any]) -> list[OrderWait]:
    async with transaction(desk.engine, company(desk.tenant)) as ctx:
        rows = await ctx.db.scalars(
            select(OrderWait)
            .where(OrderWait.order_id == UUID(order["id"]))
            .order_by(OrderWait.started_at, OrderWait.id)
        )
        return list(rows)


def at_typing(desk: Desk) -> dict[str, Any]:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = desk.as_(desk.holder(order, "search"))
    order = moved(searcher, moved(searcher, order, "wip"), "search_qc")
    checker = desk.as_(desk.holder(order, "search_qc"))
    ok(rate(checker, order, "search"))
    return moved(checker, order, "typing")


async def test_the_search_holder_sets_switches_and_lifts_a_wait(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    sathya = desk.holder(order, "search")
    mine = desk.as_(sathya)
    refused(go(mine, order, "doc_req", " "), 422, "orders.reason_required")

    docs = moved(mine, order, "doc_req", DOCS)
    assert (docs["status"], docs["resume_status"], docs["standing"]) == (
        "doc_req",
        "search",
        "paused",
    )
    waiting = docs["waiting"]
    assert (waiting["status"], waiting["from_status"], waiting["waiting_on"]) == (
        "doc_req",
        "search",
        "client",
    )
    assert (waiting["reason"], waiting["set_by_id"]) == (DOCS, str(sathya.account))
    assert waiting["set_by_name"]

    held = moved(mine, docs, "hold", "Client asked us to hold", note="Call on Monday")
    assert (held["status"], held["resume_status"], held["paused_at"]) == (
        "hold",
        "search",
        docs["paused_at"],
    )
    assert (held["waiting"]["from_status"], held["waiting"]["waiting_on"]) == ("search", "lead")
    rows = await waits_of(desk, order)
    assert [(r.status_code, r.ended_at is None) for r in rows] == [
        ("doc_req", False),
        ("hold", True),
    ]
    assert (rows[0].ended_by_id, rows[0].end_note) == (sathya.account, "Call on Monday")

    back = moved(mine, held, "search", note="Client cleared it")
    assert (back["status"], back["resume_status"], back["paused_at"], back["waiting"]) == (
        "search",
        None,
        None,
        None,
    )
    assert datetime.fromisoformat(back["due_at"]) > datetime.fromisoformat(order["due_at"])
    assert all(r.ended_at is not None for r in await waits_of(desk, order))
    refused(go(mine, held, "search"), 409, "orders.status_changed")
    kinds = [
        (a["kind"], a["data"].get("status"), a["data"].get("resume_status"))
        for a in fetch(mine, order)["activity"]
        if a["kind"].startswith("wait_")
    ]
    assert kinds == [
        ("wait_started", "doc_req", "search"),
        ("wait_ended", "doc_req", "search"),
        ("wait_started", "hold", "search"),
        ("wait_ended", "hold", "search"),
    ]


async def test_a_move_names_who_the_order_waits_on(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    mine = desk.as_(desk.holder(order, "search"))
    county = moved(mine, order, "doc_req", DOCS, waiting_on="county")
    assert county["waiting"]["waiting_on"] == "county"
    refused(go(mine, county, "search", waiting_on="client"), 422, "orders.waiting_on_needs_wait")


def test_typing_has_no_waits_but_a_lead_sets_one_anywhere(desk: Desk) -> None:
    order = at_typing(desk)
    pavan = desk.as_(desk.holder(order, "typing"))
    refused(go(pavan, order, "hold", "Waiting on the county"), 403, "orders.wait_not_at_stage")
    ashok = desk.as_(desk.lead)
    held = moved(ashok, order, "hold", "Waiting on the county")
    assert (held["status"], held["resume_status"], held["waiting"]["waiting_on"]) == (
        "hold",
        "typing",
        "lead",
    )
    stuck = refused(go(pavan, held, "typing"), 409, "orders.waiting_on_status")
    assert stuck["detail"] == (
        f"{held['number']} is on Hold, so Typing waits until a lead or an admin takes it off Hold."
    )
    assert moved(ashok, held, "typing")["waiting"] is None


def test_a_cancel_closes_the_open_wait(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    docs = moved(desk.as_(desk.holder(order, "search")), order, "doc_req", DOCS)
    lead = desk.as_(desk.lead)
    body = {"expected_status": "doc_req", "lock_version": docs["lock_version"], "reason": "Gone"}
    gone = ok(lead.post(f"{ORDERS}/{order['id']}/cancel", json=body))
    assert (gone["status"], gone["waiting"]) == ("canceled", None)
