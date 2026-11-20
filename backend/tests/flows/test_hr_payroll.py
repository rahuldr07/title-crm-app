from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.conftest import run_jobs
from tests.flows.hr import DENIED, HR, hr_fixture, ok, problem

__all__ = ["hr_fixture"]

D = Decimal
PAYROLL = "/api/payroll"
SLIPS = "/api/payslips"
OCT = "2026-10"
pytestmark = pytest.mark.usefixtures("jobs")


def unpaid_leave(hr: HR, who: str, first: str, last: str) -> None:
    kinds = {t["code"]: t["id"] for t in ok(hr.act(who).get("/api/leave/types"))}
    body = {"leave_type_id": kinds["unpaid"], "starts_on": first, "ends_on": last, "reason": "Away"}
    made = ok(hr.act(who).post("/api/leave/requests/add", json=body), 201)
    decided = {"decision": "approved"}
    ok(hr.act("lead").post(f"/api/leave/requests/{made['id']}/decide", json=decided), 204)


def slip(hr: HR, who: str, run: str, viewer: str = "admin") -> dict[str, Any]:
    return ok(hr.act(viewer).get(f"{PAYROLL}/runs/{run}/payslips/{hr.member(who)}"))


def adds_up(found: dict[str, Any]) -> None:
    assert sum(D(x["amount"]) for x in found["earnings"]) == D(found["gross"])
    deductions = sum(D(x["amount"]) for x in found["deductions"])
    paid_back = sum(D(x["amount"]) for x in found["reimbursements"])
    assert (D(found["total_deductions"]), D(found["reimbursed"])) == (deductions, paid_back)
    assert D(found["net"]) == D(found["gross"]) - deductions + paid_back


def draft_the_month(hr: HR) -> str:
    ok(hr.act("admin").post("/api/leave/types/install-defaults"), 201)
    unpaid = {"code": "unpaid", "name": "Unpaid leave", "paid": False}
    ok(hr.act("admin").post("/api/leave/types/add", json=unpaid), 201)
    hr.clock.set(date(2026, 10, 15), 10)
    unpaid_leave(hr, "ben", "2026-10-19", "2026-10-20")
    hr.clock.set(date(2026, 11, 3), 11)
    assert problem(hr.act("asha").post(f"{PAYROLL}/runs/add", json={"month": OCT})) == DENIED
    future = hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": "2026-12"})
    assert problem(future) == (422, "payroll.month_future")
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)
    assert (run["month"], run["status"]) == (OCT, "draft")
    again = hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT})
    assert problem(again) == (409, "payroll.run_exists")
    detail = ok(hr.act("admin").get(f"{PAYROLL}/runs/{run['id']}"))
    names = {p["name"]: p for p in detail["people"]}
    assert (detail["live"], set(names)) == (True, {"Asha Rao", "Ben Thomas", "Cara Dsouza"})
    assert D(names["Ben Thomas"]["lop_days"]) == 2
    assert D(detail["totals"]["net"]) == sum(D(p["net"]) for p in detail["people"])
    ben = slip(hr, "ben", run["id"])
    assert (D(ben["days"]["unpaid_leave"]), ben["live"]) == (2, True)
    for who in ("asha", "ben", "cara"):
        adds_up(slip(hr, who, run["id"]))
    return run["id"]


def adjust_and_approve(hr: HR, run: str) -> dict[str, Any]:
    before = slip(hr, "cara", run)
    arrears = {
        "staff_member_id": hr.member("cara"),
        "kind": "arrears",
        "label": "Revision",
        "amount": "1000.00",
    }
    ok(hr.act("admin").post(f"{PAYROLL}/runs/{run}/adjustments/add", json=arrears), 201)
    after = slip(hr, "cara", run)
    assert D(after["gross"]) == D(before["gross"]) + 1000
    assert {"code": "arrears", "label": "Arrears: Revision", "amount": "1000.00"} in after[
        "earnings"
    ]
    adds_up(after)
    assert problem(hr.act("asha").post(f"{PAYROLL}/runs/{run}/approve")) == DENIED
    own = hr.act("admin").post(f"{PAYROLL}/runs/{run}/approve")
    assert problem(own) == (403, "permissions.own_work")
    approved = ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    assert (approved["status"], approved["payslip_count"]) == ("approved", 3)
    assert problem(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve")) == (
        409,
        "payroll.run_state",
    )
    frozen = hr.act("admin").post(f"{PAYROLL}/runs/{run}/adjustments/add", json=arrears)
    assert problem(frozen) == (409, "payroll.run_frozen")
    return after


async def test_a_month_is_drafted_live_approved_by_someone_else_published_and_frozen(
    hr: HR,
) -> None:
    run = draft_the_month(hr)
    cara = adjust_and_approve(hr, run)
    frozen = slip(hr, "cara", run)
    assert (frozen["live"], frozen["gross"], frozen["net"]) == (False, cara["gross"], cara["net"])
    adds_up(frozen)
    early = hr.act("admin").post(f"{PAYROLL}/runs/{run}/publish")
    assert problem(early) == (409, "payroll.documents_pending")
    await run_jobs(hr.engine)
    published = ok(hr.act("admin").post(f"{PAYROLL}/runs/{run}/publish"))
    assert (published["status"], published["documents_ready"]) == ("published", 3)
    ben_before = slip(hr, "ben", run)
    hr.clock.set(date(2026, 11, 3), 12)
    unpaid_leave(hr, "ben", "2026-10-27", "2026-10-27")
    assert slip(hr, "ben", run) == ben_before
    [mine] = ok(hr.act("asha").get(SLIPS))
    assert (mine["month"], D(mine["net"])) == (OCT, D(slip(hr, "asha", run)["net"]))
    full = ok(hr.act("asha").get(f"{SLIPS}/{mine['payslip_id']}"))
    adds_up(full)
    [bens] = ok(hr.act("ben").get(SLIPS))
    assert problem(hr.act("asha").get(f"{SLIPS}/{bens['payslip_id']}")) == (
        404,
        "payroll.payslip_not_found",
    )
    assert (
        problem(hr.act("asha").get(f"{PAYROLL}/runs/{run}/payslips/{hr.member('ben')}")) == DENIED
    )
    register = ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}/register"))
    assert D(register["totals"]["gross"]) == sum(D(r["gross"]) for r in register["rows"])
    settings = ok(hr.act("admin").get(f"{PAYROLL}/settings"))
    stale = {**settings, "version": settings["version"] + 3}
    assert problem(hr.act("admin").post(f"{PAYROLL}/settings/change", json=stale)) == (
        409,
        "payroll.settings_stale",
    )
    assert slip(hr, "cara", run)["net"] == cara["net"]
