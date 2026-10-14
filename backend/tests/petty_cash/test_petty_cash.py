from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, moment
from tests.payroll.conftest import ctx_for
from tests.petty_cash.conftest import Payroll
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden, Problem
from titlecrm.modules.petty_cash import queries, service
from titlecrm.modules.petty_cash.rules import EntryKind
from titlecrm.modules.petty_cash.schemas import (
    BoxCreate,
    BoxUpdate,
    CountCreate,
    EntryCreate,
    LedgerFilter,
)

D = Decimal
NOW = moment(date(2026, 10, 14), 11)


async def open_box(engine: AsyncEngine, tenant: UUID, admin: Someone, keeper: Someone) -> UUID:
    async with transaction(engine, ctx_for(tenant, admin, NOW)) as ctx:
        return await service.create_box(
            ctx,
            BoxCreate(
                name="Front desk",
                custodian_staff_id=keeper.member,
                float_amount=D(5000),
                entry_limit=D(1000),
            ),
        )


async def post(
    engine: AsyncEngine,
    tenant: UUID,
    who: Someone,
    box: UUID,
    entry: tuple[EntryKind, str],
    **kw: Any,
) -> UUID:
    kind, amount = entry
    async with transaction(engine, ctx_for(tenant, who, NOW)) as ctx:
        return await service.record_entry(
            ctx, box, EntryCreate(kind=kind, what="Courier", amount=D(amount), **kw)
        )


async def test_the_ledger_numbers_vouchers_and_carries_the_balance(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "5000"))
    await post(
        company_engine, tenant, payroll.admin, box, (EntryKind.DEBIT, "450.50"), receipt=True
    )
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.DEBIT, "49.50"))
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        rows = await queries.ledger(ctx, box, LedgerFilter())
        shown = await queries.box(ctx, box)
    assert [(r.voucher, r.balance_after) for r in rows] == [
        (1, D("5000.00")),
        (2, D("4549.50")),
        (3, D("4500.00")),
    ]
    assert shown.balance == D("4500.00")
    assert shown.unvouched == 1
    assert shown.count_due


async def test_payments_over_the_ceiling_or_the_balance_are_refused(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "1500"))
    with pytest.raises(Conflict) as ceiling:
        await post(company_engine, tenant, payroll.admin, box, (EntryKind.DEBIT, "1000.01"))
    assert ceiling.value.code == "petty_cash.over_limit"
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.DEBIT, "1000"))
    with pytest.raises(Conflict) as drawn:
        await post(company_engine, tenant, payroll.admin, box, (EntryKind.DEBIT, "600"))
    assert drawn.value.code == "petty_cash.overdrawn"


async def test_a_blind_count_records_the_variance_and_the_custodian_cannot_take_it(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "1000"))
    keeper = Someone(
        payroll.asha.account, payroll.asha.member, payroll.asha.capabilities | {"petty_cash.count"}
    )
    with pytest.raises(Problem) as own:
        async with transaction(company_engine, ctx_for(tenant, keeper, NOW)) as ctx:
            await service.record_count(ctx, box, CountCreate(counted=D(900)))
    assert own.value.code == "permissions.own_box"
    async with transaction(company_engine, ctx_for(tenant, payroll.second, NOW)) as ctx:
        made = await service.record_count(ctx, box, CountCreate(counted=D(900), note="Short"))
    assert (made.expected, made.variance) == (D("1000.00"), D("-100.00"))
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        assert [c.variance for c in await queries.counts(ctx, box)] == [D("-100.00")]
        assert not (await queries.box(ctx, box)).count_due


async def test_a_counter_without_the_view_permission_never_sees_the_expected_figure(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "1000"))
    counter = Someone(payroll.bina.account, payroll.bina.member, frozenset({"petty_cash.count"}))
    async with transaction(company_engine, ctx_for(tenant, counter, NOW)) as ctx:
        made = await service.record_count(ctx, box, CountCreate(counted=D(1000)))
    assert made.expected is None
    assert made.variance is None
    assert made.counted == D("1000.00")


async def test_every_action_needs_its_capability(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    with pytest.raises(Forbidden):
        async with transaction(
            company_engine, ctx_for(tenant, payroll.asha, NOW), read_only=True
        ) as ctx:
            await queries.boxes(ctx)
    with pytest.raises(Forbidden):
        await post(company_engine, tenant, payroll.asha, box, (EntryKind.CREDIT, "1"))
    with pytest.raises(Forbidden):
        async with transaction(company_engine, ctx_for(tenant, payroll.asha, NOW)) as ctx:
            await service.change_box(ctx, box, BoxUpdate(name="Mine"))


async def test_a_box_name_is_unique_and_a_box_with_money_cannot_retire(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    with pytest.raises(Conflict) as taken:
        await open_box(company_engine, tenant, payroll.admin, payroll.bina)
    assert taken.value.code == "petty_cash.name_taken"
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "10"))
    with pytest.raises(Conflict) as held:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await service.retire_box(ctx, box)
    assert held.value.code == "petty_cash.not_empty"


async def test_the_ledger_is_append_only(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "10"))
    with pytest.raises(Exception, match="permission denied"):
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await ctx.db.execute(text("UPDATE petty_entries SET amount = 1"))
