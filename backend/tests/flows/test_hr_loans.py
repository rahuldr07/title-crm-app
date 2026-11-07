from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.flows.hr import DENIED, HR, OWN, hr_fixture, ok, problem

__all__ = ["hr_fixture"]

D = Decimal
LOANS = "/api/loans"
PAYROLL = "/api/payroll"
pytestmark = pytest.mark.usefixtures("jobs")


def move(hr: HR, who: str, loan: str, how: str, *extra: str) -> Any:
    return hr.act(who, *extra).post(f"{LOANS}/{loan}/move", json={"move": how})


def ask(hr: HR) -> str:
    hr.clock.set(date(2026, 9, 20), 10)
    asha = hr.act("asha")
    limit = ok(asha.get(f"{LOANS}/limit", params={"kind": "advance"}))
    assert (D(limit["monthly_pay"]), D(limit["limit"])) == (150000, 75000)
    terms = {"kind": "advance", "amount": "10000.00", "emi": "6000.00"}
    seen = ok(asha.post(f"{LOANS}/preview", json=terms))
    assert (seen["allowed"], seen["months"]) == (True, 2)
    assert [(r["period"], r["amount"]) for r in seen["schedule"]] == [
        ("2026-10", "6000.00"),
        ("2026-11", "4000.00"),
    ]
    over = asha.post(f"{LOANS}/add", json={**terms, "amount": "80000.00", "note": "Rent"})
    assert problem(over) == (409, "loans.over_limit")
    made = ok(asha.post(f"{LOANS}/add", json={**terms, "note": "Rent deposit"}), 201)
    assert (made["status"], made["next_period"], made["can_decide"]) == (
        "requested",
        "2026-10",
        False,
    )
    twice = asha.post(f"{LOANS}/add", json={**terms, "note": "Again"})
    assert problem(twice)[1] == "loans.already_open"
    return made["id"]


def decide(hr: HR, loan: str) -> None:
    assert problem(move(hr, "asha", loan, "approve")) == DENIED
    assert problem(move(hr, "asha", loan, "approve", "loans.approve")) == OWN
    assert ok(hr.act("ben").get(LOANS)) == []
    assert problem(hr.act("ben").get(f"{LOANS}/{loan}")) == (404, "loans.not_found")
    [listed] = ok(hr.act("admin").get(LOANS, params={"status": "requested"}))
    assert (listed["staff_name"], listed["can_decide"]) == ("Asha Rao", True)
    ok(move(hr, "admin", loan, "approve"), 204)
    assert problem(move(hr, "admin", loan, "approve")) == (409, "loans.state")
    [mine] = ok(hr.act("asha").get(LOANS))
    assert (mine["status"], mine["taken_on"], mine["next_period"]) == (
        "active",
        "2026-09-20",
        "2026-10",
    )
    assert problem(move(hr, "asha", loan, "cancel")) == (409, "loans.state")


async def test_a_loan_is_asked_for_decided_by_someone_else_and_recovered_through_payroll(
    hr: HR,
) -> None:
    loan = ask(hr)
    decide(hr, loan)
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": "2026-10"}), 201)["id"]
    slip = ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}/payslips/{hr.member('asha')}"))
    assert {"code": "other", "label": "Salary advance recovery", "amount": "6000.00"} in slip[
        "deductions"
    ]
    assert D(slip["net"]) == D(slip["gross"]) - D(slip["total_deductions"]) + D(slip["reimbursed"])
    ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    detail = ok(hr.act("asha").get(f"{LOANS}/{loan}"))
    assert (detail["loan"]["recovered"], detail["loan"]["outstanding"]) == ("6000.00", "4000.00")
    assert detail["loan"]["next_period"] == "2026-11"
    assert [(r["period"], r["paid"]) for r in detail["schedule"]] == [
        ("2026-10", True),
        ("2026-11", False),
    ]
    assert [r["run_id"] for r in detail["recoveries"]] == [run]
    ok(move(hr, "admin", loan, "pause"), 204)
    [paused] = ok(hr.act("asha").get(LOANS))
    assert (paused["status"], paused["next_period"]) == ("paused", "2026-11")
    ok(move(hr, "admin", loan, "resume"), 204)
    actions = [e["action"] for e in ok(hr.act("admin").get(f"{LOANS}/{loan}"))["events"]]
    assert actions == ["requested", "approved", "paused", "resumed"]


async def test_a_month_approved_while_the_loan_was_paused_moves_the_next_instalment_on(
    hr: HR,
) -> None:
    loan = ask(hr)
    decide(hr, loan)
    hr.clock.set(date(2026, 11, 3), 11)
    october = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": "2026-10"}), 201)
    ok(hr.act("second").post(f"{PAYROLL}/runs/{october['id']}/approve"))
    ok(move(hr, "admin", loan, "pause"), 204)
    hr.clock.set(date(2026, 12, 2), 11)
    november = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": "2026-11"}), 201)
    ok(hr.act("second").post(f"{PAYROLL}/runs/{november['id']}/approve"))
    slip = ok(hr.act("admin").get(f"{PAYROLL}/runs/{november['id']}/payslips/{hr.member('asha')}"))
    assert [d["label"] for d in slip["deductions"] if d["code"] == "other"] == []
    ok(move(hr, "admin", loan, "resume"), 204)
    detail = ok(hr.act("asha").get(f"{LOANS}/{loan}"))
    assert detail["loan"]["next_period"] == "2026-12"
    assert [(r["period"], r["paid"]) for r in detail["schedule"]] == [
        ("2026-10", True),
        ("2026-12", False),
    ]
    december = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": "2026-12"}), 201)
    slip = ok(hr.act("admin").get(f"{PAYROLL}/runs/{december['id']}/payslips/{hr.member('asha')}"))
    assert {"code": "other", "label": "Salary advance recovery", "amount": "4000.00"} in slip[
        "deductions"
    ]
