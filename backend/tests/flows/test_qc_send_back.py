from typing import Any

from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import WORK, Desk, add, desk, go, moved, ok, queue, rate, refused

__all__ = ["base", "crew", "desk", "served"]
WRONG = "Vesting deed date, page 2"
ONE: dict[str, Any] = {"accuracy": None, "completeness": None, "format": None}


def test_typing_qc_sends_typing_back_with_a_reason_and_typing_reopens(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    holders = {s: desk.holder(order, s) for s in ("search", "search_qc", "typing", "typing_qc")}
    searcher = desk.as_(holders["search"])
    order = moved(searcher, moved(searcher, order, "wip"), "search_qc")
    checker = desk.as_(holders["search_qc"])
    ok(rate(checker, order, "search"))
    order = moved(checker, order, "typing")
    typist = desk.as_(holders["typing"])
    order = moved(typist, order, "typing_qc")

    typing_checker = desk.as_(holders["typing_qc"])
    blank = refused(go(typing_checker, order, "typing", " "), 422, "orders.reason_required")
    assert blank["detail"] == "Sending work back to Typing needs a reason."
    refused(go(typing_checker, order, "search", WRONG), 403, "orders.not_your_stage")
    refused(go(typist, order, "typing", WRONG), 403, "orders.not_your_stage")

    typed_at = by_stage(order)["typing"]["started_at"]
    order = moved(typing_checker, order, "typing", WRONG)
    rows = by_stage(order)
    assert order["status"] == "typing"
    assert (rows["typing"]["status"], rows["typing"]["finished_by_id"]) == ("in_progress", None)
    assert rows["typing"]["assignee_id"] == str(holders["typing"].account)
    assert rows["typing_qc"]["status"] == "assigned"
    assert rows["typing_qc"]["assignee_id"] == str(holders["typing_qc"].account)
    assert rows["typing"]["started_at"] not in (None, typed_at)
    planned = rows["typing_qc"]["planned_on"]
    checking = ok(desk.as_(holders["typing_qc"]).get(WORK, params={"day": planned}))["items"]
    assert [
        i["status"] for i in checking if (i["number"], i["stage"]) == (order["number"], "typing_qc")
    ] == ["assigned"]
    assert rows["search"]["status"] == "finished"
    assert (order["number"], "typing") in queue(desk, holders["typing"])


def test_a_defect_passes_only_with_what_was_wrong(desk: Desk) -> None:
    admin = desk.as_(desk.admin)
    order = add(admin, desk.ids)
    searcher = desk.as_(desk.holder(order, "search"))
    order = moved(searcher, moved(searcher, order, "wip"), "search_qc")
    checker = desk.as_(desk.holder(order, "search_qc"))
    plain = {**ONE, "score": 2}
    blank = refused(rate(checker, order, "search", **plain), 422, "quality.defect_needs_note")
    assert blank["detail"] == (
        "Say what was wrong, with the field and the page, before you pass a defect."
    )
    refused(rate(checker, order, "search", **plain, note="  "), 422, "quality.defect_needs_note")
    scored = ok(rate(checker, order, "search", **plain, note=WRONG))
    assert (scored["score"], scored["defect"], scored["note"]) == (2, True, WRONG)
    assert ok(rate(checker, order, "search", **ONE, score=5))["defect"] is False
