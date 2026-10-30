from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound
from titlecrm.modules.tenants.schemas import JobCounts, JobFailureOut

COUNTS = text(
    "SELECT status::text AS status, count(*) AS total"
    " FROM procrastinate.procrastinate_jobs GROUP BY status"
)
FAILED = text(
    "SELECT j.id, j.task_name, j.queue_name, j.attempts, j.args ->> 'tenant_id' AS tenant_id,"
    " f.error, coalesce(f.created_at, (SELECT max(e.at) FROM procrastinate.procrastinate_events e"
    " WHERE e.job_id = j.id AND e.type = 'failed')) AS failed_at"
    " FROM procrastinate.procrastinate_jobs j"
    " LEFT JOIN LATERAL (SELECT x.error, x.created_at FROM job_failures x"
    " WHERE x.job_id = j.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1) f ON true"
    " WHERE j.status = 'failed' AND (CAST(:before AS bigint) IS NULL OR j.id < :before)"
    " ORDER BY j.id DESC LIMIT :limit"
)
RETRY = text(
    "UPDATE procrastinate.procrastinate_jobs"
    " SET status = 'todo', attempts = 0, scheduled_at = now()"
    " WHERE id = :id AND status = 'failed' RETURNING task_name, args ->> 'tenant_id' AS tenant_id"
)
RUNNING = text(
    "SELECT EXISTS (SELECT 1 FROM procrastinate.procrastinate_jobs"
    " WHERE task_name = :job AND status = 'doing' AND args ->> 'tenant_id' = :tenant)"
)
EXISTS = text("SELECT EXISTS (SELECT 1 FROM procrastinate.procrastinate_jobs WHERE id = :id)")
QUEUED = {"todo"}
RUNNING_STATES = {"doing", "aborting"}


async def job_running(ctx: RequestContext, name: str) -> bool:
    return bool(await ctx.db.scalar(RUNNING, {"job": name, "tenant": str(ctx.tenant_id)}))


async def counts(ctx: RequestContext) -> JobCounts:
    found: dict[str, int] = {row.status: row.total for row in (await ctx.db.execute(COUNTS)).all()}
    queued = sum(found.pop(state, 0) for state in QUEUED)
    running = sum(found.pop(state, 0) for state in RUNNING_STATES)
    failed = found.pop("failed", 0)
    succeeded = found.pop("succeeded", 0)
    return JobCounts(
        queued=queued,
        running=running,
        failed=failed,
        succeeded=succeeded,
        other=sum(found.values()),
    )


async def failures(ctx: RequestContext, before: int | None, limit: int) -> list[JobFailureOut]:
    rows = (await ctx.db.execute(FAILED, {"before": before, "limit": limit})).all()
    return [
        JobFailureOut(
            job_id=row.id,
            task=row.task_name,
            queue=row.queue_name,
            tenant_id=UUID(row.tenant_id) if row.tenant_id else None,
            attempts=row.attempts,
            failed_at=row.failed_at,
            error=row.error,
        )
        for row in rows
    ]


async def retry(ctx: RequestContext, job: int) -> tuple[str, UUID | None]:
    nested = await ctx.db.begin_nested()
    try:
        row = (await ctx.db.execute(RETRY, {"id": job})).one_or_none()
    except IntegrityError as error:
        await nested.rollback()
        raise Conflict(
            "tenants.job_already_queued", "The same job is already waiting to run."
        ) from error
    await nested.commit()
    if row is None and await ctx.db.scalar(EXISTS, {"id": job}):
        raise Conflict(
            "tenants.job_not_failed", "Only a failed job can be retried; this one is not."
        )
    if row is None:
        raise NotFound("tenants.job_not_found", "There is no job with that number.")
    return row.task_name, UUID(row.tenant_id) if row.tenant_id else None
