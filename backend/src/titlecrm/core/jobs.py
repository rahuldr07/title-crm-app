import logging
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import date, datetime
from enum import StrEnum
from functools import cache
from typing import Any, cast
from uuid import UUID

from procrastinate import App, JobContext, PsycopgConnector, RetryStrategy
from procrastinate.exceptions import AlreadyEnqueued
from procrastinate.jobs import Job
from procrastinate.types import JSONValue
from psycopg_pool import AsyncConnectionPool
from pydantic import ConfigDict, validate_call
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import OPTIONS, create_engine, transaction

log = logging.getLogger("titlecrm.jobs")

type Fact = UUID | int | date | datetime | StrEnum
type JobFunction = Callable[..., Awaitable[None]]

ENGINE: ContextVar[AsyncEngine | None] = ContextVar("jobs_engine", default=None)
STALLED_AFTER_SECONDS = 120


def _pool(**options: Any) -> AsyncConnectionPool:
    return AsyncConnectionPool(
        conninfo=settings().database_url.get_secret_value(),
        kwargs={"options": OPTIONS},
        **options,
    )


app = App(connector=PsycopgConnector(pool_factory=_pool))


@dataclass(frozen=True, slots=True)
class Work:
    ctx: RequestContext
    engine: AsyncEngine

    def read(self) -> AbstractAsyncContextManager[RequestContext]:
        return transaction(self.engine, self.ctx, read_only=True)

    def write(self) -> AbstractAsyncContextManager[RequestContext]:
        return transaction(self.engine, self.ctx)


@cache
def default_engine() -> AsyncEngine:
    return create_engine(settings().database_url.get_secret_value())


def task(
    name: str, *, queue: str = "default", attempts: int = 5
) -> Callable[[JobFunction], JobFunction]:
    def register(function: JobFunction) -> JobFunction:
        checked = validate_call(config=ConfigDict(arbitrary_types_allowed=True))(function)

        async def run(context: JobContext, tenant_id: str | None, **facts: Any) -> None:
            job = context.job
            ctx = RequestContext(
                scope=Scope.TENANT if tenant_id else Scope.PLATFORM,
                actor=SystemActor(name),
                tenant_id=UUID(tenant_id) if tenant_id else None,
                request_id=f"job_{job.id}",
            )
            try:
                await checked(Work(ctx, ENGINE.get() or default_engine()), **facts)
            except Exception:
                final = job.attempts + 1 >= attempts
                log.exception(
                    "job %s %s failed on attempt %s%s",
                    name,
                    job.id,
                    job.attempts + 1,
                    "; giving up" if final else "; will retry",
                )
                raise

        app.task(
            name=name,
            queue=queue,
            pass_context=True,
            retry=RetryStrategy(max_attempts=attempts - 1, exponential_wait=5)
            if attempts > 1
            else False,
        )(run)
        return function

    return register


def _encode(name: str, key: str, value: object) -> str | int:
    if isinstance(value, bool) or not isinstance(value, UUID | int | date | datetime | StrEnum):
        raise TypeError(f"{name}: {key} is a {type(value).__name__}, not a typed fact")
    if isinstance(value, StrEnum):
        return value.value
    if isinstance(value, int):
        return value
    return value.isoformat() if isinstance(value, date | datetime) else str(value)


async def defer(
    ctx: RequestContext, name: str, *, queueing_lock: str | None = None, **facts: Fact
) -> None:
    registered = app.tasks.get(name)
    if registered is None:
        raise ValueError(f"no job is registered as {name}")
    arguments: dict[str, JSONValue] = {
        key: _encode(name, key, value) for key, value in facts.items()
    }
    arguments["tenant_id"] = str(ctx.tenant_id) if ctx.tenant_id else None
    job = Job(
        queue=registered.queue,
        priority=registered.priority,
        lock=None,
        queueing_lock=queueing_lock,
        task_name=name,
        task_kwargs=arguments,
    )
    raw = (await (await ctx.db.connection()).get_raw_connection()).driver_connection
    if raw is None:
        raise RuntimeError("the session has no database connection")
    try:
        async with raw.transaction():
            await app.job_manager.defer_job_async(job, connection=raw)
    except AlreadyEnqueued:
        log.info("job %s already queued under %s", name, queueing_lock)


async def retry_stalled(context: JobContext, timestamp: int) -> None:
    manager = context.app.job_manager
    for job in await manager.get_stalled_jobs(seconds_since_heartbeat=STALLED_AFTER_SECONDS):
        log.warning("retrying job %s %s after its worker stopped", job.task_name, job.id)
        await manager.retry_job(job)


app.periodic(cron="*/5 * * * *")(
    cast(
        "Any",
        app.task(name="jobs.retry_stalled", queueing_lock="jobs.retry_stalled", pass_context=True)(
            retry_stalled
        ),
    )
)
