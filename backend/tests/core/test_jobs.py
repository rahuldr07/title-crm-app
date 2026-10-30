import logging
from datetime import date, datetime
from typing import Any
from uuid import UUID, uuid7

import pytest
from procrastinate import JobContext
from procrastinate.jobs import Job
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import run_jobs
from titlecrm.core.context import Actor, RequestContext, Scope, SystemActor
from titlecrm.core.counters import next_number
from titlecrm.core.database import outside_transaction, transaction
from titlecrm.core.jobs import Work, app, defer, retry_stalled, task
from titlecrm.core.models import Counter

SEEN: list[tuple[UUID | None, UUID, date, Counter, Actor]] = []


@task("tests.record")
async def record(work: Work, order: UUID, on: date, kind: Counter) -> None:
    SEEN.append((work.ctx.tenant_id, order, on, kind, work.ctx.actor))
    async with work.write() as ctx:
        await next_number(ctx, Counter.INVOICE)


@task("tests.explode", attempts=1)
async def explode(work: Work) -> None:
    raise LookupError("Key (email)=(asha@k.example)")


async def queue(engine: AsyncEngine, ctx: RequestContext, name: str, **facts: Any) -> None:
    async with transaction(engine, ctx) as scoped:
        await defer(scoped, name, **facts)


async def queue_then_fail(engine: AsyncEngine, ctx: RequestContext) -> None:
    async with transaction(engine, ctx) as scoped:
        await defer(scoped, "tests.record", order=uuid7(), on=date(2026, 1, 1), kind=Counter.ORDER)
        raise LookupError


def jobs_for(owner: Engine, tenant: UUID | None) -> list[tuple[str, str]]:
    with owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT task_name, status::text FROM procrastinate.procrastinate_jobs"
                " WHERE args ->> 'tenant_id' = :tenant ORDER BY id"
            ),
            {"tenant": str(tenant)},
        )
        return [(name, status) for name, status in rows.tuples()]


async def test_a_committed_job_runs_in_its_company_with_typed_facts(
    company_engine: AsyncEngine, ctx: RequestContext, jobs: None
) -> None:
    order = uuid7()
    await queue(
        company_engine, ctx, "tests.record", order=order, on=date(2026, 3, 8), kind=Counter.ORDER
    )
    await run_jobs(company_engine)
    assert (
        ctx.tenant_id,
        order,
        date(2026, 3, 8),
        Counter.ORDER,
        SystemActor("tests.record"),
    ) in SEEN
    async with transaction(company_engine, ctx) as scoped:
        assert await next_number(scoped, Counter.INVOICE) == 2


async def test_a_rolled_back_change_takes_its_job_with_it(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine
) -> None:
    with pytest.raises(LookupError):
        await queue_then_fail(company_engine, ctx)
    assert jobs_for(owner, ctx.tenant_id) == []


@pytest.mark.parametrize(
    ("name", "facts", "error"),
    [
        ("tests.record", {"order": "not-a-uuid"}, TypeError),
        ("tests.record", {"urgent": True}, TypeError),
        ("tests.record", {"note": {"pan": "ABCDE1234F"}}, TypeError),
        ("tests.nothing", {}, ValueError),
        ("tests.record", {"at": datetime.fromisoformat("2026-03-08T02:30")}, TypeError),
    ],
)
async def test_only_registered_jobs_with_typed_facts_are_queued(
    company_engine: AsyncEngine,
    ctx: RequestContext,
    name: str,
    facts: dict[str, object],
    error: type[Exception],
) -> None:
    with pytest.raises(error):
        await queue(company_engine, ctx, name, **facts)


async def test_a_queueing_lock_keeps_one_pending_job(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine
) -> None:
    lock = f"record:{ctx.tenant_id}"
    async with transaction(company_engine, ctx) as scoped:
        for _ in range(2):
            await defer(
                scoped,
                "tests.record",
                queueing_lock=lock,
                order=uuid7(),
                on=date(2026, 1, 1),
                kind=Counter.ORDER,
            )
        assert await next_number(scoped, Counter.ORDER) == 1
    assert jobs_for(owner, ctx.tenant_id) == [("tests.record", "todo")]


async def test_a_job_that_fails_its_last_attempt_is_marked_failed_and_logged(
    company_engine: AsyncEngine,
    ctx: RequestContext,
    owner: Engine,
    jobs: None,
    caplog: pytest.LogCaptureFixture,
) -> None:
    await queue(company_engine, ctx, "tests.explode")
    with caplog.at_level(logging.ERROR, logger="titlecrm.jobs"):
        await run_jobs(company_engine)
    assert jobs_for(owner, ctx.tenant_id) == [("tests.explode", "failed")]
    assert "giving up" in caplog.text
    assert "LookupError" in caplog.text
    assert "asha@k.example" not in caplog.text


async def test_a_job_whose_worker_stopped_is_retried(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine, jobs: None
) -> None:
    await queue(
        company_engine, ctx, "tests.record", order=uuid7(), on=date(2026, 1, 1), kind=Counter.ORDER
    )
    with owner.begin() as db:
        worker = db.execute(
            text(
                "INSERT INTO procrastinate.procrastinate_workers (last_heartbeat)"
                " VALUES (now() - interval '1 hour') RETURNING id"
            )
        ).scalar_one()
        db.execute(
            text(
                "UPDATE procrastinate.procrastinate_jobs SET status = 'doing', worker_id = :worker"
                " WHERE args ->> 'tenant_id' = :tenant"
            ),
            {"worker": worker, "tenant": str(ctx.tenant_id)},
        )
    probe = Job(queue="default", lock=None, queueing_lock=None, task_name="jobs.retry_stalled")
    await retry_stalled(
        JobContext(app=app, job=probe, start_timestamp=0, abort_reason=lambda: None), 0
    )
    assert jobs_for(owner, ctx.tenant_id) == [("tests.record", "todo")]


async def test_outside_systems_refuse_to_run_inside_a_transaction(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    outside_transaction("email")
    with pytest.raises(RuntimeError, match="email was called with a database transaction open"):
        async with transaction(company_engine, ctx):
            outside_transaction("email")


async def test_the_anonymous_scope_cannot_queue_a_job(company_engine: AsyncEngine) -> None:
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("tests.anonymous"))
    with pytest.raises(PermissionError, match="anonymous"):
        await queue(company_engine, anonymous, "tests.explode")


async def test_a_job_that_keeps_killing_its_worker_is_failed_after_its_attempts(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine, jobs: None
) -> None:
    await queue(company_engine, ctx, "tests.explode")
    with owner.begin() as db:
        worker = db.execute(
            text(
                "INSERT INTO procrastinate.procrastinate_workers (last_heartbeat)"
                " VALUES (now() - interval '1 hour') RETURNING id"
            )
        ).scalar_one()
        db.execute(
            text(
                "UPDATE procrastinate.procrastinate_jobs SET status = 'doing', worker_id = :worker"
                " WHERE args ->> 'tenant_id' = :tenant"
            ),
            {"worker": worker, "tenant": str(ctx.tenant_id)},
        )
    probe = Job(queue="default", lock=None, queueing_lock=None, task_name="jobs.retry_stalled")
    await retry_stalled(
        JobContext(app=app, job=probe, start_timestamp=0, abort_reason=lambda: None), 0
    )
    assert jobs_for(owner, ctx.tenant_id) == [("tests.explode", "failed")]
