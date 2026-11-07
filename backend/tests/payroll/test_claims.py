from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, hire
from tests.conftest import provision
from tests.payroll.conftest import (
    OCT,
    PAYROLL,
    SLIPS,
    Payroll,
    Served,
    make_run,
    problem,
    sign_in,
)
from titlecrm.modules.permissions.models import BuiltinRole

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")


def file(http: TestClient, label: str, amount: str) -> dict[str, Any]:
    made = http.post(f"{SLIPS}/claims/add", json={"label": label, "amount": amount})
    assert made.status_code == 201, made.text
    return made.json()


def decide(http: TestClient, claim: str, decision: str = "approved") -> Any:
    return http.post(f"{PAYROLL}/claims/{claim}/decide", json={"decision": decision})


def slip(http: TestClient, run: str, who: Someone) -> dict[str, Any]:
    found = http.get(f"{PAYROLL}/runs/{run}/payslips/{who.member}")
    assert found.status_code == 200, found.text
    return found.json()


async def test_an_approved_claim_is_paid_back_on_the_open_months_payslip_and_frozen(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    before = slip(http, run, payroll.asha)
    sign_in(app, tenant, payroll.asha)
    taxi = file(http, "Taxi to the county office", "640.00")
    copies = file(http, "Certified copies", "250.00")
    assert (taxi["month"], taxi["status"], taxi["can_decide"]) == (OCT, "waiting", False)
    assert [c["id"] for c in http.get(f"{SLIPS}/claims").json()] == [copies["id"], taxi["id"]]
    assert problem(decide(http, taxi["id"])) == (403, "permissions.missing")
    sign_in(app, tenant, payroll.admin)
    listed = http.get(f"{PAYROLL}/claims", params={"month": OCT, "status": "waiting"}).json()
    assert [(c["staff_name"], c["can_decide"]) for c in listed] == [
        ("Asha Rao", True),
        ("Asha Rao", True),
    ]
    approved = decide(http, taxi["id"])
    assert approved.status_code == 200, approved.text
    assert approved.json()["status"] == "approved"
    assert problem(decide(http, taxi["id"], "declined")) == (409, "payroll.claim_decided")
    live = slip(http, run, payroll.asha)
    assert live["reimbursements"] == [
        {"code": "", "label": "Claim: Taxi to the county office", "amount": "640.00"}
    ]
    assert all(line["code"] != "reimbursement" for line in live["earnings"])
    assert D(live["reimbursed"]) == D("640.00")
    assert D(live["net"]) == D(before["net"]) + D("640.00")
    assert live["gross"] == before["gross"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    frozen = slip(http, run, payroll.asha)
    assert D(frozen["reimbursed"]) == D("640.00")
    assert problem(decide(http, copies["id"])) == (409, "payroll.claim_month_closed")
    sign_in(app, tenant, payroll.asha)
    later = file(http, "Courier", "90.00")
    assert later["month"] > OCT
    sign_in(app, tenant, payroll.second)
    assert slip(http, run, payroll.asha) == frozen


async def test_nobody_decides_their_own_claim_or_approves_a_run_that_pays_it(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    mine = file(http, "Stationery", "300.00")
    assert problem(decide(http, mine["id"])) == (403, "permissions.own_request")
    assert http.get(f"{PAYROLL}/claims").json()[0]["can_decide"] is False
    sign_in(app, tenant, payroll.admin)
    assert decide(http, mine["id"]).status_code == 200
    sign_in(app, tenant, payroll.second)
    assert problem(http.post(f"{PAYROLL}/runs/{run}/approve")) == (403, "permissions.own_request")


async def test_a_declined_claim_pays_nothing_and_claims_stay_inside_their_company(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.bina)
    claim = file(http, "Lunch", "120.00")
    sign_in(app, tenant, payroll.admin)
    declined = http.post(
        f"{PAYROLL}/claims/{claim['id']}/decide",
        json={"decision": "declined", "note": "Not a work expense"},
    ).json()
    assert (declined["status"], declined["decision_note"]) == ("declined", "Not a work expense")
    assert slip(http, run, payroll.bina)["reimbursements"] == []
    elsewhere = await provision(company_engine)
    stranger = await hire(company_engine, elsewhere, BuiltinRole.ADMIN)
    sign_in(app, elsewhere, stranger)
    assert http.get(f"{PAYROLL}/claims").json() == []
    assert problem(decide(http, claim["id"])) == (404, "payroll.claim_not_found")
    sign_in(app, tenant, payroll.bina)
    assert problem(http.post(f"{SLIPS}/claims/add", json={"label": "", "amount": "1"}))[0] == 422
    assert problem(http.post(f"{SLIPS}/claims/add", json={"label": "x", "amount": "0"}))[0] == 422
