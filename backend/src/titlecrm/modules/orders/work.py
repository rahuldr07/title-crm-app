from datetime import datetime, timedelta
from uuid import UUID

from sqlalchemy import Integer, distinct, func, select, text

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
    stop_marks,
    working_changed,
)
from titlecrm.modules.orders.models import OrderEvent, OrderStage
from titlecrm.modules.orders.placement import stages_of
from titlecrm.modules.orders.schemas import OrderOut, TimeRange, TimeWorked

WORKER_LOCK = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")


async def lock_worker(ctx: RequestContext, account: UUID | None) -> None:
    await ctx.db.execute(WORKER_LOCK, {"key": f"work:{ctx.tenant_id}:{account}"})


async def stop_work_of(
    ctx: RequestContext,
    account: UUID,
    reason: rules.StopReason,
    before: datetime,
    at: datetime | None = None,
) -> None:
    await lock_worker(ctx, account)
    rows = list(
        await ctx.db.scalars(
            select(OrderStage)
            .where(
                OrderStage.assignee_id == account,
                OrderStage.working_since.is_not(None),
                OrderStage.working_since < before,
            )
            .with_for_update()
        )
    )
    last = at or await ctx.db.scalar(
        select(func.max(OrderEvent.occurred_at)).where(
            OrderEvent.actor_id == account, OrderEvent.occurred_at < before
        )
    )
    for row in rows:
        await stop_marks(ctx, [row], reason, last)


async def start_work(ctx: RequestContext, order_id: UUID, stage: rules.Stage) -> OrderOut:
    ctx.require("orders.view")
    await ctx.set_command("orders.start_work")
    await lock_worker(ctx, ctx.user_id)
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
    if ctx.user_id is not None:
        await working_changed(ctx, ctx.user_id)
    await record_event(
        ctx,
        order.id,
        rules.Logged.WORK_STARTED,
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
    ).where(OrderEvent.kind == rules.Logged.WORK_STOPPED)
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
