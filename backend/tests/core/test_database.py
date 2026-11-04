import asyncio
from uuid import uuid7

import psycopg
import pytest
from psycopg import sql
from sqlalchemy import Engine, text
from sqlalchemy.exc import InternalError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import OWNER, Cluster
from titlecrm.core import database
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.counters import next_number
from titlecrm.core.database import lock_assignment, refuse_privileged_role, transaction
from titlecrm.core.errors import Forbidden
from titlecrm.core.models import Counter


def test_a_company_context_needs_a_tenant_and_only_it_has_one() -> None:
    with pytest.raises(ValueError, match="tenant"):
        RequestContext(scope=Scope.TENANT, actor=SystemActor("x"))
    with pytest.raises(ValueError, match="tenant"):
        RequestContext(scope=Scope.PLATFORM, actor=SystemActor("x"), tenant_id=uuid7())


def test_require_names_the_missing_capability(ctx: RequestContext) -> None:
    ctx.require("orders.create")
    with pytest.raises(Forbidden, match=r"payroll\.approve"):
        ctx.require("payroll.approve")


def test_a_context_without_a_transaction_has_no_db(ctx: RequestContext) -> None:
    with pytest.raises(RuntimeError, match="no transaction"):
        _ = ctx.db


async def test_the_session_runs_in_utc(company_engine: AsyncEngine, ctx: RequestContext) -> None:
    async with transaction(company_engine, ctx) as scoped:
        zone = (await scoped.db.execute(text("SHOW TimeZone"))).scalar_one()
        lock = (await scoped.db.execute(text("SHOW lock_timeout"))).scalar_one()
    assert (zone, lock) == ("UTC", "5s")


async def test_the_command_reason_actor_and_request_reach_the_audit_log(
    company_engine: AsyncEngine,
) -> None:
    tenant, admin = uuid7(), uuid7()
    platform = RequestContext(scope=Scope.PLATFORM, actor=UserActor(admin))
    async with transaction(company_engine, platform) as scoped:
        await scoped.set_command("tenants.provision", "signed the contract")
        await scoped.db.execute(
            text("SELECT provision_tenant(:id, :slug, 'Audited')"),
            {"id": tenant, "slug": tenant.hex},
        )
    inside = RequestContext(scope=Scope.TENANT, actor=UserActor(admin), tenant_id=tenant)
    async with transaction(company_engine, inside) as scoped:
        row = (
            await scoped.db.execute(
                text(
                    "SELECT command, reason, actor_id, request_id FROM audit_log WHERE row_id = :id"
                ),
                {"id": tenant},
            )
        ).one()
    assert tuple(row) == ("tenants.provision", "signed the contract", admin, platform.request_id)


async def write_read_only(engine: AsyncEngine, ctx: RequestContext) -> None:
    async with transaction(engine, ctx, read_only=True) as scoped:
        await next_number(scoped, Counter.ORDER)


async def lock_after_write(engine: AsyncEngine, ctx: RequestContext) -> None:
    async with transaction(engine, ctx) as scoped:
        await next_number(scoped, Counter.ORDER)
        await lock_assignment(scoped)


async def test_a_read_only_transaction_refuses_writes(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    with pytest.raises(InternalError, match="read-only transaction"):
        await write_read_only(company_engine, ctx)


async def test_the_assignment_lock_must_come_first(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    async with transaction(company_engine, ctx) as scoped:
        await lock_assignment(scoped)
    with pytest.raises(RuntimeError, match="must come before"):
        await lock_after_write(company_engine, ctx)


@pytest.mark.concurrency
async def test_the_assignment_lock_serialises_one_company(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    order: list[str] = []
    held = asyncio.Event()
    release = asyncio.Event()

    async def first() -> None:
        async with transaction(company_engine, ctx) as scoped:
            await lock_assignment(scoped)
            held.set()
            await release.wait()
            order.append("first")

    async def second() -> None:
        await held.wait()
        async with transaction(company_engine, ctx) as scoped:
            await lock_assignment(scoped)
            order.append("second")

    tasks = [asyncio.create_task(first()), asyncio.create_task(second())]
    await held.wait()
    await asyncio.sleep(0.3)
    assert order == []
    release.set()
    await asyncio.gather(*tasks)
    assert order == ["first", "second"]


async def test_the_app_role_passes_the_startup_check(company_engine: AsyncEngine) -> None:
    await refuse_privileged_role(company_engine)


async def test_the_owner_role_is_refused_at_startup(owner_url: str) -> None:
    engine = database.create_engine(owner_url)
    try:
        with pytest.raises(RuntimeError, match="bypasses row-level security"):
            await refuse_privileged_role(engine)
    finally:
        await engine.dispose()


async def test_a_member_of_the_owner_role_is_refused_at_startup(
    cluster: Cluster, owner: Engine
) -> None:
    with psycopg.connect(cluster.url("postgres", "postgres"), autocommit=True) as admin:
        admin.execute(
            sql.SQL("CREATE ROLE {} LOGIN PASSWORD {} IN ROLE {}").format(
                sql.Identifier("owner_member"), sql.Literal("owner_member"), sql.Identifier(OWNER)
            )
        )
    engine = database.create_engine(cluster.url("owner_member", "titlecrm"))
    try:
        with pytest.raises(RuntimeError, match="bypasses row-level security"):
            await refuse_privileged_role(engine)
    finally:
        await engine.dispose()


def test_require_member_wants_a_signed_in_company_member() -> None:
    RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=uuid7()).require_member()
    for outside in (
        RequestContext(scope=Scope.TENANT, actor=SystemActor("x"), tenant_id=uuid7()),
        RequestContext(scope=Scope.PLATFORM, actor=UserActor(uuid7())),
    ):
        with pytest.raises(Forbidden, match="member"):
            outside.require_member()
