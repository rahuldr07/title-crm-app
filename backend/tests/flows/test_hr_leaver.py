from datetime import date
from decimal import Decimal
from typing import Any

import pytest
from sqlalchemy import Engine, text

from tests.conftest import run_jobs
from tests.flows.hr import DENIED, HR, hr_fixture, ok, problem

__all__ = ["hr_fixture"]

D = Decimal
STAFF = "/api/staff"
SETTLE = "/api/payroll/settlements"
pytestmark = pytest.mark.usefixtures("jobs")


def leave(hr: HR, kinds: dict[str, str], first: str, last: str) -> str:
    body = {"leave_type_id": kinds["casual"], "starts_on": first, "ends_on": last, "reason": "Trip"}
    made = ok(hr.act("asha").post("/api/leave/requests/add", json=body), 201)
    decided = {"decision": "approved"}
    ok(hr.act("lead").post(f"/api/leave/requests/{made['id']}/decide", json=decided), 204)
    return made["id"]


def before_leaving(hr: HR) -> tuple[str, str, str]:
    created = ok(hr.act("admin").post("/api/leave/types/install-defaults"), 201)
    kinds = {t["code"]: t["id"] for t in created}
    hr.clock.set(date(2026, 10, 5), 10)
    kept = leave(hr, kinds, "2026-10-12", "2026-10-12")
    dropped = leave(hr, kinds, "2026-10-26", "2026-10-27")
    terms = {"kind": "advance", "amount": "10000.00", "emi": "6000.00", "note": "Deposit"}
    loan = ok(hr.act("asha").post("/api/loans/add", json=terms), 201)["id"]
    ok(hr.act("admin").post(f"/api/loans/{loan}/move", json={"move": "approve"}), 204)
    return kept, dropped, loan


def leave_the_company(hr: HR) -> None:
    asha = hr.member("asha")
    notice = {"reason": "Resigned to study"}
    assert problem(hr.act("lead").post(f"{STAFF}/{asha}/notice", json=notice)) == DENIED
    on_notice = ok(hr.act("admin").post(f"{STAFF}/{asha}/notice", json=notice))
    assert on_notice["employment_status"] == "on_notice"
    hr.clock.set(date(2026, 10, 20), 18)
    early = {"left_on": "2026-10-25", "reason": "Resigned"}
    assert problem(hr.act("admin").post(f"{STAFF}/{asha}/leave", json=early)) == (
        422,
        "staff.left_in_future",
    )
    own = {"left_on": "2026-10-20", "reason": "Moving on"}
    mine = hr.act("admin").post(f"{STAFF}/{hr.member('admin')}/leave", json=own)
    assert problem(mine) == (409, "staff.own_leave")
    gone = ok(hr.act("admin").post(f"{STAFF}/{asha}/leave", json=own))
    assert (gone["employment_status"], gone["left_on"], gone["account_status"]) == (
        "left",
        "2026-10-20",
        "disabled",
    )
    assert gone["cleanup_requested_at"] is not None
    kinds = {"cleanup_marked", "left", "on_notice"}
    history = [e["kind"] for e in ok(hr.act("admin").get(f"{STAFF}/{asha}/history"))]
    assert [k for k in history if k in kinds] == ["cleanup_marked", "left", "on_notice"]


def settle(hr: HR) -> dict[str, Any]:
    body = {
        "staff_member_id": hr.member("asha"),
        "last_working_on": "2026-10-20",
        "recoveries": [{"label": "Laptop charger", "amount": "1500.00"}],
    }
    preview = ok(hr.act("admin").post(f"{SETTLE}/preview", json=body))
    lines = {line["label"]: line["amount"] for line in preview["lines"]}
    assert (lines["Laptop charger"], lines["Salary advance recovery"]) == ("-1500.00", "-10000.00")
    assert (preview["leave"]["encashed_days"], lines["Leave encashment"]) == ("0.00", "0.00")
    assert problem(hr.act("lead").post(f"{SETTLE}/add", json=body)) == DENIED
    made = ok(hr.act("admin").post(f"{SETTLE}/add", json=body), 201)
    assert (made["status"], made["net"]) == ("draft", preview["net"])
    again = hr.act("admin").post(f"{SETTLE}/add", json=body)
    assert problem(again) == (409, "payroll.settlement_exists")
    assert problem(hr.act("lead").post(f"{SETTLE}/{made['id']}/approve")) == DENIED
    ok(hr.act("second").post(f"{SETTLE}/{made['id']}/approve"), 204)
    paid = {"paid_on": "2026-10-31"}
    hr.clock.set(date(2026, 10, 31), 12)
    ok(hr.act("second").post(f"{SETTLE}/{made['id']}/pay", json=paid), 204)
    [listed] = ok(hr.act("admin").get(SETTLE))
    assert (listed["status"], listed["paid_on"]) == ("paid", "2026-10-31")
    return made


async def test_a_leaver_is_put_on_notice_leaves_has_future_leave_cleared_and_is_settled(
    hr: HR, owner: Engine
) -> None:
    kept, dropped, loan = before_leaving(hr)
    leave_the_company(hr)
    await run_jobs(hr.engine)
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT id::text, status FROM leave_requests WHERE staff_member_id = :m"),
            {"m": hr.member("asha")},
        ).all()
    statuses = {row[0]: row[1] for row in rows}
    assert statuses == {kept: "approved", dropped: "cancelled"}
    await run_jobs(hr.engine)
    settle(hr)
    closed = ok(hr.act("admin").get(f"/api/loans/{loan}"))["loan"]
    assert (closed["status"], closed["outstanding"], closed["next_period"]) == (
        "closed",
        "0.00",
        None,
    )
