from datetime import date
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy import Engine, text

from tests.flows.hr import DENIED, HR, OWN, hr_fixture, ok, problem
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.modules.leave import available_on

__all__ = ["hr_fixture"]

D = Decimal
LEAVE = "/api/leave"
OCTOBER = {"first": "2026-10-01", "last": "2026-10-31"}
pytestmark = pytest.mark.usefixtures("jobs")
ADDED = (
    {
        "code": "paid",
        "name": "Paid leave",
        "days_per_year": "12",
        "accrual": "monthly",
        "carry_forward_cap": "9",
    },
    {"code": "comp_off", "name": "Compensatory off", "is_comp_off": True, "expires_after_days": 60},
)


def balance(hr: HR, who: str, code: str) -> dict[str, Any]:
    found = ok(hr.act(who).get(f"{LEAVE}/balances"))
    return next(b for b in found["balances"] if b["code"] == code)


def file(hr: HR, who: str, kind: str, first: str, last: str | None = None, **extra: Any) -> Any:
    body = {"leave_type_id": kind, "starts_on": first, "ends_on": last or first}
    return hr.act(who).post(
        f"{LEAVE}/requests/add", json={**body, "reason": "Family event", **extra}
    )


def preview(hr: HR, who: str, kind: str, first: str, last: str) -> dict[str, Any]:
    body = {"leave_type_id": kind, "starts_on": first, "ends_on": last}
    return ok(hr.act(who).post(f"{LEAVE}/preview", json=body))


def decide(hr: HR, who: str, request: str, decision: str = "approved", **extra: Any) -> Any:
    return hr.act(who).post(
        f"{LEAVE}/requests/{request}/decide", json={"decision": decision, **extra}
    )


async def available(hr: HR, who: str, day: date) -> bool:
    async with transaction(hr.engine, company(hr.tenant), read_only=True) as ctx:
        found = await available_on(ctx, [hr.people[who].member], day)
    return found[hr.people[who].member]


def set_up(hr: HR) -> dict[str, str]:
    admin = hr.act("admin")
    made = ok(admin.post(f"{LEAVE}/types/install-defaults"), 201)
    added = [ok(admin.post(f"{LEAVE}/types/add", json=kind), 201) for kind in ADDED]
    kinds = {t["code"]: t["id"] for t in [*made, *added]}
    policy = ok(admin.get(f"{LEAVE}/policy"))
    stale = admin.post(f"{LEAVE}/policy/change", json={**policy, "version": policy["version"] + 5})
    assert problem(stale) == (409, "leave.policy_stale")
    saved = ok(admin.post(f"{LEAVE}/policy/change", json={**policy, "notice_days": 2}))
    assert (saved["notice_days"], saved["version"]) == (2, policy["version"] + 1)
    shift = {"code": "india", "name": "India", "starts_at": "09:30", "duration_minutes": 540}
    made = ok(admin.post("/api/attendance/shifts/add", json=shift), 201)
    week = {str(day): made["id"] for day in range(1, 6)}
    for who in ("asha", "ben", "lead"):
        pattern = {"staff_member_id": hr.member(who), "days": week}
        ok(admin.post("/api/attendance/roster/pattern", json=pattern), 204)
    hr.clock.set(date(2026, 10, 4), 10)
    ok(hr.act("asha").post("/api/attendance/punch", json={"direction": "in"}), 201)
    hr.clock.set(date(2026, 10, 4), 19)
    ok(hr.act("asha").post("/api/attendance/punch", json={"direction": "out"}), 201)
    return kinds


def file_and_decide(hr: HR, kinds: dict[str, str]) -> str:
    hr.clock.set(date(2026, 10, 5), 10)
    left = D(balance(hr, "asha", "paid")["left"])
    seen = preview(hr, "asha", kinds["paid"], "2026-10-12", "2026-10-14")
    assert (D(seen["days"]), seen["allowed"], D(seen["unpaid_days"])) == (3, True, 0)
    assert D(seen["remaining"]) == left - 3
    paid = ok(file(hr, "asha", kinds["paid"], "2026-10-12", "2026-10-14"), 201)
    assert (paid["status"], D(paid["days"]), paid["can_cancel"], paid["can_decide"]) == (
        "waiting",
        3,
        True,
        False,
    )
    waiting = balance(hr, "asha", "paid")
    assert (D(waiting["pending"]), D(waiting["left"])) == (3, left - 3)
    other = {"staff_member_id": hr.member("asha")}
    assert problem(hr.act("cara").get(f"{LEAVE}/balances", params=other)) == DENIED
    assert problem(decide(hr, "asha", paid["id"])) == DENIED
    assert problem(decide(hr, "other_lead", paid["id"])) == (403, "leave.other_department")
    listed = ok(hr.act("lead").get(f"{LEAVE}/requests"))
    assert [(r["id"], r["can_decide"]) for r in listed] == [(paid["id"], True)]
    ok(decide(hr, "lead", paid["id"]), 204)
    assert problem(decide(hr, "lead", paid["id"], "declined")) == (409, "leave.already_decided")
    own = ok(file(hr, "lead", kinds["paid"], "2026-10-21"), 201)
    assert problem(decide(hr, "lead", own["id"])) == OWN
    ok(decide(hr, "admin", own["id"]), 204)
    half = ok(file(hr, "ben", kinds["paid"], "2026-10-15", half_day="first"), 201)
    ok(decide(hr, "lead", half["id"]), 204)
    turned = ok(file(hr, "ben", kinds["paid"], "2026-10-26"), 201)
    ok(decide(hr, "lead", turned["id"], "declined", note="Month-end close"), 204)
    bens = {r["id"]: r for r in ok(hr.act("ben").get(f"{LEAVE}/requests"))}
    assert (bens[turned["id"]]["status"], bens[turned["id"]]["decision_note"]) == (
        "declined",
        "Month-end close",
    )
    return paid["id"]


def earn_and_spend_a_comp_off(hr: HR, kinds: dict[str, str]) -> None:
    claim = {"work_on": "2026-10-04", "reason": "Sunday filing"}
    comp = ok(hr.act("asha").post(f"{LEAVE}/comp-offs/claim", json=claim), 201)
    assert (comp["kind"], comp["status"]) == ("rest_day", "waiting")
    path = f"{LEAVE}/comp-offs/{comp['id']}/decide"
    refused = hr.act("other_lead").post(path, json={"decision": "approved"})
    assert problem(refused) == (403, "leave.other_department")
    ok(hr.act("lead").post(path, json={"decision": "approved"}), 204)
    assert D(balance(hr, "asha", "comp_off")["left"]) == 1
    spent = ok(file(hr, "asha", kinds["comp_off"], "2026-10-16"), 201)
    ok(decide(hr, "lead", spent["id"]), 204)
    assert D(balance(hr, "asha", "comp_off")["left"]) == 0
    ok(hr.act("asha").post(f"{LEAVE}/requests/{spent['id']}/cancel"), 204)
    assert D(balance(hr, "asha", "comp_off")["left"]) == 1


def go_over_the_balance(hr: HR, kinds: dict[str, str]) -> Decimal:
    left = D(balance(hr, "asha", "casual")["left"])
    over = preview(hr, "asha", kinds["casual"], "2026-10-19", "2026-10-30")
    unpaid = D(over["unpaid_days"])
    assert (D(over["days"]), unpaid) == (10, max(D(0), 10 - left))
    assert unpaid > 0
    long = ok(file(hr, "asha", kinds["casual"], "2026-10-19", "2026-10-30"), 201)
    ok(decide(hr, "lead", long["id"]), 204)
    mine = {r["id"]: r for r in ok(hr.act("asha").get(f"{LEAVE}/requests"))}
    assert D(mine[long["id"]]["unpaid_days"]) == unpaid
    return unpaid


def read_the_days_and_the_calendar(hr: HR, unpaid: Decimal) -> None:
    days = ok(hr.act("asha").get(f"{LEAVE}/days", params=OCTOBER))
    assert [d["day"] for d in days if d["type_name"] == "Paid leave"] == [
        "2026-10-12",
        "2026-10-13",
        "2026-10-14",
    ]
    assert sum(D(d["unpaid"]) for d in days) == unpaid
    one_day = {"first": "2026-10-15", "last": "2026-10-15"}
    team = ok(hr.act("lead").get(f"{LEAVE}/days", params=one_day))
    assert [(d["staff_member_id"], D(d["weight"])) for d in team] == [(hr.member("ben"), D("0.5"))]
    assert ok(hr.act("cara").get(f"{LEAVE}/days", params=OCTOBER)) == []
    week = {"first": "2026-10-12", "last": "2026-10-14"}
    calendar = ok(hr.act("lead").get(f"{LEAVE}/calendar", params=week))
    assert {e["full_name"] for e in calendar["entries"]} == {"Asha Rao"}
    assert ok(hr.act("cara").get(f"{LEAVE}/calendar", params=week))["entries"] == []


async def test_leave_is_filed_decided_by_the_department_lead_and_reaches_availability_and_pay(
    hr: HR, owner: Engine
) -> None:
    kinds = set_up(hr)
    paid = file_and_decide(hr, kinds)
    earn_and_spend_a_comp_off(hr, kinds)
    unpaid = go_over_the_balance(hr, kinds)
    read_the_days_and_the_calendar(hr, unpaid)
    assert await available(hr, "asha", date(2026, 10, 12)) is False
    assert await available(hr, "ben", date(2026, 10, 15)) is True
    assert await available(hr, "asha", date(2026, 10, 16)) is True
    with owner.connect() as db:
        replaced = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = 'orders.replace_unavailable_staff'"
                " AND args->>'staff_id' = :m"
            ),
            {"m": hr.member("asha")},
        ).scalar_one()
    assert replaced == 4
    hr.clock.set(date(2026, 10, 13), 10)
    started = hr.act("asha").post(f"{LEAVE}/requests/{paid}/cancel")
    assert problem(started) == (409, "leave.started")
    assert "attendance correction" in started.json()["detail"]
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post("/api/payroll/runs/add", json={"month": "2026-10"}), 201)
    slip = ok(hr.act("admin").get(f"/api/payroll/runs/{run['id']}/payslips/{hr.member('asha')}"))
    assert D(slip["days"]["unpaid_leave"]) == unpaid
    assert D(slip["days"]["paid_leave"]) == 3 + 10 - unpaid
