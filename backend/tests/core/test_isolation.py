from uuid import UUID, uuid7

import pytest
from sqlalchemy import func, select, text
from sqlalchemy.exc import ProgrammingError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from titlecrm.core import database
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.counters import next_number
from titlecrm.core.database import transaction
from titlecrm.core.models import Counter, TenantCounter
from titlecrm.modules.tenants.models import Tenant


def inside(tenant: UUID) -> RequestContext:
    return RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)


ANONYMOUS = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("tests.anonymous"))


async def counters(engine: AsyncEngine, ctx: RequestContext) -> list[UUID]:
    async with transaction(engine, ctx) as scoped:
        return list((await scoped.db.scalars(select(TenantCounter.tenant_id))).all())


@pytest.fixture
async def two(company_engine: AsyncEngine) -> tuple[UUID, UUID]:
    mine, theirs = await provision(company_engine), await provision(company_engine)
    for tenant in (mine, theirs):
        async with transaction(company_engine, inside(tenant)) as ctx:
            await next_number(ctx, Counter.ORDER)
    return mine, theirs


async def test_sees_nothing_at_all_without_a_company(
    company_engine: AsyncEngine, two: tuple[UUID, UUID]
) -> None:
    async with transaction(company_engine, ANONYMOUS) as ctx:
        seen = [
            (await ctx.db.execute(select(func.count()).select_from(model))).scalar_one()
            for model in (Tenant, TenantCounter)
        ]
        logged = (await ctx.db.execute(text("SELECT count(*) FROM audit_log"))).scalar_one()
    assert (*seen, logged) == (0, 0, 0)


async def test_sees_only_the_company_it_is_inside(
    company_engine: AsyncEngine, two: tuple[UUID, UUID]
) -> None:
    mine, _ = two
    assert await counters(company_engine, inside(mine)) == [mine]


async def test_cannot_reach_another_company_by_naming_its_id(
    company_engine: AsyncEngine, two: tuple[UUID, UUID]
) -> None:
    mine, theirs = two
    async with transaction(company_engine, inside(mine)) as ctx:
        rows = await ctx.db.scalars(select(Tenant.id).where(Tenant.id == theirs))
        counted = await ctx.db.scalars(
            select(TenantCounter.id).where(TenantCounter.tenant_id == theirs)
        )
        assert (rows.all(), counted.all()) == ([], [])


async def test_shows_one_company_on_the_tenants_table(
    company_engine: AsyncEngine, two: tuple[UUID, UUID]
) -> None:
    mine, _ = two
    async with transaction(company_engine, inside(mine)) as ctx:
        assert (await ctx.db.scalars(select(Tenant.id))).all() == [mine]


async def smuggle(engine: AsyncEngine, ctx: RequestContext, into: UUID) -> None:
    async with transaction(engine, ctx) as scoped:
        scoped.db.add(TenantCounter(tenant_id=into, kind=Counter.INVOICE, value=1))
        await scoped.db.flush()


@pytest.mark.parametrize("scope", ["other company", "no company"])
async def test_refuses_a_row_for_another_company(
    company_engine: AsyncEngine, two: tuple[UUID, UUID], scope: str
) -> None:
    mine, theirs = two
    ctx = inside(mine) if scope == "other company" else ANONYMOUS
    with pytest.raises(ProgrammingError, match="row-level security"):
        await smuggle(company_engine, ctx, theirs)


async def test_cannot_update_or_delete_another_companys_rows(
    company_engine: AsyncEngine, two: tuple[UUID, UUID]
) -> None:
    mine, theirs = two
    async with transaction(company_engine, inside(mine)) as ctx:
        updated = await ctx.db.execute(
            text("UPDATE tenant_counters SET value = 99 WHERE tenant_id = :t RETURNING id"),
            {"t": theirs},
        )
        deleted = await ctx.db.execute(
            text("DELETE FROM tenant_counters WHERE tenant_id = :t RETURNING id"), {"t": theirs}
        )
        assert (updated.all(), deleted.all()) == ([], [])
    assert await counters(company_engine, inside(theirs)) == [theirs]


async def test_the_company_does_not_leak_onto_the_pooled_connection(app_url: str) -> None:
    engine = database.create_engine(app_url)
    try:
        tenant = await provision(engine)
        async with transaction(engine, inside(tenant)) as ctx:
            await next_number(ctx, Counter.ORDER)
            await ctx.set_command("counters.probe", "leak check")
            used = (await ctx.db.execute(text("SELECT pg_backend_pid()"))).scalar_one()
        async with engine.connect() as bare:
            reused = (await bare.execute(text("SELECT pg_backend_pid()"))).scalar_one()
            seen = (await bare.execute(text("SELECT count(*) FROM tenant_counters"))).scalar_one()
            left = (
                await bare.execute(
                    text(
                        "SELECT current_setting('app.tenant_id', true),"
                        " current_setting('app.command', true)"
                    )
                )
            ).one()
        assert (reused, seen, tuple(left)) == (used, 0, ("", ""))
    finally:
        await engine.dispose()
