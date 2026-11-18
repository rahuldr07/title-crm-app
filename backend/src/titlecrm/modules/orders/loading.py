from collections.abc import Iterable, Sequence
from datetime import datetime, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import Select, delete, or_, select

from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden, NotFound
from titlecrm.modules.clients import ProductLabel, client_labels, product_labels
from titlecrm.modules.company import (
    WaitingOn,
    WorkflowStatus,
    stage_access,
    waiting_rules,
    workflow_statuses,
)
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.models import (
    Order,
    OrderCost,
    OrderEvent,
    OrderNote,
    OrderParty,
    OrderStage,
    OrderWait,
)
from titlecrm.modules.orders.rules import Stage
from titlecrm.modules.orders.schemas import (
    CostOut,
    EventOut,
    NoteOut,
    OrderDetail,
    OrderOut,
    StageOut,
    WaitOut,
)
from titlecrm.modules.permissions import covers
from titlecrm.modules.sla import Moments, SlaCalendar, load_calendar
from titlecrm.modules.staff import departments_of_account, names_of_accounts

STAGE_ORDER = list(Stage)

type Labels = tuple[
    dict[UUID, ProductLabel], dict[UUID, ProductLabel], dict[UUID, str], dict[UUID, OrderWait]
]


def _worked(ctx: RequestContext) -> Select[tuple[UUID]]:
    return select(OrderStage.order_id).where(
        or_(OrderStage.assignee_id == ctx.user_id, OrderStage.finished_by_id == ctx.user_id)
    )


def worked_orders(ctx: RequestContext) -> Select[tuple[Order]]:
    if "orders.view.all" in ctx.capabilities:
        return select(Order)
    return select(Order).where(Order.id.in_(_worked(ctx)))


async def _seen_statuses(ctx: RequestContext) -> list[str]:
    if ctx.user_id is None:
        return []
    mine = await departments_of_account(ctx, ctx.user_id)
    seen = {
        Stage(a.stage)
        for a in await stage_access(ctx)
        if a.access == "sees" and a.department_id in mine
    }
    return [code for code, stage in rules.STAGE_OF_STATUS.items() if stage in seen]


async def visible_orders(ctx: RequestContext) -> Select[tuple[Order]]:
    if "orders.view.all" in ctx.capabilities:
        return select(Order)
    codes = await _seen_statuses(ctx)
    return select(Order).where(
        or_(
            Order.id.in_(_worked(ctx)),
            Order.status_code.in_(codes),
            Order.resume_status_code.in_(codes),
        )
    )


async def followed_orders(ctx: RequestContext) -> Select[tuple[Order]]:
    if ctx.scope_of("orders.move") is PermissionScope.OWN:
        return select(Order).where(Order.id.in_(_worked(ctx)))
    return await visible_orders(ctx)


def person_scope(ctx: RequestContext, person: UUID | None) -> UUID | None:
    if "quality.view" in ctx.capabilities:
        return person
    if ctx.user_id is None or person not in (None, ctx.user_id):
        raise Forbidden("permissions.missing", "This needs the quality.view permission.")
    return ctx.user_id


async def check_work(ctx: RequestContext, order: Order) -> None:
    mine = await ctx.db.scalar(_worked(ctx).where(OrderStage.order_id == order.id).limit(1))
    if not covers(ctx, "orders.work", own=mine is not None):
        raise Forbidden("orders.not_your_order", "Only someone working this order can do that.")


async def lock_order(ctx: RequestContext, order_id: UUID) -> Order:
    found = await ctx.db.scalar(
        (await visible_orders(ctx))
        .where(Order.id == order_id)
        .with_for_update(key_share=True, of=Order)
        .execution_options(populate_existing=True)
    )
    if found is None:
        raise NotFound("orders.not_found", "There is no such order.")
    return found


async def record_event(
    ctx: RequestContext, order_id: UUID, kind: rules.EventKind, **fields: Any
) -> None:
    ctx.db.add(
        OrderEvent(
            tenant_id=ctx.tenant_id,
            order_id=order_id,
            kind=kind,
            actor_id=ctx.user_id,
            occurred_at=ctx.now,
            data=fields.pop("data", {}),
            **fields,
        )
    )


async def load_statuses(ctx: RequestContext) -> tuple[rules.Status, ...]:
    held: list[WorkflowStatus] = await workflow_statuses(ctx)
    return tuple(
        rules.Status(
            s.code,
            s.kind,
            s.position,
            s.pauses_clock,
            s.needs_reason,
            s.is_locked,
            s.name,
            s.retired,
            s.waiting_on,
        )
        for s in held
    )


async def load_waits(ctx: RequestContext) -> tuple[rules.WaitRule, ...]:
    return tuple(
        rules.WaitRule(
            f.status, Stage(f.stage), "department" if f.who == "department" else "holder"
        )
        for f in await waiting_rules(ctx)
    )


async def works_of(ctx: RequestContext, account: UUID | None) -> frozenset[Stage]:
    if account is None:
        return frozenset()
    mine = await departments_of_account(ctx, account)
    return frozenset(
        Stage(a.stage)
        for a in await stage_access(ctx)
        if a.access == "works" and a.department_id in mine
    )


def _wait_out(wait: OrderWait | None, names: dict[UUID, str]) -> WaitOut | None:
    if wait is None:
        return None
    return WaitOut(
        status=wait.status_code,
        from_status=wait.from_status_code,
        waiting_on=WaitingOn(wait.waiting_on) if wait.waiting_on else None,
        reason=wait.reason,
        started_at=wait.started_at,
        set_by_id=wait.set_by_id,
        set_by_name=names.get(wait.set_by_id) if wait.set_by_id else None,
    )


def state_of(order: Order) -> rules.OrderState:
    return rules.OrderState(
        order.status_code,
        order.resume_status_code,
        order.paused_at,
        order.due_at,
        order.lock_version,
        order.number,
    )


def shape(
    ctx: RequestContext,
    order: Order,
    stages: list[OrderStage],
    calendar: SlaCalendar,
    labels: Labels,
) -> OrderOut:
    priced = "pricing" in ctx.capabilities
    ordered = sorted(stages, key=lambda s: STAGE_ORDER.index(s.stage))
    client, product = labels[0][order.client_id], labels[1][order.product_id]
    return OrderOut(
        id=order.id,
        number=order.number,
        client_id=order.client_id,
        client_code=client.code,
        client_name=client.name,
        product_id=order.product_id,
        product_code=product.code,
        product_name=product.name,
        client_file_number=order.client_file_number,
        tier=order.tier,
        status=order.status_code,
        resume_status=order.resume_status_code,
        standing=rules.standing(order.status_code, order.paused_at, order.due_at, ctx.now),
        sla_standing=None
        if order.status_code == rules.CANCELED
        else calendar.in_zone(order.deadline_zone).standing(
            Moments(
                ctx.now,
                order.received_at,
                order.due_at,
                order.paused_at,
                timedelta(seconds=order.paused_working_seconds),
            ),
            order.delivered_at,
        ),
        property_street=order.property_street,
        property_city=order.property_city,
        property_state=order.property_state,
        property_zip=order.property_zip,
        county_id=order.county_id,
        received_at=order.received_at,
        promise_hours=order.promise_hours,
        turnaround_hours=order.turnaround_hours,
        due_at=order.due_at,
        paused_at=order.paused_at,
        delivered_at=order.delivered_at,
        delivery_method=order.delivery_method,
        parcel_number=order.parcel_number,
        effective_on=order.effective_on,
        instructions=order.instructions,
        rate_card_id=order.rate_card_id if priced else None,
        fee=order.fee if priced else None,
        fee_breakdown=order.fee_breakdown if priced else None,
        cancelled_at=order.cancelled_at,
        cancelled_by_id=order.cancelled_by_id,
        cancel_reason=order.cancel_reason,
        cancel_note=order.cancel_note,
        reopened_at=order.reopened_at,
        reopened_by_id=order.reopened_by_id,
        reopen_reason=order.reopen_reason,
        reopen_note=order.reopen_note,
        lock_version=order.lock_version,
        stages=[
            StageOut.model_validate(s, from_attributes=True).model_copy(
                update={"assignee_name": labels[2].get(s.assignee_id) if s.assignee_id else None}
            )
            for s in ordered
        ],
        waiting=_wait_out(labels[3].get(order.id), labels[2]),
    )


async def present(
    ctx: RequestContext, order: Order, calendar: SlaCalendar | None = None
) -> OrderOut:
    stages = list(await ctx.db.scalars(select(OrderStage).where(OrderStage.order_id == order.id)))
    return shape(
        ctx,
        order,
        stages,
        calendar or await load_calendar(ctx),
        await labels_for(ctx, [order], stages),
    )


async def labels_for(
    ctx: RequestContext, orders: list[Order], stages: Iterable[OrderStage]
) -> Labels:
    waits = {
        w.order_id: w
        for w in await ctx.db.scalars(
            select(OrderWait).where(
                OrderWait.order_id.in_([o.id for o in orders]), OrderWait.ended_at.is_(None)
            )
        )
    }
    people = {s.assignee_id for s in stages if s.assignee_id}
    people |= {w.set_by_id for w in waits.values() if w.set_by_id}
    return (
        await client_labels(ctx, {o.client_id for o in orders}),
        await product_labels(ctx, {o.product_id for o in orders}),
        await names_of_accounts(ctx, people),
        waits,
    )


async def present_detail(
    ctx: RequestContext, order: Order, calendar: SlaCalendar | None = None
) -> OrderDetail:
    base = await present(ctx, order, calendar)
    events = await ctx.db.scalars(
        select(OrderEvent)
        .where(OrderEvent.order_id == order.id)
        .order_by(OrderEvent.occurred_at, OrderEvent.id)
    )
    parties = await ctx.db.scalars(
        select(OrderParty).where(OrderParty.order_id == order.id).order_by(OrderParty.position)
    )
    names = {"buyer": [], "seller": []}
    for party in parties:
        names[party.role].append(party.full_name)
    return OrderDetail(
        **base.model_dump(),
        events=[EventOut.model_validate(e, from_attributes=True) for e in events],
        buyers=names["buyer"],
        sellers=names["seller"],
        notes=[
            NoteOut.model_validate(n, from_attributes=True)
            for n in await live(ctx, OrderNote, order)
        ],
        costs=await shown(ctx, await live(ctx, OrderCost, order)),
    )


def sees_fees(ctx: RequestContext) -> bool:
    return ctx.scope_of("orders.fees") is not None


async def shown(ctx: RequestContext, rows: Sequence[OrderCost]) -> list[CostOut]:
    fees = sees_fees(ctx)
    names = await names_of_accounts(ctx, {r.recorded_by_id for r in rows if r.recorded_by_id})
    return [
        CostOut.model_validate(row, from_attributes=True).model_copy(
            update={
                "billable": row.billable if fees else None,
                "recorded_by_name": names.get(row.recorded_by_id) if row.recorded_by_id else None,
            }
        )
        for row in rows
    ]


async def live[T: OrderNote | OrderCost](
    ctx: RequestContext, model: type[T], order: Order
) -> list[T]:
    rows = await ctx.db.scalars(
        select(model)
        .where(model.order_id == order.id, model.removed_at.is_(None))
        .order_by(model.created_at.desc(), model.id.desc())
    )
    return list(rows)


async def set_parties(ctx: RequestContext, order: Order, parties: dict[str, list[str]]) -> None:
    await ctx.db.execute(
        delete(OrderParty).where(OrderParty.order_id == order.id, OrderParty.role.in_(parties))
    )
    ctx.db.add_all(
        OrderParty(
            tenant_id=ctx.tenant_id, order_id=order.id, role=role, full_name=name, position=i
        )
        for role, names in parties.items()
        for i, name in enumerate(names)
    )


async def stop_marks(
    ctx: RequestContext,
    rows: Iterable[OrderStage],
    reason: rules.StopReason,
    at: datetime | None = None,
) -> None:
    for row in rows:
        since = row.working_since
        if since is None:
            continue
        ended = max(at or ctx.now, since)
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
