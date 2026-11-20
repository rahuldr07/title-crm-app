from typing import Any

from tests.assignment.conftest import base, by_stage, crew, served
from tests.assignment.test_placement import off_roster
from tests.conftest import run_jobs
from tests.flows.production import (
    CAPACITY,
    DENIED,
    Desk,
    add,
    desk,
    fetch,
    ok,
    queue,
    refused,
    staff_today,
)

__all__ = ["base", "crew", "desk", "served"]


def people(desk: Desk) -> dict[str, dict[str, object]]:
    return {p["name"]: p for p in ok(desk.as_(desk.lead).get(CAPACITY))["people"]}


async def test_leave_and_the_roster_decide_who_gets_work(desk: Desk, jobs: None) -> None:
    admin = desk.as_(desk.admin)
    made = [add(admin, desk.ids) for _ in range(2)]
    sam, rita = desk.crew["sam"], desk.crew["rita"]
    assert queue(desk, sam)

    await off_roster(desk.engine, desk.tenant, desk.admin, rita)
    shown = people(desk)
    assert (shown["Rita"]["available"], shown["Rita"]["away"]) == (False, "off_roster")
    assert (shown["Sam"]["available"], shown["Sam"]["away"]) == (True, None)

    admin = desk.as_(desk.admin)
    kinds = ok(admin.post("/api/leave/types/install-defaults"), 201)
    paid = next(k["id"] for k in kinds if k["code"] == "casual")
    today = staff_today().isoformat()
    asking = desk.as_(sam)
    asked = ok(
        asking.post(
            "/api/leave/requests/add",
            json={"leave_type_id": paid, "starts_on": today, "ends_on": today, "reason": "Wedding"},
        ),
        201,
    )
    decide = f"/api/leave/requests/{asked['id']}/decide"
    refused(asking.post(decide, json={"decision": "approved"}), *DENIED)
    ok(desk.as_(desk.admin).post(decide, json={"decision": "approved"}), 204)
    await run_jobs(desk.engine)

    assert queue(desk, sam) == []
    shown = people(desk)
    assert (shown["Sam"]["available"], shown["Sam"]["away"], shown["Sam"]["load"]) == (
        False,
        "leave",
        0,
    )
    admin = desk.as_(desk.admin)
    handed: list[dict[str, Any]] = []
    for order in made:
        current = fetch(admin, order)
        held = {row["assignee_id"] for row in current["stages"]}
        assert str(sam.account) not in held
        assert None not in held
        handed += [
            e["data"]
            for e in current["events"]
            if e["kind"] == "placed" and e["data"]["from"] == str(sam.account)
        ]
    assert handed
    assert {(m["source"], m["because"][0]) for m in handed} == {
        ("replaced", "assignment.unavailable")
    }
    fresh = add(admin, desk.ids)
    taken = {row["assignee_id"] for row in by_stage(fresh).values()}
    assert not taken & {str(sam.account), str(rita.account)}
    assert None not in taken
