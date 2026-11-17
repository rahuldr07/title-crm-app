from datetime import date
from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, hire, holiday, moment, roster, shift
from tests.attendance.test_attendance import worked_day
from tests.leave.conftest import ask, decide, type_ids
from tests.payroll.conftest import (
    PAYROLL,
    Payroll,
    Served,
    ctx_for,
    detail,
    make_run,
    person_row,
    sign_in,
)
from titlecrm.core.database import transaction
from titlecrm.modules.attendance import service as attendance
from titlecrm.modules.attendance.schemas import CorrectionCreate, DecisionCreate, OvertimeCreate
from titlecrm.modules.leave import service as leave
from titlecrm.modules.leave.schemas import CompClaim
from titlecrm.modules.leave.schemas import DecisionCreate as LeaveDecision
from titlecrm.modules.permissions.models import BuiltinRole

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")


async def lead_and_shift(engine: AsyncEngine, tenant: UUID, payroll: Payroll) -> Someone:
    day = await shift(engine, tenant, payroll.admin, ("india", "09:30", 540))
    await roster(engine, tenant, payroll.admin, payroll.bina, day)
    return await hire(engine, tenant, BuiltinRole.ADMIN)


async def test_unpaid_leave_absence_and_approved_overtime_flow_into_the_payslip(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    approver = await lead_and_shift(company_engine, tenant, payroll)
    kinds = await type_ids(company_engine, tenant, payroll.admin)
    request = await ask(
        company_engine,
        tenant,
        payroll.bina,
        kinds["unpaid"],
        date(2026, 10, 6),
        last=date(2026, 10, 7),
        now=moment(date(2026, 10, 1), 10),
    )
    await decide(company_engine, tenant, approver, request)
    await worked_day(
        company_engine, tenant, payroll.bina, date(2026, 10, 5), ((9, 30), (20, 0), False)
    )
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, ctx_for(tenant, payroll.bina, now)) as ctx:
        claim = await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=date(2026, 10, 5), minutes=90, reason="Big file")
        )
    async with transaction(company_engine, ctx_for(tenant, approver, now)) as ctx:
        await attendance.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))

    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    found = detail(http, run["id"])
    bina = person_row(found, payroll.bina)
    assert D(bina["lop_days"]) >= D(2)
    slip = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    assert slip["days"]["unpaid_leave"] == "2.00"
    assert D(slip["days"]["lop"]) == D(slip["days"]["unpaid_leave"]) + D(slip["days"]["absent"])
    overtime = next(x for x in slip["earnings"] if x["code"] == "overtime")
    assert D(overtime["amount"]) > 0
    assert slip["live"] is True

    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run['id']}/approve").status_code == 200
    with owner.connect() as db:
        row = db.execute(
            text(
                "SELECT inputs, outputs FROM payroll_payslips"
                " WHERE run_id = :r AND staff_member_id = :s"
            ),
            {"r": run["id"], "s": payroll.bina.member},
        ).one()
    inputs, outputs = row
    assert inputs["overtime"]["minutes"] == 90
    assert inputs["overtime"]["rate_bps"] == 20000
    assert inputs["overtime"]["claims"] == [{"work_on": "2026-10-05", "minutes": 90}]
    assert inputs["leave"][0]["unpaid"] == "1.00"
    assert {x["day"] for x in inputs["leave"]} == {"2026-10-06", "2026-10-07"}
    assert "present_days" in inputs["attendance"]
    assert outputs["days"]["unpaid_leave"] == "2.00"


async def test_a_day_taken_as_comp_off_is_not_paid_again_as_overtime(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    approver = await lead_and_shift(company_engine, tenant, payroll)
    await type_ids(company_engine, tenant, payroll.admin)
    worked_on = date(2026, 10, 2)
    await holiday(company_engine, tenant, worked_on)
    await worked_day(company_engine, tenant, payroll.bina, worked_on, ((9, 30), (20, 0), False))
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, ctx_for(tenant, payroll.bina, now)) as ctx:
        comp = await leave.claim_comp_off(ctx, CompClaim(work_on=worked_on))
    async with transaction(company_engine, ctx_for(tenant, approver, now)) as ctx:
        await leave.decide_comp_off(ctx, comp.id, LeaveDecision(decision="approved"))
    async with transaction(company_engine, ctx_for(tenant, payroll.bina, now)) as ctx:
        claim = await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=worked_on, minutes=90, reason="Holiday rush")
        )
    async with transaction(company_engine, ctx_for(tenant, approver, now)) as ctx:
        await attendance.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))

    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    slip = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    paid = [x for x in slip["earnings"] if x["code"] == "overtime"]
    assert all(D(x["amount"]) == 0 for x in paid)


async def test_overtime_rate_is_frozen_at_approval_even_if_settings_change_after(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    approver = await lead_and_shift(company_engine, tenant, payroll)
    await worked_day(
        company_engine, tenant, payroll.bina, date(2026, 10, 5), ((9, 30), (20, 0), False)
    )
    now = moment(date(2026, 10, 7), 10)
    async with transaction(company_engine, ctx_for(tenant, payroll.bina, now)) as ctx:
        claim = await attendance.claim_overtime(
            ctx, OvertimeCreate(work_on=date(2026, 10, 5), minutes=60, reason="File")
        )
    async with transaction(company_engine, ctx_for(tenant, approver, now)) as ctx:
        await attendance.decide_overtime(ctx, claim.id, DecisionCreate(decision="approved"))
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    sign_in(app, tenant, payroll.second)
    http.post(f"{PAYROLL}/runs/{run['id']}/approve")
    before = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    with owner.begin() as db:
        db.execute(
            text("UPDATE attendance_settings SET overtime_rate_bps = 30000 WHERE tenant_id = :t"),
            {"t": tenant},
        )
        db.execute(
            text("UPDATE payroll_settings SET overtime_base = 'basic' WHERE tenant_id = :t"),
            {"t": tenant},
        )
    after = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    assert after["net"] == before["net"]
    assert after["inputs"]["overtime"]["rate_bps"] == 20000


async def test_arrears_reimbursements_and_recoveries_change_net_and_are_frozen(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    base = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    for kind, label, amount in (
        ("arrears", "Revision", "1000.00"),
        ("reimbursement", "County copy fees", "1240.00"),
        ("deduction", "Advance recovery", "500.00"),
    ):
        made = http.post(
            f"{PAYROLL}/runs/{run['id']}/adjustments/add",
            json={
                "staff_member_id": str(payroll.bina.member),
                "kind": kind,
                "label": label,
                "amount": amount,
            },
        )
        assert made.status_code == 201, made.text
    changed = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    assert D(changed["gross"]) == D(base["gross"]) + D(1000)
    assert D(changed["reimbursed"]) == D(1240)
    assert any(x["label"] == "Advance recovery" for x in changed["deductions"])
    assert D(changed["net"]) == D(changed["gross"]) - D(changed["total_deductions"]) + D(1240)
    listed = detail(http, run["id"])["adjustments"]
    assert len(listed) == 3
    removed = http.post(f"{PAYROLL}/runs/{run['id']}/adjustments/{listed[0]['id']}/remove")
    assert removed.status_code == 204
    sign_in(app, tenant, payroll.second)
    http.post(f"{PAYROLL}/runs/{run['id']}/approve")
    frozen = http.get(f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}").json()
    assert frozen["live"] is False
    assert frozen["inputs"]["reimbursements"] or frozen["inputs"]["arrears"]


async def test_tds_in_later_months_uses_what_earlier_approved_runs_already_deducted(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    september = make_run(http, "2026-09")
    first = http.get(f"{PAYROLL}/runs/{september['id']}/payslips/{payroll.asha.member}").json()
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{september['id']}/approve").status_code == 200
    sign_in(app, tenant, payroll.admin)
    october = make_run(http)
    second = http.get(f"{PAYROLL}/runs/{october['id']}/payslips/{payroll.asha.member}").json()
    assert second["statutory"]["tds"]["already_deducted"] == first["statutory"]["tds"]["monthly"]
    assert second["statutory"]["tds"]["months_left"] == 6
    assert first["statutory"]["tds"]["months_left"] == 7


async def correct_day(
    engine: AsyncEngine, tenant: UUID, who: Someone, approver: Someone, day: date
) -> None:
    now = moment(date(2026, 10, 20), 10)
    async with transaction(engine, ctx_for(tenant, who, now)) as ctx:
        asked = await attendance.request_correction(
            ctx,
            CorrectionCreate(
                work_on=day,
                kind="no_punch",
                claimed_in_at=moment(day, 9, 30),
                claimed_out_at=moment(day, 18, 30),
                reason="Phone died",
            ),
        )
    async with transaction(engine, ctx_for(tenant, approver, now)) as ctx:
        await attendance.decide_correction(ctx, asked.id, DecisionCreate(decision="approved"))


async def test_an_approved_correction_turns_an_absent_day_into_a_paid_one_in_the_draft(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    approver = await lead_and_shift(company_engine, tenant, payroll)
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    url = f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}"
    before = http.get(url).json()
    await correct_day(company_engine, tenant, payroll.bina, approver, date(2026, 10, 6))
    after = http.get(url).json()
    assert D(after["days"]["absent"]) == D(before["days"]["absent"]) - 1
    assert D(after["days"]["lop"]) == D(before["days"]["lop"]) - 1
    assert after["days"]["present"] == before["days"]["present"] + 1
    assert D(after["gross"]) > D(before["gross"])


async def test_leave_and_corrections_decided_after_approval_leave_the_payslip_as_approved(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    approver = await lead_and_shift(company_engine, tenant, payroll)
    kinds = await type_ids(company_engine, tenant, payroll.admin)
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run['id']}/approve").status_code == 200
    url = f"{PAYROLL}/runs/{run['id']}/payslips/{payroll.bina.member}"
    frozen = http.get(url).json()
    request = await ask(
        company_engine,
        tenant,
        payroll.bina,
        kinds["unpaid"],
        date(2026, 10, 7),
        now=moment(date(2026, 10, 20), 10),
    )
    await decide(company_engine, tenant, approver, request)
    await correct_day(company_engine, tenant, payroll.bina, approver, date(2026, 10, 8))
    assert http.get(url).json() == frozen
    assert frozen["live"] is False
