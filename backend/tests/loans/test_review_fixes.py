from datetime import UTC, date, datetime
from decimal import Decimal
from time import monotonic
from uuid import UUID, uuid7

import pytest
from pydantic import ValidationError
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.loans.test_loans import AUG, ask, move
from tests.payroll.conftest import (
    OCT,
    PAYROLL,
    Payroll,
    Served,
    ctx_for,
    problem,
    set_member,
    sign_in,
)
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.modules.loans import perquisites_for, queries, service
from titlecrm.modules.loans.rules import Kind, Move
from titlecrm.modules.loans.schemas import PreviewCreate, RequestCreate
from titlecrm.modules.payroll import loading

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")


async def test_a_huge_preview_with_a_tiny_instalment_answers_at_once_without_a_schedule(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    started = monotonic()
    async with transaction(
        company_engine, ctx_for(tenant, payroll.asha, AUG), read_only=True
    ) as ctx:
        shown = await queries.preview(
            ctx,
            PreviewCreate(kind=Kind.LOAN, amount=D("999999999999.00"), emi=D("0.01")),
        )
    assert monotonic() - started < 5
    assert not shown.allowed
    assert shown.schedule == []
    assert shown.months == 0


async def test_a_preview_within_the_policy_still_lists_its_schedule(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    async with transaction(
        company_engine, ctx_for(tenant, payroll.asha, AUG), read_only=True
    ) as ctx:
        shown = await queries.preview(
            ctx, PreviewCreate(kind=Kind.LOAN, amount=D("100000"), emi=D("10000"))
        )
    assert shown.allowed
    assert shown.months == 10


async def test_the_preview_month_follows_the_staff_zone_not_utc(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    late = datetime(2026, 8, 31, 20, 0, tzinfo=UTC)
    async with transaction(
        company_engine, ctx_for(tenant, payroll.asha, late), read_only=True
    ) as ctx:
        shown = await queries.preview(
            ctx, PreviewCreate(kind=Kind.ADVANCE, amount=D("10000"), emi=D("5000"))
        )
    assert [r.period for r in shown.schedule] == ["2026-10", "2026-11"]


@pytest.mark.parametrize("amount", ["0.00", "-5.00"])
def test_loan_amounts_and_instalments_must_be_more_than_zero(amount: str) -> None:
    with pytest.raises(ValidationError):
        PreviewCreate(kind=Kind.LOAN, amount=D("1000"), emi=D(amount))
    with pytest.raises(ValidationError):
        RequestCreate(kind=Kind.LOAN, amount=D(amount), emi=D("100"), note="x")


async def test_the_borrower_cannot_pause_or_resume_their_own_loan(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    await set_member(company_engine, tenant, payroll.second, payroll.admin, "600000")
    loan = await ask(company_engine, tenant, payroll.admin, (Kind.ADVANCE, "10000", "5000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    with pytest.raises(Problem) as paused:
        await move(company_engine, tenant, payroll.admin, loan, Move.PAUSE)
    assert paused.value.code == "permissions.own_request"
    await move(company_engine, tenant, payroll.second, loan, Move.PAUSE)
    with pytest.raises(Problem) as resumed:
        await move(company_engine, tenant, payroll.admin, loan, Move.RESUME)
    assert resumed.value.code == "permissions.own_request"
    await move(company_engine, tenant, payroll.second, loan, Move.RESUME)


async def test_recoveries_never_total_more_than_the_loan(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "6000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    run = UUID(int=9)
    for period in ("2026-10", "2026-11", "2026-12", "2027-01"):
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
            await service.record_recoveries(ctx, period, run, [payroll.asha.member])
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT period, amount FROM loan_recoveries WHERE loan_id = :l ORDER BY period"),
            {"l": loan},
        ).all()
    assert [(r[0], r[1]) for r in rows] == [("2026-10", D("6000.00")), ("2026-11", D("4000.00"))]


async def test_the_loan_perquisite_is_taxable_only_and_raises_the_run_tds(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = http.post(f"{PAYROLL}/runs/add", json={"month": OCT}).json()["id"]

    def row() -> dict[str, str]:
        live = http.get(f"{PAYROLL}/runs/{run}").json()
        return next(p for p in live["people"] if p["staff_member_id"] == str(payroll.asha.member))

    before = row()
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.LOAN, "100000", "10000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    sign_in(app, tenant, payroll.admin)
    after = row()
    assert after["gross"] == before["gross"]
    assert D(after["tds"]) > D(before["tds"])
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        found = await perquisites_for(ctx, "2026-10", [payroll.asha.member])
    assert found == {payroll.asha.member: D("750.00")}


async def test_an_earlier_months_perquisite_counts_in_the_years_taxable_gross(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.LOAN, "100000", "10000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    sign_in(app, tenant, payroll.admin)
    run = http.post(f"{PAYROLL}/runs/add", json={"month": "2026-09"}).json()["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    people = http.get(f"{PAYROLL}/runs/{run}").json()["people"]
    gross = next(D(p["gross"]) for p in people if p["staff_member_id"] == str(payroll.asha.member))
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        known = await loading.known_slips(ctx, [payroll.asha.member], date(2026, 10, 1))
    assert known[payroll.asha.member][date(2026, 9, 1)].gross == gross + D("750.00")


async def test_an_advance_carries_no_perquisite(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    loan = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "30000", "10000"))
    await move(company_engine, tenant, payroll.second, loan, Move.APPROVE)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        assert await perquisites_for(ctx, "2026-10", [payroll.asha.member]) == {}


async def test_full_and_final_books_each_loan_in_its_own_first_free_month(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    free = await ask(company_engine, tenant, payroll.asha, (Kind.LOAN, "100000", "10000"))
    await move(company_engine, tenant, payroll.second, free, Move.APPROVE)
    taken = await ask(company_engine, tenant, payroll.asha, (Kind.ADVANCE, "10000", "5000"))
    await move(company_engine, tenant, payroll.second, taken, Move.APPROVE)
    await move(company_engine, tenant, payroll.second, free, Move.PAUSE)
    run = uuid7()
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, AUG)) as ctx:
        await service.record_recoveries(ctx, "2026-10", run, [payroll.asha.member])
        await service.close_with_settlement(ctx, payroll.asha.member, "2026-10", run)
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT loan_id, period FROM loan_recoveries WHERE run_id = :r"), {"r": run}
        ).all()
    assert set(rows) == {(taken, "2026-10"), (taken, "2026-11"), (free, "2026-10")}


async def test_the_loan_list_pages_by_a_cursor(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.asha)
    for kind in ("loan", "advance"):
        body = {"kind": kind, "amount": "10000.00", "emi": "5000.00", "note": "Rent"}
        made = http.post("/api/loans/add", json=body)
        assert (made.status_code, made.json()["kind"], made.json()["status"]) == (
            201,
            kind,
            "requested",
        )
    every = http.get("/api/loans").json()
    first = http.get("/api/loans", params={"limit": 1}).json()
    cursor = {"before_at": first[0]["requested_at"], "before_id": first[0]["id"]}
    rest = http.get("/api/loans", params=cursor).json()
    assert [x["kind"] for x in every] == ["advance", "loan"]
    assert first + rest == every
    assert problem(http.get("/api/loans", params={"before_id": first[0]["id"]}))[0] == 422
    assert problem(http.get("/api/loans", params={"limit": 201}))[0] == 422
