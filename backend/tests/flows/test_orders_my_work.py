from datetime import timedelta

from tests.assignment.conftest import base, crew, served
from tests.assignment.test_placement import off_roster
from tests.flows.production import (
    DENIED,
    WORK,
    Desk,
    add,
    desk,
    moved,
    ok,
    planned_on,
    queue,
    refused,
    seen,
    staff_today,
)
from tests.orders.test_orders import ORDERS

__all__ = ["base", "crew", "desk", "served"]


async def test_my_work_lists_todays_stages_by_checkpoint_and_follows_each_order(
    desk: Desk,
) -> None:
    await off_roster(desk.engine, desk.tenant, desk.admin, desk.crew["rita"])
    admin = desk.as_(desk.admin)
    standard = add(admin, desk.ids)
    rush = add(admin, desk.ids, tier="rush")
    worker = next(
        p
        for p in desk.crew.people.values()
        if {n for n, _ in queue(desk, p)} == {standard["number"], rush["number"]}
    )
    mine = queue(desk, worker)
    assert [n for n, _ in mine] == [rush["number"], standard["number"]]
    work = ok(desk.as_(worker).get(WORK))
    assert (work["staff_member_id"], work["target"], work["day"]) == (
        str(worker.member),
        10,
        staff_today().isoformat(),
    )
    other = next(p for p in desk.crew.people.values() if p != worker)
    refused(desk.as_(worker).get(WORK, params={"staff_member_id": str(other.member)}), *DENIED)
    seen_by_lead = ok(desk.as_(desk.lead).get(WORK, params={"staff_member_id": str(worker.member)}))
    assert [(i["number"], i["stage"]) for i in seen_by_lead["items"]] == mine

    searcher = desk.holder(rush, "search")
    lead = desk.as_(desk.lead)
    rush = moved(lead, moved(lead, rush, "wip"), "search_qc")
    assert (rush["number"], "search") not in queue(desk, searcher)
    await planned_on(desk, rush, staff_today() - timedelta(days=1))
    lead = desk.as_(desk.lead)
    rush = moved(lead, rush, "search", "The search missed a judgment")
    assert (rush["number"], "search") in queue(desk, searcher)

    admin = desk.as_(desk.admin)
    gone = ok(
        admin.post(
            f"{ORDERS}/{standard['id']}/cancel", json={**seen(standard), "reason": "Duplicate"}
        )
    )
    assert gone["status"] == "canceled"
    assert all(n != standard["number"] for n, _ in queue(desk, worker))
    assert all(
        n != standard["number"] for p in desk.crew.people.values() for n, _ in queue(desk, p)
    )
