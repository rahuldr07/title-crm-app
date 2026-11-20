from typing import Any

from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import Desk, add, desk, fetch, go, moved, ok, rate, refused
from tests.flows.test_order_charges import COPY, charge
from tests.flows.test_order_waits import DOCS, at_typing
from tests.flows.test_orders_staff_follow import note, staff, stranger
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]
WAITS = {"hold", "doc_req", "clarification", "eff_date", "fee_approval"}


def rows(http: Any, **wanted: str) -> dict[str, dict[str, Any]]:
    return {o["id"]: o for o in ok(http.get(ORDERS, params=wanted))}


def test_every_account_id_on_the_page_carries_a_name(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = desk.holder(order, "search")
    mine = desk.as_(searcher)
    ok(note(staff(desk, searcher), order, "Prior policy is in the portal"), 201)
    order = moved(mine, moved(mine, order, "wip"), "search_qc")
    checker = desk.as_(desk.holder(order, "search_qc"))
    rated = ok(rate(checker, order, "search", note="Clean"))

    page = fetch(mine, order)
    search, qc = by_stage(page)["search"], by_stage(page)["search_qc"]
    sathya = search["assignee_name"]
    assert sathya
    assert search["finished_by_name"] == sathya
    assert (rated["rated_name"], rated["rater_name"]) == (sathya, qc["assignee_name"])
    assert all(e["actor_name"] for e in page["events"] if e["actor_id"])
    assert [n["author_name"] for n in page["notes"]] == [sathya]


def test_activity_holds_notes_and_charges_the_event_list_leaves_out(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = desk.holder(order, "search")
    ok(note(staff(desk, holder), order, "Called the county"), 201)
    made = ok(charge(staff(desk, holder), order, COPY), 201)
    page = fetch(staff(desk, holder), order)
    name = by_stage(page)["search"]["assignee_name"]
    kinds = [a["kind"] for a in page["activity"]]
    assert kinds[0] == "created"
    assert {"note_added", "charge_recorded"} <= set(kinds)
    recorded = next(a for a in page["activity"] if a["kind"] == "charge_recorded")
    assert (recorded["data"]["cost_id"], recorded["data"]["amount"]) == (made["id"], "4.50")
    assert recorded["actor_name"] == name
    assert not {"note_added", "charge_recorded"} & {e["kind"] for e in page["events"]}


def test_the_list_names_the_holder_and_counts_charges(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = desk.holder(order, "search")
    ok(charge(staff(desk, holder), order, COPY), 201)
    row = rows(desk.as_(desk.admin))[order["id"]]
    assert (row["holder_id"], row["holder_name"]) == (
        str(holder.account),
        by_stage(row)["search"]["assignee_name"],
    )
    assert row["holder_state"] in {"working", "idle", "waiting", "done", "off", "leave"}
    assert (row["charge_count"], row["sent_back"]) == (1, False)


def test_the_list_filters_waiting_and_what_is_mine(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order, other = add(admin, desk.ids), add(admin, desk.ids)
    holder = desk.holder(order, "search")
    mine = desk.as_(holder)
    docs = moved(mine, order, "doc_req", DOCS)
    assert set(rows(admin, waiting="true")) & {order["id"], other["id"]} == {order["id"]}
    assert order["id"] not in rows(admin, waiting="false")
    assert other["id"] in rows(admin, waiting="false")

    now = rows(mine, mine="now")
    assert order["id"] in now
    later = desk.as_(desk.holder(order, "typing"))
    assert order["id"] in rows(later, mine="later")
    assert order["id"] not in rows(later, mine="now")

    back = moved(mine, docs, "search", note="Client sent it")
    moved(mine, moved(mine, back, "wip"), "search_qc")
    assert order["id"] in rows(mine, mine="finished")
    assert order["id"] not in rows(mine, mine="now")


def test_a_send_back_shows_on_the_row(desk: Desk) -> None:
    order = at_typing(desk)
    typist = desk.as_(desk.holder(order, "typing"))
    order = moved(typist, order, "typing_qc")
    checker = desk.as_(desk.holder(order, "typing_qc"))
    order = moved(checker, order, "typing", "Vesting deed date, page 2")
    assert rows(desk.as_(desk.admin))[order["id"]]["sent_back"] is True
    lead = desk.as_(desk.lead)
    order = moved(lead, moved(lead, order, "hold", "County is closed"), "typing")
    assert rows(desk.as_(desk.admin))[order["id"]]["sent_back"] is True
    order = moved(typist, order, "typing_qc")
    assert rows(desk.as_(desk.admin))[order["id"]]["sent_back"] is False


def test_the_viewer_block_follows_the_rules_for_each_person(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    holder = desk.holder(order, "search")
    viewer = fetch(staff(desk, holder), order)["viewer"]
    codes = [t["code"] for t in viewer["targets"]]
    assert codes[0] == "wip"
    assert set(codes[1:]) == WAITS
    assert all(t["needs_reason"] for t in viewer["targets"] if t["kind"] == "exception")
    assert (viewer["may_start"], viewer["may_note"], viewer["may_add_charge"]) == (
        True,
        True,
        True,
    )
    assert viewer["may_rate"] is False
    assert set(viewer["refusals"]) == {"rate"}

    other = fetch(staff(desk, stranger(desk, order, "search")), order)["viewer"]
    assert (other["targets"], other["may_start"], other["may_add_charge"]) == ([], False, False)
    assert {"move", "start", "add_charge"} <= set(other["refusals"])


def test_a_typing_qc_holder_is_offered_the_send_back_with_a_reason(desk: Desk) -> None:
    order = at_typing(desk)
    order = moved(desk.as_(desk.holder(order, "typing")), order, "typing_qc")
    viewer = fetch(desk.as_(desk.holder(order, "typing_qc")), order)["viewer"]
    targets = {t["code"]: t for t in viewer["targets"]}
    assert targets["typing"]["needs_reason"] is True
    assert (targets["rts"]["needs_reason"], targets["rts"]["needs_rating"]) == (False, True)
    assert targets["typing"]["needs_rating"] is False
    assert "hold" not in targets


def test_rate_and_pass_is_one_move(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    searcher = desk.as_(desk.holder(order, "search"))
    order = moved(searcher, moved(searcher, order, "wip"), "search_qc")
    checker = desk.as_(desk.holder(order, "search_qc"))
    refused(go(checker, order, "typing"), 409, "quality.rating_required")
    refused(go(searcher, order, "hold", "x", rating={"score": 5}), 403, "orders.not_your_stage")
    passed = moved(checker, order, "typing", rating={"score": 2, "note": "Wrong APN, page 1"})
    assert passed["status"] == "typing"
    [rating] = ok(checker.get(f"{ORDERS}/{order['id']}/ratings"))
    assert (rating["stage"], rating["score"], rating["defect"]) == ("search", 2, True)


def test_the_dashboard_counts_waiting_orders(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    docs = moved(desk.as_(desk.holder(order, "search")), order, "doc_req", DOCS)
    waiting = ok(admin.get("/api/dashboard"))["waiting"]
    assert waiting["count"] >= 1
    assert waiting["oldest_started_at"] <= docs["waiting"]["started_at"]
