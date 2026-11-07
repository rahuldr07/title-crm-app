from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.conftest import run_jobs
from tests.flows.hr import DENIED, HR, OWN, hr_fixture, ok, problem

__all__ = ["hr_fixture"]

D = Decimal
PAYROLL = "/api/payroll"
SLIPS = "/api/payslips"
OCT = "2026-10"
pytestmark = pytest.mark.usefixtures("jobs")


def file(hr: HR, who: str, label: str, amount: str) -> dict[str, Any]:
    body = {"label": label, "amount": amount}
    return ok(hr.act(who).post(f"{SLIPS}/claims/add", json=body), 201)


def decide(hr: HR, who: str, claim: str, decision: str = "approved", **extra: Any) -> Any:
    body = {"decision": decision, **extra}
    return hr.act(who).post(f"{PAYROLL}/claims/{claim}/decide", json=body)


def file_and_decide(hr: HR) -> dict[str, dict[str, Any]]:
    hr.clock.set(date(2026, 10, 20), 10)
    claims = {
        "taxi": file(hr, "asha", "Taxi to the county office", "640.00"),
        "copies": file(hr, "ben", "Certified copies", "250.00"),
        "lunch": file(hr, "cara", "Team lunch", "120.00"),
    }
    assert {c["month"] for c in claims.values()} == {OCT}
    assert [c["id"] for c in ok(hr.act("asha").get(f"{SLIPS}/claims"))] == [claims["taxi"]["id"]]
    assert problem(hr.act("asha").get(f"{PAYROLL}/claims")) == DENIED
    assert problem(decide(hr, "asha", claims["taxi"]["id"])) == DENIED
    assert (
        problem(
            hr.act("asha", "payroll.manage").post(
                f"{PAYROLL}/claims/{claims['taxi']['id']}/decide", json={"decision": "approved"}
            )
        )
        == OWN
    )
    waiting = ok(
        hr.act("admin").get(f"{PAYROLL}/claims", params={"month": OCT, "status": "waiting"})
    )
    assert sorted((c["staff_name"], c["amount"], c["can_decide"]) for c in waiting) == [
        ("Asha Rao", "640.00", True),
        ("Ben Thomas", "250.00", True),
        ("Cara Dsouza", "120.00", True),
    ]
    approved = ok(decide(hr, "admin", claims["taxi"]["id"]))
    assert (approved["status"], approved["decided_by_id"]) == (
        "approved",
        str(hr.people["admin"].account),
    )
    assert problem(decide(hr, "admin", claims["taxi"]["id"], "declined")) == (
        409,
        "payroll.claim_decided",
    )
    declined = ok(decide(hr, "admin", claims["lunch"]["id"], "declined", note="Not a work expense"))
    assert (declined["status"], declined["decision_note"]) == ("declined", "Not a work expense")
    return claims


async def test_a_claim_is_filed_decided_paid_back_on_the_payslip_and_settled_with_the_month(
    hr: HR,
) -> None:
    claims = file_and_decide(hr)
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    url = f"{PAYROLL}/runs/{run}/payslips/"
    asha = ok(hr.act("admin").get(url + hr.member("asha")))
    assert asha["reimbursements"] == [
        {"code": "", "label": "Claim: Taxi to the county office", "amount": "640.00"}
    ]
    assert D(asha["net"]) == D(asha["gross"]) - D(asha["total_deductions"]) + 640
    assert sum(D(x["amount"]) for x in asha["earnings"]) == D(asha["gross"])
    assert ok(hr.act("admin").get(url + hr.member("cara")))["reimbursements"] == []
    ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    closed = decide(hr, "admin", claims["copies"]["id"])
    assert problem(closed) == (409, "payroll.claim_month_closed")
    later = file(hr, "ben", "Certified copies", "250.00")
    assert later["month"] == "2026-11"
    assert ok(hr.act("admin").get(url + hr.member("ben")))["reimbursements"] == []
    await run_jobs(hr.engine)
    ok(hr.act("admin").post(f"{PAYROLL}/runs/{run}/publish"))
    [mine] = ok(hr.act("asha").get(SLIPS))
    shown = ok(hr.act("asha").get(f"{SLIPS}/{mine['payslip_id']}"))
    assert (D(shown["reimbursed"]), shown["net"]) == (D(640), asha["net"])
    assert {c["status"] for c in ok(hr.act("ben").get(f"{SLIPS}/claims"))} == {"waiting"}
