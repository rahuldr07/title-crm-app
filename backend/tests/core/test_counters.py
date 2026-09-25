import asyncio

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from titlecrm.core.context import RequestContext
from titlecrm.core.counters import next_number
from titlecrm.core.database import transaction
from titlecrm.core.models import Counter


async def take(engine: AsyncEngine, ctx: RequestContext, kind: Counter = Counter.ORDER) -> int:
    async with transaction(engine, ctx) as scoped:
        return await next_number(scoped, kind)


async def test_numbers_run_from_one_without_gaps_per_company_and_kind(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    orders = [await take(company_engine, ctx) for _ in range(3)]
    invoices = [await take(company_engine, ctx, Counter.INVOICE) for _ in range(2)]
    other = RequestContext(
        scope=ctx.scope, actor=ctx.actor, tenant_id=await provision(company_engine)
    )
    assert (orders, invoices, await take(company_engine, other)) == ([1, 2, 3], [1, 2], 1)


async def take_then_fail(engine: AsyncEngine, ctx: RequestContext) -> None:
    async with transaction(engine, ctx) as scoped:
        await next_number(scoped, Counter.ORDER)
        raise LookupError


async def test_a_rolled_back_number_is_handed_out_again(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    await take(company_engine, ctx)
    with pytest.raises(LookupError):
        await take_then_fail(company_engine, ctx)
    assert await take(company_engine, ctx) == 2


@pytest.mark.concurrency
async def test_concurrent_takers_get_distinct_numbers(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    numbers = await asyncio.gather(*(take(company_engine, ctx) for _ in range(8)))
    assert sorted(numbers) == list(range(1, 9))
