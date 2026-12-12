import logging
from collections.abc import Awaitable, Callable
from contextlib import AbstractAsyncContextManager
from contextvars import ContextVar
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from enum import StrEnum
from functools import cache
from typing import Any, cast
from uuid import UUID

import structlog
from procrastinate import App, JobContext, PsycopgConnector, RetryStrategy
from procrastinate.exceptions import AlreadyEnqueued
from procrastinate.jobs import Job, Status
from procrastinate.types import JSONValue
from psycopg_pool import AsyncConnectionPool
from pydantic import ConfigDict, validate_call
from sqlalchemy import ColumnElement, String, column, exists, literal_column, table
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncEngine
from sqlalchemy.orm import InstrumentedAttribute

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, platform_context
from titlecrm.core.database import OPTIONS, create_engine, transaction
from titlecrm.core.models import JobFailure

log = logging.getLogger("titlecrm.jobs")

type Fact = UUID | int | date | datetime | StrEnum
type JobFunction = Callable[..., Awaitable[None]]
type GiveUp = Callable[["Work", dict[str, Any], str], Awaitable[None]]
type PeriodicFunction = Callable[[JobContext, int], Awaitable[None]]

ENGINE: ContextVar[AsyncEngine | None] = ContextVar("jobs_engine", default=None)
STALLED_AFTER_SECONDS = 120
ERROR_LENGTH = 500
ATTEMPTS: dict[str, int] = {}
GIVE_UPS: dict[str, GiveUp] = {}
JOBS = table(
    "procrastinate_jobs",
    column("task_name"),
    column("status"),
    column("args", JSONB),
    schema="procrastinate",
)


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


def current_engine() -> AsyncEngine:
    return ENGINE.get() or default_engine()


async def give_up(name: str, work: Work, facts: dict[str, Any], error: str) -> None:
    handler = GIVE_UPS.get(name)
    if handler is None:
        return
    try:
        await handler(work, facts, error)
    except Exception as handler_error:
        log.error("give-up handler of %s failed with %s", name, type(handler_error).__name__)


def task(
    name: str, *, queue: str = "default", attempts: int = 5, on_give_up: GiveUp | None = None
) -> Callable[[JobFunction], JobFunction]:
    def register(function: JobFunction) -> JobFunction:
        checked = validate_call(config=ConfigDict(arbitrary_types_allowed=True))(function)

        async def run(context: JobContext, tenant_id: str | None, **facts: Any) -> None:
            job = context.job
            structlog.contextvars.clear_contextvars()
            structlog.contextvars.bind_contextvars(job=name, job_id=job.id, tenant_id=tenant_id)
            ctx = RequestContext(
                scope=Scope.TENANT if tenant_id else Scope.PLATFORM,
                actor=SystemActor(name),
                tenant_id=UUID(tenant_id) if tenant_id else None,
                request_id=f"job_{job.id}",
            )
            work = Work(ctx, current_engine())
            try:
                await checked(work, **facts)
            except Exception as error:
                final = job.attempts + 1 >= attempts
                await note_failure(job, name, final, error)
                if final:
                    await give_up(name, work, facts, type(error).__name__)
                log.error(
                    "job %s %s failed on attempt %s with %s%s",
                    name,
                    job.id,
                    job.attempts + 1,
                    type(error).__name__,
                    "; giving up" if final else "; will retry",
                )
                raise RuntimeError(type(error).__name__) from None

        ATTEMPTS[name] = attempts
        if on_give_up is not None:
            GIVE_UPS[name] = on_give_up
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


async def note_failure(job: Job, name: str, final: bool, error: Exception) -> None:
    message = type(error).__name__[:ERROR_LENGTH]
    try:
        async with transaction(current_engine(), platform_context(name)) as ctx:
            ctx.db.add(
                JobFailure(
                    job_id=job.id or 0,
                    task_name=name,
                    attempt=job.attempts + 1,
                    gave_up=final,
                    error=message,
                )
            )
    except Exception:
        log.exception("could not record the failure of job %s %s", name, job.id)


def _encode(name: str, key: str, value: object) -> str | int:
    if isinstance(value, bool) or not isinstance(value, UUID | int | date | datetime | StrEnum):
        raise TypeError(f"{name}: {key} is a {type(value).__name__}, not a typed fact")
    if isinstance(value, datetime) and value.utcoffset() is None:
        raise TypeError(f"{name}: {key} is a datetime without a time zone")
    if isinstance(value, StrEnum):
        return value.value
    if isinstance(value, int):
        return value
    return value.isoformat() if isinstance(value, date | datetime) else str(value)


async def defer(
    ctx: RequestContext, name: str, *, queueing_lock: str | None = None, **facts: Fact
) -> bool:
    if ctx.scope is Scope.ANONYMOUS:
        raise PermissionError(f"{name} cannot be queued from the anonymous scope")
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
        return False
    return True


def periodic(name: str, cron: str) -> Callable[[PeriodicFunction], PeriodicFunction]:
    def register(function: PeriodicFunction) -> PeriodicFunction:
        app.periodic(cron=cron)(
            cast("Any", app.task(name=name, queueing_lock=name, pass_context=True)(function))
        )
        return function

    return register


def in_flight(name: str, key: str, value: InstrumentedAttribute[Any]) -> ColumnElement[bool]:
    return exists().where(
        JOBS.c.task_name == name,
        JOBS.c.status.in_([literal_column("'todo'"), literal_column("'doing'")]),
        JOBS.c.args[key].astext == value.cast(String),
    )


@periodic("jobs.retry_stalled", "*/5 * * * *")
async def retry_stalled(context: JobContext, timestamp: int) -> None:
    manager = context.app.job_manager
    for job in await manager.get_stalled_jobs(seconds_since_heartbeat=STALLED_AFTER_SECONDS):
        try:
            if job.attempts + 1 >= ATTEMPTS.get(job.task_name, 1):
                log.error(
                    "job %s %s stopped its worker on its last attempt; giving up",
                    job.task_name,
                    job.id,
                )
                await manager.finish_job(job, status=Status.FAILED, delete_job=False)
                await _stalled_give_up(job)
            else:
                log.warning("retrying job %s %s after its worker stopped", job.task_name, job.id)
                wait = timedelta(seconds=5 ** (job.attempts + 1))
                await manager.retry_job(job, retry_at=datetime.now(UTC) + wait)
        except Exception:
            log.exception("could not recover stalled job %s %s", job.task_name, job.id)


async def _stalled_give_up(job: Job) -> None:
    facts = dict(job.task_kwargs)
    tenant_id = facts.pop("tenant_id", None)
    ctx = RequestContext(
        scope=Scope.TENANT if tenant_id else Scope.PLATFORM,
        actor=SystemActor(job.task_name),
        tenant_id=UUID(str(tenant_id)) if tenant_id else None,
        request_id=f"job_{job.id}",
    )
    await give_up(job.task_name, Work(ctx, current_engine()), facts, "stalled")
