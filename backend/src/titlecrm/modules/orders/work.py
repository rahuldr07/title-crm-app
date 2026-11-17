from collections.abc import Iterable
from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import Integer, distinct, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import start_of_day, zone
from titlecrm.core.errors import refused
from titlecrm.modules.company import staff_zone
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import (
    check_work,
    lock_order,
    person_scope,
    present,
    record_event,
)
from titlecrm.modules.orders.models import OrderEvent, OrderStage
from titlecrm.modules.orders.placement import stages_of
from titlecrm.modules.orders.schemas import OrderOut, TimeRange, TimeWorked


async def stop_marks(
    ctx: RequestContext,
    rows: Iterable[OrderStage],
    reason: rules.StopReason,
    at: datetime | None = None,
) -> None:
    ended = at or ctx.now
    for row in rows:
        since = row.working_since
        if since is None:
            continue
        row.working_since = None
        await record_event(
            ctx,
            row.order_id,
            rules.EventKind.WORK_STOPPED,
            data={
                "stage": row.stage.value,
                "reason": reason.value,
                "worker_id": str(row.assignee_id),
                "started_at": since.isoformat(),
                "ended_at": ended.isoformat(),
                "seconds": max(0, int((ended - since).total_seconds())),
            },
        )
    await ctx.db.flush()


async def stop_work_of(
    ctx: RequestContext, account: UUID, reason: rules.StopReason, at: datetime
) -> None:
    rows = await ctx.db.scalars(
        select(OrderStage)
        .where(OrderStage.assignee_id == account, OrderStage.working_since.is_not(None))
        .with_for_update()
    )
    await stop_marks(ctx, list(rows), reason, at)


async def start_work(ctx: RequestContext, order_id: UUID, stage: rules.Stage) -> OrderOut:
    ctx.require("orders.view")
    await ctx.set_command("orders.start_work")
    order = await lock_order(ctx, order_id)
    row = (await stages_of(ctx, order.id))[stage]
    refusal = rules.work_refusal(
        row.assignee_id, ctx.user_id, stage, order.status_code, order.paused_at is not None
    )
    if refusal is not None:
        raise refused(refusal)
    await check_work(ctx, order)
    if row.working_since is not None:
        return await present(ctx, order)
    others = await ctx.db.scalars(
        select(OrderStage)
        .where(OrderStage.assignee_id == ctx.user_id, OrderStage.working_since.is_not(None))
        .with_for_update()
    )
    await stop_marks(ctx, list(others), rules.StopReason.SWITCHED)
    row.working_since = ctx.now
    await record_event(
        ctx,
        order.id,
        rules.EventKind.WORK_STARTED,
        data={"stage": stage.value, "worker_id": str(ctx.user_id)},
    )
    await ctx.db.flush()
    return await present(ctx, order)


async def pause_work(ctx: RequestContext, order_id: UUID, stage: rules.Stage) -> OrderOut:
    ctx.require("orders.view")
    await ctx.set_command("orders.pause_work")
    order = await lock_order(ctx, order_id)
    row = (await stages_of(ctx, order.id))[stage]
    refusal = rules.not_holder(row.assignee_id, ctx.user_id)
    if refusal is not None:
        raise refused(refusal)
    await check_work(ctx, order)
    await stop_marks(ctx, [row], rules.StopReason.PAUSED)
    return await present(ctx, order)


async def time_worked(ctx: RequestContext, wanted: TimeRange) -> list[TimeWorked]:
    ctx.require("quality.own")
    only = person_scope(ctx, wanted.person_id)
    tz = zone(await staff_zone(ctx))
    worker = OrderEvent.data["worker_id"].astext
    stage = OrderEvent.data["stage"].astext
    query = select(
        worker,
        stage,
        func.sum(OrderEvent.data["seconds"].astext.cast(Integer)),
        func.count(OrderEvent.id),
        func.count(distinct(OrderEvent.order_id)),
    ).where(OrderEvent.kind == rules.EventKind.WORK_STOPPED)
    if wanted.since is not None:
        query = query.where(OrderEvent.occurred_at >= start_of_day(wanted.since, tz))
    if wanted.until is not None:
        query = query.where(
            OrderEvent.occurred_at < start_of_day(wanted.until + timedelta(days=1), tz)
        )
    if only is not None:
        query = query.where(worker == str(only))
    rows = await ctx.db.execute(query.group_by(worker, stage).order_by(worker, stage))
    return [
        TimeWorked(person_id=UUID(w), stage=rules.Stage(s), seconds=t, spans=n, orders=o)
        for w, s, t, n, o in rows
    ]
