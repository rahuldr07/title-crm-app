from datetime import date
from decimal import Decimal
from uuid import UUID

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, moment
from tests.conftest import run_jobs
from tests.loans.conftest import Payroll, Served
from tests.payroll.conftest import OCT, PAYROLL, ctx_for, set_member, sign_in
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden, NotFound, Problem
from titlecrm.modules.loans import queries, service
from titlecrm.modules.loans.rules import Kind, Move
from titlecrm.modules.loans.schemas import (
    LoanFilter,
    MoveCreate,
    PreviewCreate,
    RequestCreate,
    SettingsUpdate,
)

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")
AUG = moment(date(2026, 8, 20), 11)


async def ask(
    engine: AsyncEngine, tenant: UUID, who: Someone, terms: tuple[Kind, str, str]
) -> UUID:
    kind, amount, emi = terms
    async with transaction(engine, ctx_for(tenant, who, AUG)) as ctx:
        made = await service.create_request(
            ctx, RequestCreate(kind=kind, amount=D(amount), emi=D(emi), note="Rent deposit")
        )
    return made.id


async def move(engine: AsyncEngine, tenant: UUID, who: Someone, loan: UUID, how: Move) -> None:
    async with transaction(engine, ctx_for(tenant, who, AUG)) as ctx:
        await service.move_loan(ctx, loan, MoveCreate(move=how))


async def test_the_limit_preview_reads_the_ctc_on_the_staff_record(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    async with transaction(
        company_engine, ctx_for(tenant, payroll.asha, AUG), read_only=True
    ) as ctx:
        shown = await queries.limit(ctx, Kind.ADVANCE, None)
        previewed = await queries.preview(
            ctx, PreviewCreate(kind=Kind.LOAN, amount=D("500000"), emi=D("50000"))
        )
    assert shown.monthly_pay == D("150000.00")
    assert shown.limit == D("75000.00")
    assert not previewed.allowed
    assert [p.code for p in previewed.problems] == ["loans.over_limit"]
    assert previewed.months == 0
    assert previewed.schedule == []


async def test_a_request_over_the_limit_is_refused_and_writes_nothing(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    with pytest.raises(Problem) as caught:
        await ask(company_engine, tenant, payroll.bina, (Kind.ADVANCE, "20000.01", "5000"))
    assert caught.value.code == "loans.over_limit"
    async with transaction(
        company_engine, ctx_for(tenant, payroll.bina, AUG), read_only=True
    ) as ctx:
        assert await queries.loans(ctx, LoanFilter()) == []


async def test_only_one_loan_and_one_advance_may_be_open(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    await ask(company_engine, tenant, payroll.asha, (Kind.LOAN, "100000", "10000"))
    await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "5000"))
    with pytest.raises(Conflict) as caught:
        await ask(company_engine, tenant, payroll.asha, (Kind.LOAN, "5000", "1000"))
    assert caught.value.code == "loans.already_open"


async def test_nobody_decides_their_own_request_and_deciding_needs_the_capability(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    await set_member(company_engine, tenant, payroll.second, payroll.admin, "600000")
    loan = await ask(company_engine, tenant, payroll.admin, (Kind.ADVANCE, "10000", "5000"))
    with pytest.raises(Problem) as own:
        await move(company_engine, tenant, payroll.admin, loan, Move.APPROVE)
    assert own.value.code == "permissions.own_request"
    with pytest.raises(Forbidden) as missing:
        await move(company_engine, tenant, payroll.asha, loan, Move.APPROVE)
    assert missing.value.code == "permissions.missing"
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    with pytest.raises(Conflict) as again:
        await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    assert again.value.code == "loans.state"


async def test_a_person_sees_only_their_own_loans(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    mine = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "5000"))
    theirs = await ask(company_engine, tenant, payroll.bina, (Kind.ADVANCE, "5000", "5000"))
    async with transaction(
        company_engine, ctx_for(tenant, payroll.asha, AUG), read_only=True
    ) as ctx:
        listed = await queries.loans(ctx, LoanFilter())
        assert [x.id for x in listed] == [mine]
        with pytest.raises(Forbidden):
            await queries.loans(ctx, LoanFilter(staff_member_id=payroll.bina.member))
        with pytest.raises(NotFound):
            await queries.detail(ctx, theirs)
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, AUG), read_only=True
    ) as ctx:
        assert len(await queries.loans(ctx, LoanFilter())) == 2


async def test_settings_change_the_limits(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        saved = await service.change_settings(
            ctx,
            SettingsUpdate(
                advance_bps_of_monthly=2500,
                loan_bps_of_monthly=20000,
                max_months=12,
                benchmark_bps=1000,
                perquisite_exempt_below=D(20000),
                benchmark_note="Checked",
            ),
        )
    assert saved.saved
    with pytest.raises(Problem) as caught:
        await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "40000", "10000"))
    assert caught.value.code == "loans.over_limit"


async def test_the_emi_flows_into_the_run_is_recovered_once_and_closes_the_loan(
    served: Served,
    company_engine: AsyncEngine,
    tenant: UUID,
    payroll: Payroll,
    owner: Engine,
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = http.post(f"{PAYROLL}/runs/add", json={"month": OCT}).json()["id"]

    def deductions() -> Decimal:
        live = http.get(f"{PAYROLL}/runs/{run}").json()
        row = next(p for p in live["people"] if p["staff_member_id"] == str(payroll.asha.member))
        return Decimal(row["deductions"])

    before = deductions()
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "6000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    sign_in(app, tenant, payroll.admin)
    assert deductions() == before + D("6000.00")
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    with owner.connect() as db:
        recovered = db.execute(
            text("SELECT period, amount, run_id FROM loan_recoveries WHERE loan_id = :l"),
            {"l": loan},
        ).all()
        slip = db.execute(
            text(
                "SELECT outputs->'totals' FROM payroll_payslips"
                " WHERE run_id = :r AND staff_member_id = :m"
            ),
            {"r": run, "m": payroll.asha.member},
        ).scalar_one()
    assert [(r[0], r[1], str(r[2])) for r in recovered] == [("2026-10", D("6000.00"), run)]
    assert slip is not None
    await run_jobs(company_engine)
    sign_in(app, tenant, payroll.asha)
    detail = http.get(f"/api/loans/{loan}").json()
    assert detail["loan"]["recovered"] == "6000.00"
    assert detail["loan"]["outstanding"] == "4000.00"
    assert [r["paid"] for r in detail["schedule"]] == [True, False]


async def test_the_list_names_the_month_the_next_instalment_comes_off(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "6000"))

    async def shown() -> str | None:
        async with transaction(
            company_engine, ctx_for(tenant, payroll.asha, AUG), read_only=True
        ) as ctx:
            [found] = await queries.loans(ctx, LoanFilter())
        return found.next_period

    assert await shown() == "2026-09"
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    assert await shown() == "2026-09"
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        await service.record_recoveries(ctx, "2026-09", UUID(int=7), [payroll.asha.member])
    assert await shown() == "2026-10"
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        await service.record_recoveries(ctx, "2026-10", UUID(int=7), [payroll.asha.member])
    assert await shown() is None


async def test_a_recovery_is_unique_per_loan_and_period(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "6000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    run = UUID(int=7)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        first = await service.record_recoveries(ctx, "2026-10", run, [payroll.asha.member])
        second = await service.record_recoveries(ctx, "2026-10", run, [payroll.asha.member])
        later = await service.record_recoveries(ctx, "2026-11", run, [payroll.asha.member])
    assert (first, second, later) == (1, 0, 1)
    with owner.connect() as db:
        status = db.execute(
            text("SELECT status FROM loans WHERE id = :l"), {"l": loan}
        ).scalar_one()
    assert status == "closed"


async def test_a_paused_loan_takes_nothing_and_a_loan_taken_this_month_waits(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "5000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        assert await service.deductions_for(ctx, "2026-08", [payroll.asha.member]) == {}
        assert len(await service.deductions_for(ctx, "2026-09", [payroll.asha.member])) == 1
    await move(company_engine, tenant, payroll.second, loan, Move.PAUSE)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        assert await service.deductions_for(ctx, "2026-09", [payroll.asha.member]) == {}


async def test_withdrawing_someone_elses_loan_answers_not_found_in_any_state(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "5000"))
    await move(company_engine, tenant, payroll.second, loan, Move.REJECT)
    async with transaction(company_engine, ctx_for(tenant, payroll.bina, AUG)) as ctx:
        with pytest.raises(NotFound) as hidden:
            await service.withdraw_loan(ctx, loan, MoveCreate(move=Move.CANCEL))
    assert hidden.value.code == "loans.not_found"
