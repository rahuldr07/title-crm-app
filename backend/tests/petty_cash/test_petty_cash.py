from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from pydantic import ValidationError
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, moment
from tests.payroll.conftest import ctx_for, rename
from tests.petty_cash.conftest import Payroll
from titlecrm.core.database import transaction
from titlecrm.core.errors import Conflict, Forbidden, Problem
from titlecrm.core.schemas import Page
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
        made = await service.create_box(
            ctx,
            BoxCreate(
                name="Front desk",
                custodian_staff_id=keeper.member,
                float_amount=D(5000),
                entry_limit=D(1000),
            ),
        )
    return made.id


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
        made = await service.record_entry(
            ctx, box, EntryCreate(kind=kind, what="Courier", amount=D(amount), **kw)
        )
    return made.id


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
        (3, D("4500.00")),
        (2, D("4549.50")),
        (1, D("5000.00")),
    ]
    assert shown.balance == D("4500.00")
    assert shown.unvouched == 1
    assert shown.count_due


async def test_adding_and_changing_return_the_box_and_the_entry_in_its_ledger_place(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        made = await service.create_box(
            ctx,
            BoxCreate(
                name="Desk",
                custodian_staff_id=payroll.asha.member,
                float_amount=D(5000),
                entry_limit=D(1000),
            ),
        )
        renamed = await service.change_box(ctx, made.id, BoxUpdate(name="Front"))
    assert (made.name, made.balance, renamed.name) == ("Desk", D(0), "Front")
    await post(company_engine, tenant, payroll.admin, made.id, (EntryKind.CREDIT, "900"))
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        early = await service.record_entry(
            ctx,
            made.id,
            EntryCreate.model_validate(
                {"kind": "credit", "what": "Top up", "amount": "100", "occurred_on": "2026-10-10"}
            ),
        )
    assert (early.voucher, early.balance_before, early.balance_after) == (2, D(0), D(100))


async def test_the_ledger_filters_and_pages_in_the_database_and_keeps_its_balances(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    for entry, day in (
        ((EntryKind.CREDIT, "3000"), "2026-10-10"),
        ((EntryKind.DEBIT, "100"), "2026-10-12"),
        ((EntryKind.DEBIT, "200"), "2026-10-14"),
        ((EntryKind.DEBIT, "300"), "2026-10-11"),
    ):
        await post(company_engine, tenant, payroll.admin, box, entry, occurred_on=day)
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        dated = await queries.ledger(
            ctx, box, LedgerFilter.model_validate({"first": "2026-10-11", "last": "2026-10-12"})
        )
        first = await queries.ledger(ctx, box, LedgerFilter(limit=2))
        cursor = {"before_on": str(first[-1].occurred_on), "before_voucher": first[-1].voucher}
        rest = await queries.ledger(ctx, box, LedgerFilter.model_validate(cursor))
    assert [(r.voucher, r.balance_before, r.balance_after) for r in dated] == [
        (2, D("2700.00"), D("2600.00")),
        (4, D("3000.00"), D("2700.00")),
    ]
    assert [r.voucher for r in first + rest] == [3, 2, 4, 1]
    with pytest.raises(ValidationError):
        LedgerFilter.model_validate({"before_voucher": 2})


async def test_counts_page_by_a_cursor(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    async with transaction(company_engine, ctx_for(tenant, payroll.second, NOW)) as ctx:
        made = [await service.record_count(ctx, box, CountCreate(counted=D(n))) for n in (1, 2)]
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        first = await queries.counts(ctx, box, Page(limit=1))
        rest = await queries.counts(
            ctx, box, Page(before_at=first[0].counted_at, before_id=first[0].id)
        )
    assert [c.id for c in first + rest] == [made[1].id, made[0].id]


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
    await rename(company_engine, tenant, payroll.second, "Kiran Shah")
    async with transaction(company_engine, ctx_for(tenant, payroll.second, NOW)) as ctx:
        made = await service.record_count(ctx, box, CountCreate(counted=D(900), note="Short"))
    assert (made.expected, made.variance) == (D("1000.00"), D("-100.00"))
    assert made.counted_by_name == "Kiran Shah"
    async with transaction(
        company_engine, ctx_for(tenant, payroll.admin, NOW), read_only=True
    ) as ctx:
        listed = await queries.counts(ctx, box, Page())
        shown = await queries.box(ctx, box)
    assert [(c.variance, c.counted_by_name) for c in listed] == [(D("-100.00"), "Kiran Shah")]
    assert not shown.count_due
    assert (shown.last_counted_on, shown.last_counted_by_name) == (date(2026, 10, 14), "Kiran Shah")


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


async def test_negative_and_zero_money_is_refused_before_it_reaches_the_database() -> None:
    for bad in ("-1.00", "0.00"):
        with pytest.raises(ValidationError):
            EntryCreate(kind=EntryKind.CREDIT, what="x", amount=D(bad))
        with pytest.raises(ValidationError):
            BoxCreate(
                name="n", custodian_staff_id=UUID(int=1), float_amount=D(1), entry_limit=D(bad)
            )
    with pytest.raises(ValidationError):
        CountCreate(counted=D("-1.00"))
    with pytest.raises(ValidationError):
        BoxCreate(
            name="n", custodian_staff_id=UUID(int=1), float_amount=D("-1.00"), entry_limit=D(1)
        )
    assert CountCreate(counted=D("0.00")).counted == 0


async def test_a_credit_past_the_float_is_refused_in_the_service(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "5000"))
    with pytest.raises(Conflict) as caught:
        await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "0.01"))
    assert caught.value.code == "petty_cash.over_float"


async def test_an_old_entry_is_refused_and_a_backdated_debit_cannot_overdraw_its_day(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    with pytest.raises(Problem) as old:
        await post(
            company_engine,
            tenant,
            payroll.admin,
            box,
            (EntryKind.CREDIT, "10"),
            occurred_on="2026-09-01",
        )
    assert old.value.code == "petty_cash.too_old"
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "500"))
    with pytest.raises(Conflict) as short:
        await post(
            company_engine,
            tenant,
            payroll.admin,
            box,
            (EntryKind.DEBIT, "100"),
            occurred_on="2026-10-12",
        )
    assert short.value.code == "petty_cash.overdrawn_then"


async def test_a_retired_box_takes_no_counts(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        await service.retire_box(ctx, box)
    with pytest.raises(Conflict) as caught:
        async with transaction(company_engine, ctx_for(tenant, payroll.second, NOW)) as ctx:
            await service.record_count(ctx, box, CountCreate(counted=D(0)))
    assert caught.value.code == "petty_cash.retired"


async def test_the_custodian_must_have_a_login_and_cannot_change_while_a_count_is_due(
    company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    box = await open_box(company_engine, tenant, payroll.admin, payroll.asha)
    await post(company_engine, tenant, payroll.admin, box, (EntryKind.CREDIT, "100"))
    with pytest.raises(Problem) as due:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await service.change_box(ctx, box, BoxUpdate(custodian_staff_id=payroll.bina.member))
    assert due.value.code == "petty_cash.count_first"
    async with transaction(company_engine, ctx_for(tenant, payroll.second, NOW)) as ctx:
        await service.record_count(ctx, box, CountCreate(counted=D(100)))
    async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
        await service.change_box(ctx, box, BoxUpdate(custodian_staff_id=payroll.bina.member))
    with owner.begin() as db:
        db.execute(
            text("UPDATE staff_members SET account_id = NULL WHERE id = :m"),
            {"m": payroll.second.member},
        )
    with pytest.raises(Problem) as nologin:
        async with transaction(company_engine, ctx_for(tenant, payroll.admin, NOW)) as ctx:
            await service.change_box(ctx, box, BoxUpdate(custodian_staff_id=payroll.second.member))
    assert nologin.value.code == "petty_cash.custodian_no_account"
