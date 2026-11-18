import asyncio
from datetime import date
from decimal import Decimal
from uuid import UUID

import pytest
from pydantic import ValidationError
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone
from tests.conftest import run_jobs
from tests.loans.test_loans import ask, move
from tests.payroll.conftest import (
    OCT,
    PAYROLL,
    Payroll,
    Served,
    ctx_for,
    make_run,
    problem,
    sign_in,
)
from tests.payroll.test_settlement import SETTLE, body, leaver
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict
from titlecrm.modules.loans import queries as loan_queries
from titlecrm.modules.loans.rules import Kind, Move, Status
from titlecrm.modules.loans.schemas import LoanFilter
from titlecrm.modules.payroll import service as payroll_service
from titlecrm.modules.payroll.schemas import (
    AdjustmentCreate,
    DeclarationSet,
    RateCreate,
    RateProposal,
    SettlementCreate,
)

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")


def unconfirm(owner: Engine, tenant: UUID) -> None:
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE payroll_rates SET confirm_with_ca = true, confirmed_at = NULL,"
                " confirmed_by_id = NULL WHERE tenant_id = :t"
            ),
            {"t": tenant},
        )


async def test_a_run_cannot_be_approved_while_a_rate_awaits_the_ca(
    served: Served, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    unconfirm(owner, tenant)
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    refused = http.post(f"{PAYROLL}/runs/{run}/approve")
    assert problem(refused) == (409, "payroll.rates_unconfirmed")
    for row in http.get(f"{PAYROLL}/rates").json():
        if row["confirm_with_ca"]:
            assert http.post(f"{PAYROLL}/rates/{row['id']}/confirm").status_code == 200
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200


async def test_whoever_last_edited_a_rate_cannot_confirm_it(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    esi = next(r for r in http.get(f"{PAYROLL}/rates").json() if r["kind"] == "esi")
    changed = http.post(
        f"{PAYROLL}/rates/{esi['id']}/change",
        json={"settings": {**esi["settings"], "employer_bps": 410}},
    )
    assert changed.status_code == 200
    assert problem(http.post(f"{PAYROLL}/rates/{esi['id']}/confirm")) == (
        403,
        "payroll.rate_own_edit",
    )
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/rates/{esi['id']}/confirm").status_code == 200


async def test_an_added_rate_cannot_be_confirmed_by_its_author(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    made = http.post(
        f"{PAYROLL}/rates/add",
        json={
            "kind": "labour_code",
            "effective_on": "2027-01-01",
            "settings": {"floor_bps": 6000},
            "source_note": "Notification 12",
        },
    ).json()
    assert problem(http.post(f"{PAYROLL}/rates/{made['id']}/confirm")) == (
        403,
        "payroll.rate_own_edit",
    )


async def test_an_approved_run_freezes_the_rate_values_it_used(
    served: Served, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    with owner.connect() as db:
        sources = db.execute(
            text("SELECT rate_sources FROM payroll_runs WHERE id = :r"), {"r": run}
        ).scalar_one()
    esi = next(x for x in sources["rates"] if x["kind"] == "esi")
    assert esi["settings"]["employee_bps"] == 75
    assert all("settings" in x for x in sources["rates"])
    row = next(r for r in http.get(f"{PAYROLL}/rates").json() if r["kind"] == "esi")
    blocked = http.post(
        f"{PAYROLL}/rates/{row['id']}/change",
        json={"settings": {**row["settings"], "employer_bps": 999}},
    )
    assert problem(blocked) == (409, "payroll.rate_in_use")


async def test_publishing_a_run_needs_a_fresh_step_up(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    await run_jobs(company_engine)
    sign_in(app, tenant, payroll.second, step_up=False)
    assert problem(http.post(f"{PAYROLL}/runs/{run}/publish")) == (401, "auth.step_up_required")
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/publish").status_code == 200


async def test_the_publisher_and_creator_of_a_run_cannot_be_rewritten(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    http.post(f"{PAYROLL}/runs/{run}/approve")
    await run_jobs(company_engine)
    http.post(f"{PAYROLL}/runs/{run}/publish")
    for sql in (
        "UPDATE payroll_runs SET published_by_id = :a WHERE id = :r",
        "UPDATE payroll_runs SET created_by_id = :a WHERE id = :r",
    ):
        with owner.connect() as db:
            with pytest.raises(Exception, match="frozen"):
                db.execute(text(sql), {"a": payroll.asha.account, "r": run})
            db.rollback()


async def test_the_person_being_paid_cannot_pay_their_own_settlement(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1), "Pay Self")
    sign_in(app, tenant, payroll.admin)
    settlement = http.post(f"{SETTLE}/add", json=body(who)).json()["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{SETTLE}/{settlement}/approve").status_code == 204
    sign_in(app, tenant, Someone(who.account, who.member, payroll.admin.capabilities))
    paid = http.post(f"{SETTLE}/{settlement}/pay", json={"paid_on": "2026-10-20"})
    assert problem(paid) == (403, "permissions.own_request")


async def test_full_and_final_recovers_the_open_loan_and_closes_it(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1), "Loan Leaver")
    loan = await ask(company_engine, tenant, who, (Kind.ADVANCE, "50000", "10000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    sign_in(app, tenant, payroll.admin)
    without = http.post(f"{SETTLE}/preview", json=body(who)).json()
    assert any(x["amount"] == "-50000.00" and x["code"] == "recovery" for x in without["lines"])
    settlement = http.post(f"{SETTLE}/add", json=body(who)).json()["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{SETTLE}/{settlement}/approve").status_code == 204
    async with transaction(company_engine, ctx_for(tenant, payroll.admin), read_only=True) as ctx:
        [shown] = await loan_queries.loans(ctx, LoanFilter(staff_member_id=who.member))
    assert shown.status is Status.CLOSED
    assert shown.outstanding == D("0.00")
    assert shown.recovered == D("50000.00")


async def test_a_settlement_goes_stale_when_a_loan_changes_after_it_was_drafted(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1), "Late Loan")
    sign_in(app, tenant, payroll.admin)
    settlement = http.post(f"{SETTLE}/add", json=body(who)).json()["id"]
    loan = await ask(company_engine, tenant, who, (Kind.ADVANCE, "20000", "10000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    sign_in(app, tenant, payroll.second)
    stale = http.post(f"{SETTLE}/{settlement}/approve")
    assert problem(stale) == (409, "payroll.settlement_stale")


async def test_a_draft_settlement_that_carries_the_months_salary_cannot_be_discarded_after_the_run(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1), "Mid Month")
    sign_in(app, tenant, payroll.admin)
    settlement = http.post(f"{SETTLE}/add", json=body(who)).json()["id"]
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    sign_in(app, tenant, payroll.admin)
    assert problem(http.post(f"{SETTLE}/{settlement}/discard")) == (
        409,
        "payroll.settlement_needed",
    )


def test_adjustments_and_declarations_refuse_negative_money() -> None:
    with pytest.raises(ValidationError):
        AdjustmentCreate(staff_member_id=UUID(int=1), kind="arrears", label="x", amount=D("-5.00"))
    with pytest.raises(ValidationError):
        AdjustmentCreate(staff_member_id=UUID(int=1), kind="arrears", label="x", amount=D("0.00"))
    with pytest.raises(ValidationError):
        DeclarationSet(staff_member_id=UUID(int=1), financial_year=2026, amount=D("-1.00"))
    assert DeclarationSet(
        staff_member_id=UUID(int=1), financial_year=2026, amount=D("0.00")
    ).amount == D(0)


def test_a_rate_kind_is_bounded() -> None:
    fields = {"effective_on": "2026-04-01", "settings": {}}
    with pytest.raises(ValidationError):
        RateCreate(kind="x" * 61, source_note="n", **fields)
    with pytest.raises(ValidationError):
        RateProposal(kind="x" * 61, **fields)
    assert RateProposal(kind="x" * 60, **fields).kind == "x" * 60


async def test_negative_money_over_http_is_a_422_not_a_500(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    bad = http.post(
        f"{PAYROLL}/runs/{run}/adjustments/add",
        json={
            "staff_member_id": str(payroll.asha.member),
            "kind": "arrears",
            "label": "x",
            "amount": "-5.00",
        },
    )
    assert bad.status_code == 422
    decl = http.post(
        f"{PAYROLL}/declarations/set",
        json={
            "staff_member_id": str(payroll.asha.member),
            "financial_year": 2026,
            "amount": "-5.00",
        },
    )
    assert decl.status_code == 422


async def test_a_second_first_time_settings_save_is_stale_not_a_server_error(
    served: Served, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    with owner.begin() as db:
        db.execute(text("DELETE FROM payroll_settings WHERE tenant_id = :t"), {"t": tenant})
    first = {
        "version": 0,
        "state": "Karnataka",
        "days_basis": "calendar",
        "fixed_days": 26,
        "overtime_base": "gross",
        "standard_day_minutes": 480,
        "encash_leave": True,
        "encashment_divisor": 26,
    }
    assert http.post(f"{PAYROLL}/settings/change", json=first).status_code == 200
    assert problem(http.post(f"{PAYROLL}/settings/change", json=first)) == (
        409,
        "payroll.settings_stale",
    )


@pytest.mark.concurrency
async def test_a_settlement_approved_while_its_month_run_is_approved_waits_and_turns_stale(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    sign_in(app, tenant, payroll.admin)
    run = UUID(make_run(http)["id"])
    approved, release = asyncio.Event(), asyncio.Event()

    async def approve_run() -> None:
        async with transaction(company_engine, ctx_for(tenant, payroll.second)) as ctx:
            await payroll_service.approve_run(ctx, run)
            approved.set()
            await release.wait()

    first = asyncio.create_task(approve_run())
    await approved.wait()
    async with transaction(company_engine, ctx_for(tenant, payroll.admin)) as ctx:
        made = await payroll_service.create_settlement(
            ctx, SettlementCreate.model_validate(body(who))
        )
    assert made.id is not None
    assert made.salary_in_run is False

    async def approve_settlement() -> None:
        async with transaction(company_engine, ctx_for(tenant, payroll.second)) as ctx:
            await payroll_service.approve_settlement(ctx, made.id)

    second = asyncio.create_task(approve_settlement())
    await asyncio.sleep(0.5)
    assert not second.done()
    release.set()
    await first
    with pytest.raises(Conflict) as stale:
        await second
    assert stale.value.code == "payroll.settlement_stale"


@pytest.mark.concurrency
async def test_a_second_settlement_for_the_same_person_at_once_is_a_409(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    drafted, release = asyncio.Event(), asyncio.Event()
    wanted = SettlementCreate.model_validate(body(who))

    async def first_draft() -> None:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin)) as ctx:
            await payroll_service.create_settlement(ctx, wanted)
            drafted.set()
            await release.wait()

    async def second_draft() -> str:
        try:
            async with transaction(company_engine, ctx_for(tenant, payroll.second)) as ctx:
                await payroll_service.create_settlement(ctx, wanted)
        except Conflict as refused:
            return refused.code
        return "made"

    first = asyncio.create_task(first_draft())
    await drafted.wait()
    second = asyncio.create_task(second_draft())
    await asyncio.sleep(0.5)
    release.set()
    await first
    assert await second == "payroll.settlement_exists"


async def test_the_year_to_date_sums_this_financial_years_payslips_up_to_the_month(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    slips = {}
    for month in ("2026-03", "2026-09", OCT):
        sign_in(app, tenant, payroll.admin)
        run = make_run(http, month)["id"]
        sign_in(app, tenant, payroll.second)
        assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
        found = http.get(f"{PAYROLL}/runs/{run}/payslips/{payroll.asha.member}")
        assert found.status_code == 200, found.text
        slips[month] = found.json()
    sep, oct_ = slips["2026-09"], slips[OCT]
    both = (sep, oct_)
    ytd = oct_["year_to_date"]
    assert D(ytd["gross"]) == sum(D(s["gross"]) for s in both)
    assert D(ytd["deductions"]) == sum(D(s["total_deductions"]) for s in both)
    assert D(ytd["net"]) == sum(D(s["net"]) for s in both)
    assert D(ytd["tds"]) == sum(D(s["statutory"]["tds"]["monthly"]) for s in both)
    assert ytd["months"] == 2
    assert sep["year_to_date"]["months"] == 1
    assert slips["2026-03"]["year_to_date"]["months"] == 1
