from datetime import datetime

from tests.assignment.conftest import base, by_stage, crew, served
from tests.flows.production import (
    Desk,
    add,
    desk,
    fetch,
    go,
    hours_ago,
    moved,
    ok,
    refused,
)

__all__ = ["base", "crew", "desk", "served"]


def holders(order: dict[str, object]) -> dict[str, object]:
    return {stage: row["assignee_id"] for stage, row in by_stage(order).items()}


def late_count(desk: Desk) -> tuple[int, int]:
    lead = desk.as_(desk.lead)
    return ok(lead.get("/api/badges"))["past_due"], ok(lead.get("/api/dashboard"))["past_due"]


def test_a_hold_pauses_the_clock_keeps_the_holders_and_resumes_where_it_left(
    desk: Desk,
) -> None:
    order = add(desk.as_(desk.admin), desk.ids, received_at=hours_ago(30))
    assert order["standing"] == "late"
    assert late_count(desk) == (1, 1)
    searcher = desk.as_(desk.holder(order, "search"))
    order = moved(searcher, order, "wip")
    lead = desk.as_(desk.lead)
    refused(go(lead, order, "hold"), 422, "orders.reason_required")
    refused(go(searcher, order, "hold", "Waiting on the county"), 403, "orders.not_your_stage")

    held = moved(lead, order, "hold", "Waiting on the county", note="Called the clerk twice")
    assert (held["status"], held["resume_status"], held["standing"]) == ("hold", "wip", "paused")
    assert held["paused_at"] is not None
    assert held["sla_standing"] == "paused"
    assert holders(held) == holders(order)
    assert late_count(desk) == (0, 0)
    searcher = desk.as_(desk.holder(order, "search"))
    waiting = refused(go(searcher, held, "wip"), 409, "orders.waiting_on_status")
    assert waiting["detail"] == (
        f"{held['number']} is on Hold, so WIP waits until a lead or an admin takes it off Hold."
    )

    lead = desk.as_(desk.lead)
    fee = moved(lead, held, "fee_approval", "Client must approve the extra search fee")
    assert (fee["paused_at"], fee["resume_status"]) == (held["paused_at"], "wip")
    refused(go(lead, fee, "typing"), 409, "orders.move_not_allowed")

    back = moved(lead, fee, "wip")
    assert (back["status"], back["resume_status"], back["paused_at"]) == ("wip", None, None)
    assert back["standing"] == "late"
    assert datetime.fromisoformat(back["due_at"]) > datetime.fromisoformat(held["due_at"])
    resumed = [e for e in fetch(lead, back)["events"] if e["kind"] == "moved"][-1]
    assert (resumed["from_status_code"], resumed["to_status_code"]) == ("fee_approval", "wip")
    was = datetime.fromisoformat(resumed["data"]["due_at_was"])
    assert was == datetime.fromisoformat(order["due_at"])
    assert resumed["data"]["clock"] == "always"
    assert late_count(desk) == (1, 1)
    reasons = [(e["to_status_code"], e["reason"], e["note"]) for e in fetch(lead, back)["events"]]
    assert ("hold", "Waiting on the county", "Called the clerk twice") in reasons

    searcher = desk.as_(desk.holder(order, "search"))
    onward = moved(searcher, back, "search_qc")
    assert by_stage(onward)["search"]["status"] == "finished"
    refused(go(desk.as_(desk.lead), back, "hold", "Again"), 409, "orders.status_changed")
