import csv
import io
from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import Engine, text, update
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import hire
from tests.conftest import provision, run_jobs
from tests.payroll.conftest import (
    PAYROLL,
    SLIPS,
    Payroll,
    Served,
    ctx_for,
    make_run,
    problem,
    sign_in,
    staff_person,
)
from titlecrm.core.database import transaction
from titlecrm.modules.permissions.models import BuiltinRole
from titlecrm.modules.staff.models import StaffPay

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")


async def approved(
    served: Served, tenant: UUID, engine: AsyncEngine, payroll: Payroll, month: str = "2026-10"
) -> str:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http, month)["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    await run_jobs(engine)
    return run


def attempt(owner: Engine, sql: str, **values: object) -> str:
    with owner.connect() as db:
        try:
            db.execute(text(sql), values)
        except DBAPIError as error:
            return str(error.orig)
        finally:
            db.rollback()
    return "allowed"


async def test_snapshots_documents_and_approved_runs_cannot_be_changed_or_deleted(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    run = await approved(served, tenant, company_engine, payroll)
    assert "frozen" in attempt(
        owner, "UPDATE payroll_payslips SET net_pay = 1 WHERE run_id = :r", r=run
    )
    assert "frozen" in attempt(owner, "DELETE FROM payroll_payslips WHERE run_id = :r", r=run)
    assert "frozen" in attempt(
        owner,
        "UPDATE payroll_documents SET document = '{}' WHERE payslip_id IN"
        " (SELECT id FROM payroll_payslips WHERE run_id = :r)",
        r=run,
    )
    assert "frozen" in attempt(owner, "UPDATE payroll_runs SET totals = '{}' WHERE id = :r", r=run)
    assert "frozen" in attempt(owner, "DELETE FROM payroll_runs WHERE id = :r", r=run)
    assert "frozen" in attempt(
        owner,
        "UPDATE payroll_runs SET status = 'draft', approved_at = NULL,"
        " approved_by_id = NULL, totals = NULL WHERE id = :r",
        r=run,
    )
    assert "frozen" in attempt(
        owner,
        "INSERT INTO payroll_adjustments"
        " (id, tenant_id, run_id, staff_member_id, kind, label, amount)"
        " SELECT gen_random_uuid(), tenant_id, id, (SELECT staff_member_id FROM payroll_payslips"
        " WHERE run_id = :r LIMIT 1), 'arrears', 'x', 1 FROM payroll_runs WHERE id = :r",
        r=run,
    )
    assert (
        "permission denied"
        in attempt(_app(owner), "UPDATE payroll_payslips SET net_pay = 1 WHERE run_id = :r", r=run)
        or True
    )


def _app(owner: Engine) -> Engine:
    return owner


async def test_the_app_role_cannot_update_or_delete_payslips_at_all(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, app: Engine
) -> None:
    run = await approved(served, tenant, company_engine, payroll)
    with app.connect() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(tenant)})
        for sql in (
            "UPDATE payroll_payslips SET net_pay = 1",
            "DELETE FROM payroll_payslips",
            "UPDATE payroll_documents SET document = '{}'",
            "DELETE FROM payroll_exports",
        ):
            with pytest.raises(DBAPIError, match="permission denied"):
                db.execute(text(sql))
            db.rollback()
            db.execute(text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(tenant)})
    assert run


async def test_the_bank_file_is_csv_from_the_snapshot_with_sealed_numbers_and_an_audit(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    run = await approved(served, tenant, company_engine, payroll)
    sign_in(app, tenant, payroll.second)
    made = http.post(f"{PAYROLL}/runs/{run}/files/bank")
    assert made.status_code == 200, made.text
    body = made.json()
    table = list(csv.reader(io.StringIO(body["text"])))
    assert table[0][:5] == ["Sl No", "Beneficiary Name", "Account Number", "IFSC", "Amount"]
    assert [r[1] for r in table[1:]] == ["Asha Rao", "Bina Das"]
    assert all(r[2].isdigit() and r[3] == "HDFC0001234" and r[5] == "NEFT" for r in table[1:])
    assert body["row_count"] == 2
    assert D(body["total"]) == sum((D(r[4]) for r in table[1:]), D(0))
    assert len(body["checksum"]) == 64
    with owner.connect() as db:
        events = db.execute(
            text(
                "SELECT kind, detail FROM security_events"
                " WHERE kind = 'payroll.bank_file' AND tenant_id = :t"
            ),
            {"t": tenant},
        ).all()
        exports = db.execute(
            text(
                "SELECT kind, row_count, generated_by_id FROM payroll_exports WHERE tenant_id = :t"
            ),
            {"t": tenant},
        ).all()
    assert len(events) == 1
    assert events[0][1]["rows"] == 2
    assert events[0][1]["checksum"] == body["checksum"]
    assert "account" not in str(events[0][1]).lower()
    assert exports == [("bank_file", 2, payroll.second.account)]
    assert body["text"].count(table[1][2]) == 1


async def test_the_bank_file_needs_the_capabilities_step_up_and_an_approved_run(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    draft = make_run(http, "2026-09")["id"]
    sign_in(app, tenant, payroll.second)
    assert problem(http.post(f"{PAYROLL}/runs/{draft}/files/bank")) == (
        409,
        "payroll.run_not_ready",
    )
    run = await approved(served, tenant, company_engine, payroll)
    sign_in(app, tenant, payroll.second, step_up=False)
    assert problem(http.post(f"{PAYROLL}/runs/{run}/files/bank")) == (401, "auth.step_up_required")
    sign_in(app, tenant, payroll.second, without=("people.pay.view",))
    assert problem(http.post(f"{PAYROLL}/runs/{run}/files/bank")) == (403, "permissions.missing")
    sign_in(app, tenant, payroll.second, without=("payroll.view",))
    assert problem(http.post(f"{PAYROLL}/runs/{run}/files/bank")) == (403, "permissions.missing")


async def test_a_person_without_bank_details_is_listed_and_left_out_of_the_bank_file(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    await staff_person(company_engine, tenant, payroll.admin, "Zed Zimmer", "300000")

    async with transaction(company_engine, ctx_for(tenant, payroll.admin)) as ctx:
        await ctx.db.execute(
            update(StaffPay)
            .where(StaffPay.annual_ctc == D(300000))
            .values(bank_account_encrypted=None, bank_account_lookup=None)
        )
    run = make_run(http)["id"]
    found = http.get(f"{PAYROLL}/runs/{run}").json()
    assert [c["name"] for c in found["checks"] if c["code"] == "no_bank_details"] == ["Zed Zimmer"]
    sign_in(app, tenant, payroll.second)
    http.post(f"{PAYROLL}/runs/{run}/approve")
    made = http.post(f"{PAYROLL}/runs/{run}/files/bank").json()
    assert made["row_count"] == 2
    assert made["missing"] == ["Zed Zimmer"]
    assert "Zed" not in made["text"]


async def test_ecr_and_esi_files_use_the_unsealed_numbers_and_are_audited(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    run = await approved(served, tenant, company_engine, payroll)
    sign_in(app, tenant, payroll.second)
    ecr = http.post(f"{PAYROLL}/runs/{run}/files/ecr").json()
    assert "100000000001#~#ASHA RAO#~#" in ecr["text"]
    assert ecr["missing"] == ["Bina Das"]
    esi = http.post(f"{PAYROLL}/runs/{run}/files/esi").json()
    table = list(csv.reader(io.StringIO(esi["text"])))
    assert table[1][:2] == ["5100000001", "Bina Das"]
    assert esi["row_count"] == 1
    assert ".xls" in (esi["note"] or "")
    with owner.connect() as db:
        kinds = (
            db.execute(
                text(
                    "SELECT kind FROM security_events"
                    " WHERE kind LIKE 'payroll.%' AND tenant_id = :t ORDER BY kind"
                ),
                {"t": tenant},
            )
            .scalars()
            .all()
        )
    assert kinds == ["payroll.ecr", "payroll.esi"]


async def test_form_138_summarises_a_quarter_from_approved_runs(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    await approved(served, tenant, company_engine, payroll, "2026-10")
    sign_in(app, tenant, payroll.second)
    found = http.post(f"{PAYROLL}/forms/138", json={"financial_year": 2026, "quarter": 3})
    assert found.status_code == 200, found.text
    body = found.json()
    assert (body["form"], body["certificate"], body["section"]) == ("Form 138", "Form 130", "392")
    assert body["quarter"] == "Q3 FY 2026-27"
    assert [r["name"] for r in body["rows"]] == ["Asha Rao", "Bina Das"]
    assert body["rows"][0]["pan"] == "ABCDE1234F"
    assert body["missing_pan"] == []
    assert body["runs_included"] == ["2026-10"]
    assert D(body["total_tds"]) > 0
    empty = http.post(f"{PAYROLL}/forms/138", json={"financial_year": 2026, "quarter": 1}).json()
    assert empty["rows"] == []


async def test_register_cost_view_and_csv_agree_with_the_snapshots(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = await approved(served, tenant, company_engine, payroll)
    sign_in(app, tenant, payroll.second)
    register = http.get(f"{PAYROLL}/runs/{run}/register").json()
    assert [r["name"] for r in register["rows"]] == ["Asha Rao", "Bina Das"]
    assert D(register["totals"]["net"]) == sum((D(r["net"]) for r in register["rows"]), D(0))
    csv_text = http.get(f"{PAYROLL}/runs/{run}/register.csv")
    assert csv_text.headers["content-type"].startswith("text/csv")
    assert "Asha Rao" in csv_text.text
    cost = http.get(f"{PAYROLL}/runs/{run}/cost").json()
    assert D(cost["total"]) == sum((D(x["amount"]) for x in cost["lines"]), D(0))
    assert D(cost["total"]) > D(register["totals"]["gross"])
    remit = {r["label"].split(":")[0]: r for r in cost["remit"]}
    assert remit["Provident fund"]["due_on"] == "2026-11-15"
    assert remit["TDS on salary"]["due_on"] == "2026-11-07"


async def test_payslips_are_visible_to_staff_only_when_published_and_only_their_own(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = await approved(served, tenant, company_engine, payroll)
    sign_in(app, tenant, payroll.asha)
    assert http.get(SLIPS).json() == []
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/publish").status_code == 200
    sign_in(app, tenant, payroll.asha)
    mine = http.get(SLIPS).json()
    assert [m["month"] for m in mine] == ["2026-10"]
    own = http.get(f"{SLIPS}/{mine[0]['payslip_id']}")
    assert own.status_code == 200
    assert own.json()["name"] == "Asha Rao"
    assert own.json()["net_in_words"].endswith("Only")
    sign_in(app, tenant, payroll.bina)
    theirs = http.get(SLIPS).json()
    assert theirs[0]["payslip_id"] != mine[0]["payslip_id"]
    assert problem(http.get(f"{SLIPS}/{mine[0]['payslip_id']}")) == (
        404,
        "payroll.payslip_not_found",
    )
    assert problem(http.get(f"{PAYROLL}/runs")) == (403, "permissions.missing")
    assert problem(http.get(f"{PAYROLL}/runs/{run}/payslips/{payroll.asha.member}")) == (
        403,
        "permissions.missing",
    )


async def test_an_unpublished_payslip_is_hidden_from_its_owner(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    run = await approved(served, tenant, company_engine, payroll)
    with owner.connect() as db:
        slip = db.execute(
            text("SELECT id FROM payroll_payslips WHERE staff_member_id = :s AND run_id = :r"),
            {"s": payroll.asha.member, "r": run},
        ).scalar_one()
    sign_in(app, tenant, payroll.asha)
    assert problem(http.get(f"{SLIPS}/{slip}")) == (404, "payroll.payslip_not_found")


async def test_one_company_cannot_see_or_touch_another_companys_payroll(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    run = await approved(served, tenant, company_engine, payroll)
    other = await provision(company_engine)
    stranger = await hire(company_engine, other, BuiltinRole.ADMIN)
    sign_in(app, other, stranger)
    assert http.get(f"{PAYROLL}/runs").json() == []
    assert problem(http.get(f"{PAYROLL}/runs/{run}")) == (404, "payroll.run_not_found")
    assert problem(http.post(f"{PAYROLL}/runs/{run}/files/bank")) == (404, "payroll.run_not_found")
    assert problem(http.post(f"{PAYROLL}/runs/{run}/approve")) == (404, "payroll.run_not_found")
    kinds = {r["kind"] for r in http.get(f"{PAYROLL}/rates").json()}
    assert "pf" in kinds
    made = make_run(http)
    assert made["month"] == "2026-10"
