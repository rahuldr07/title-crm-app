from datetime import UTC, datetime, time
from uuid import UUID

from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work, task
from titlecrm.core.models import Schedule
from titlecrm.core.schedules import dispatch_due

EVERY_DAY = 0b1111111


@task("tests.nightly")
async def nightly(work: Work) -> None:
    return None


async def schedule(
    engine: AsyncEngine, ctx: RequestContext, job: str, at: time, next_run_at: datetime
) -> None:
    async with transaction(engine, ctx) as scoped:
        scoped.db.add(
            Schedule(
                tenant_id=ctx.tenant_id,
                job=job,
                local_time=at,
                days=EVERY_DAY,
                time_zone="America/New_York",
                next_run_at=next_run_at,
            )
        )


def queued(owner: Engine, tenant: UUID | None, name: str) -> int:
    with owner.connect() as db:
        return db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = :name AND args ->> 'tenant_id' = :tenant"
            ),
            {"name": name, "tenant": str(tenant)},
        ).scalar_one()


async def next_run(
    engine: AsyncEngine, ctx: RequestContext, job: str = "tests.nightly"
) -> datetime:
    async with transaction(engine, ctx) as scoped:
        return (
            await scoped.db.scalars(select(Schedule.next_run_at).where(Schedule.job == job))
        ).one()


async def test_a_due_schedule_queues_its_job_once_and_moves_to_the_next_local_night(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine
) -> None:
    await schedule(
        company_engine, ctx, "tests.nightly", time(2, 0), datetime(2026, 3, 7, 7, tzinfo=UTC)
    )
    now = datetime(2026, 3, 7, 12, tzinfo=UTC)
    await dispatch_due(company_engine, now)
    await dispatch_due(company_engine, now)
    assert queued(owner, ctx.tenant_id, "tests.nightly") == 1
    assert await next_run(company_engine, ctx) == datetime(2026, 3, 8, 7, 0, tzinfo=UTC)


async def test_after_downtime_a_schedule_catches_up_once(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine
) -> None:
    await schedule(
        company_engine, ctx, "tests.nightly", time(2, 0), datetime(2026, 3, 1, 7, tzinfo=UTC)
    )
    await dispatch_due(company_engine, datetime(2026, 3, 10, 12, tzinfo=UTC))
    assert queued(owner, ctx.tenant_id, "tests.nightly") == 1
    assert await next_run(company_engine, ctx) == datetime(2026, 3, 11, 6, 0, tzinfo=UTC)


async def test_one_companys_broken_schedule_does_not_stop_the_others(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine
) -> None:
    await schedule(
        company_engine, ctx, "tests.missing", time(2, 0), datetime(2026, 3, 7, 7, tzinfo=UTC)
    )
    await dispatch_due(company_engine, datetime(2026, 3, 7, 12, tzinfo=UTC))
    assert await next_run(company_engine, ctx, "tests.missing") == datetime(
        2026, 3, 8, 7, 0, tzinfo=UTC
    )


async def test_a_broken_time_zone_does_not_stop_another_companys_schedule(
    company_engine: AsyncEngine, ctx: RequestContext, owner: Engine
) -> None:
    other = RequestContext(
        scope=ctx.scope, actor=ctx.actor, tenant_id=await provision(company_engine)
    )
    await schedule(
        company_engine, ctx, "tests.nightly", time(2, 0), datetime(2026, 3, 7, 6, tzinfo=UTC)
    )
    async with transaction(company_engine, ctx) as scoped:
        await scoped.db.execute(
            text("UPDATE schedules SET time_zone = 'Mars/Olympus' WHERE job = 'tests.nightly'")
        )
    await schedule(
        company_engine, other, "tests.nightly", time(2, 0), datetime(2026, 3, 7, 7, tzinfo=UTC)
    )
    await dispatch_due(company_engine, datetime(2026, 3, 7, 12, tzinfo=UTC))
    assert queued(owner, other.tenant_id, "tests.nightly") == 1
    assert await next_run(company_engine, ctx) == datetime(2026, 3, 8, 12, tzinfo=UTC)
