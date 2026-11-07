from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, hire
from tests.conftest import provision, run_jobs
from tests.payroll.conftest import (
    OCT,
    PAYROLL,
    Payroll,
    Served,
    detail,
    make_run,
    person_row,
    problem,
    set_member,
    sign_in,
)
from titlecrm.modules.permissions.models import BuiltinRole

D = Decimal

pytestmark = pytest.mark.usefixtures("jobs")


def approve(http: TestClient, run: str) -> Any:
    return http.post(f"{PAYROLL}/runs/{run}/approve")


async def test_the_draft_run_is_computed_live_from_salary_and_the_statutory_tables(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)
    found = detail(http, run["id"])
    assert found["live"] is True
    assert found["run"]["status"] == "draft"
    assert found["totals"]["people"] == 2
    asha = person_row(found, payroll.asha)
    assert D(asha["gross"]) == D(143392)
    bina = person_row(found, payroll.bina)
    assert D(bina["gross"]) == D(18319)
    assert D(found["totals"]["esi_employee"]) == D(138)
    assert D(found["totals"]["professional_tax"]) == D(200)


async def test_a_second_run_for_the_month_and_a_future_month_are_refused(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    make_run(http)
    assert problem(http.post(f"{PAYROLL}/runs/add", json={"month": OCT})) == (
        409,
        "payroll.run_exists",
    )
    assert problem(http.post(f"{PAYROLL}/runs/add", json={"month": "2027-06"})) == (
        422,
        "payroll.month_future",
    )


async def test_approval_needs_the_capability_and_a_recent_step_up(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    sign_in(app, tenant, payroll.second, step_up=False)
    assert problem(approve(http, run)) == (401, "auth.step_up_required")
    sign_in(app, tenant, payroll.second, without=("payroll.approve",))
    assert problem(approve(http, run)) == (403, "permissions.missing")
    assert detail(http, run)["run"]["status"] == "draft"


def make_run_as(app: FastAPI, http: TestClient, tenant: UUID, payroll: Payroll) -> str:
    sign_in(app, tenant, payroll.admin)
    return make_run(http)["id"]


async def test_approving_writes_one_immutable_snapshot_per_person_and_queues_documents(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    sign_in(app, tenant, payroll.second)
    done = approve(http, run)
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "approved"
    assert done.json()["payslip_count"] == 2
    with owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT staff_member_id, gross, net_pay, inputs->'overtime'->>'rate_bps',"
                " inputs->'attendance', inputs->'arrears', outputs->'totals'->>'net',"
                " jsonb_typeof(statutory->'tds')"
                " FROM payroll_payslips WHERE run_id = :r"
            ),
            {"r": run},
        ).all()
        queued = (
            db.execute(
                text(
                    "SELECT queue_name FROM procrastinate.procrastinate_jobs"
                    " WHERE task_name = 'payroll.render_payslip' AND args->>'tenant_id' = :t"
                ),
                {"t": str(tenant)},
            )
            .scalars()
            .all()
        )
    assert len(rows) == 2
    assert all(r[3] == "20000" for r in rows)
    assert all(r[4] is not None and r[5] == [] for r in rows)
    assert all(r[6] is not None and r[7] == "object" for r in rows)
    assert queued == ["pdf", "pdf"]


async def test_nobody_approves_a_run_that_pays_themselves(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    http.post(
        f"{PAYROLL}/runs/{run}/adjustments/add",
        json={
            "staff_member_id": str(payroll.admin.member),
            "kind": "arrears",
            "label": "Revision",
            "amount": "100.00",
        },
    )
    sign_in(app, tenant, payroll.admin)
    assert problem(approve(http, run)) == (403, "permissions.own_request")
    assert detail(http, run)["run"]["status"] == "draft"
    sign_in(app, tenant, payroll.second)
    assert approve(http, run).status_code == 200


async def test_an_approver_who_is_only_paid_their_salary_may_approve(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    sign_in(app, tenant, payroll.second)
    paid = await staff_paid_admin(company_engine, tenant, payroll)
    sign_in(app, tenant, paid)
    assert approve(http, run).status_code == 200


async def staff_paid_admin(engine: AsyncEngine, tenant: UUID, payroll: Payroll) -> Someone:
    who = await hire(engine, tenant, BuiltinRole.ADMIN)
    await set_member(engine, tenant, payroll.admin, who, "600000")
    return who


async def test_the_state_machine_checks_the_state_it_moves_from(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    sign_in(app, tenant, payroll.second)
    assert problem(http.post(f"{PAYROLL}/runs/{run}/publish")) == (409, "payroll.run_state")
    assert approve(http, run).status_code == 200
    assert problem(approve(http, run)) == (409, "payroll.run_state")
    assert problem(http.post(f"{PAYROLL}/runs/{run}/delete")) == (409, "payroll.run_frozen")
    assert problem(
        http.post(
            f"{PAYROLL}/runs/{run}/adjustments/add",
            json={
                "staff_member_id": str(payroll.asha.member),
                "kind": "arrears",
                "label": "Late",
                "amount": "5.00",
            },
        )
    ) == (409, "payroll.run_frozen")
    await run_jobs(company_engine)
    assert http.post(f"{PAYROLL}/runs/{run}/publish").status_code == 200
    assert problem(http.post(f"{PAYROLL}/runs/{run}/publish")) == (409, "payroll.run_state")
    assert problem(approve(http, run)) == (409, "payroll.run_state")


async def test_publishing_is_refused_until_every_payslip_has_its_document(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    sign_in(app, tenant, payroll.second)
    assert approve(http, run).status_code == 200
    refused = http.post(f"{PAYROLL}/runs/{run}/publish")
    assert problem(refused) == (409, "payroll.documents_pending")
    assert "2 payslip documents" in refused.json()["detail"]
    await run_jobs(company_engine)
    published = http.post(f"{PAYROLL}/runs/{run}/publish")
    assert published.status_code == 200, published.text
    assert published.json()["status"] == "published"
    assert published.json()["published_at"] is not None


async def test_the_database_itself_refuses_to_publish_a_run_without_documents(
    served: Served, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    run = make_run_as(app, http, tenant, payroll)
    sign_in(app, tenant, payroll.second)
    approve(http, run)
    with owner.connect() as db:
        with pytest.raises(Exception, match="every payslip needs its document"):
            db.execute(
                text(
                    "UPDATE payroll_runs SET status = 'published', published_at = now(),"
                    " published_by_id = approved_by_id WHERE id = :r"
                ),
                {"r": run},
            )
        db.rollback()


async def test_an_empty_month_cannot_be_approved(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    other = await provision(company_engine)
    admin = await hire(company_engine, other, BuiltinRole.ADMIN)
    sign_in(app, other, admin)
    run = make_run(http)
    sign_in(app, other, await hire(company_engine, other, BuiltinRole.ADMIN))
    assert problem(approve(http, run["id"])) == (409, "payroll.run_empty")


async def test_the_person_who_prepared_or_changed_a_run_cannot_approve_it(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    assert problem(http.post(f"{PAYROLL}/runs/{run}/approve")) == (403, "permissions.own_work")
    sign_in(app, tenant, payroll.second)
    added = http.post(
        f"{PAYROLL}/runs/{run}/adjustments/add",
        json={
            "staff_member_id": str(payroll.bina.member),
            "kind": "deduction",
            "label": "Canteen",
            "amount": "100.00",
        },
    )
    assert added.status_code == 201, added.text
    assert problem(http.post(f"{PAYROLL}/runs/{run}/approve")) == (403, "permissions.own_work")
    third = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    sign_in(app, tenant, third)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
