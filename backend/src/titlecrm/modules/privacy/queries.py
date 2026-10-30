from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Forbidden
from titlecrm.core.orm import paged
from titlecrm.core.security import record
from titlecrm.modules.privacy.loading import (
    build_export,
    find,
    may_reveal,
    mine,
    present,
    retention_rows,
    sees_all,
)
from titlecrm.modules.privacy.models import DataRequest, RetentionRun
from titlecrm.modules.privacy.rules import RequestKind, RequestStatus
from titlecrm.modules.privacy.schemas import (
    ExportOut,
    RequestFilter,
    RequestOut,
    RetentionOut,
    RunOut,
)

RUNS_SHOWN = 30


async def retention(ctx: RequestContext) -> list[RetentionOut]:
    ctx.require("privacy.requests.manage")
    return await retention_rows(ctx)


async def retention_runs(ctx: RequestContext) -> list[RunOut]:
    ctx.require("privacy.requests.manage")
    rows = await ctx.db.scalars(
        select(RetentionRun).order_by(RetentionRun.started_at.desc()).limit(RUNS_SHOWN)
    )
    return [
        RunOut(
            id=row.id,
            started_at=row.started_at,
            finished_at=row.finished_at,
            counts={name: int(value) for name, value in row.counts.items()},
            batches=row.batches,
            truncated=row.truncated,
        )
        for row in rows
    ]


async def requests(ctx: RequestContext, wanted: RequestFilter) -> list[RequestOut]:
    ctx.require("privacy.request")
    query = select(DataRequest)
    if not sees_all(ctx):
        query = query.where(mine(ctx))
    if wanted.status is not None:
        query = query.where(DataRequest.status == wanted.status)
    found = paged(query, DataRequest.filed_at, DataRequest.id, wanted.cursor, wanted.limit)
    return await present(ctx, list(await ctx.db.scalars(found)))


async def request(ctx: RequestContext, request_id: UUID) -> RequestOut:
    ctx.require("privacy.request")
    return (await present(ctx, [await find(ctx, request_id)]))[0]


async def request_export(ctx: RequestContext, request_id: UUID) -> ExportOut:
    ctx.require("privacy.request")
    found = await find(ctx, request_id)
    if not sees_all(ctx) and found.subject_account_id != ctx.user_id:
        raise Forbidden("privacy.only_your_own", "Only the person it is about can download it.")
    if found.kind is not RequestKind.ACCESS or found.status is not RequestStatus.COMPLETED:
        raise Conflict("privacy.no_export", "Only a completed access request has an export.")
    await record(ctx, "privacy.downloaded", ctx.user_id, {"request": str(found.id)})
    return await build_export(ctx, found, reveal=sees_all(ctx) and may_reveal(ctx))
