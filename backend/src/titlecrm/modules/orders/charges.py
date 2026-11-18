from collections.abc import Collection
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden, Invalid, NotFound
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import (
    holder_of,
    load_statuses,
    lock_order,
    record_event,
    sees_fees,
    shown,
)
from titlecrm.modules.orders.models import Order, OrderCost
from titlecrm.modules.orders.schemas import CostCreate, CostOut
from titlecrm.modules.permissions import covers

NOT_YOUR_CHARGE_STAGE = "Only the person holding the current stage records a charge."


@dataclass(frozen=True, slots=True)
class BillableCharge:
    cost_id: UUID
    order_id: UUID
    description: str
    amount: Decimal


async def may_charge(ctx: RequestContext, order: Order) -> bool:
    if sees_fees(ctx):
        return True
    holder = await holder_of(ctx, order, await load_statuses(ctx))
    return covers(ctx, "orders.charges", own=holder is not None and holder == ctx.user_id)


def closed(order: Order) -> str | None:
    if order.status_code == rules.SENT:
        return (
            f"{order.number} is sent, so its charges are closed. Ask accounts to add the charge"
            " to the invoice."
        )
    if order.status_code == rules.CANCELED:
        return f"{order.number} is canceled, so it takes no charges."
    return None


def _open(order: Order) -> None:
    shut = closed(order)
    if shut is not None:
        raise Invalid("orders.charges_closed", shut)


async def add_cost(ctx: RequestContext, order_id: UUID, body: CostCreate) -> CostOut:
    ctx.require("orders.view")
    await ctx.set_command("orders.add_cost")
    order = await lock_order(ctx, order_id, whole=True)
    _open(order)
    if not await may_charge(ctx, order):
        raise Forbidden("orders.not_your_stage", NOT_YOUR_CHARGE_STAGE)
    if not sees_fees(ctx) and not body.billable:
        raise Forbidden("orders.billable_needs_fees", "Only the fees permission sets billable.")
    made = OrderCost(
        tenant_id=ctx.tenant_id,
        order_id=order.id,
        created_at=ctx.now,
        recorded_by_id=ctx.user_id,
        **dict(body),
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await record_event(
        ctx,
        order.id,
        rules.EventKind.CHARGE_RECORDED,
        data={
            "cost_id": str(made.id),
            "description": made.description,
            "amount": f"{made.amount:.2f}",
            "kind": made.kind.value,
        },
    )
    return (await shown(ctx, [made]))[0]


async def remove_cost(ctx: RequestContext, order_id: UUID, cost_id: UUID) -> None:
    ctx.require("orders.view")
    await ctx.set_command("orders.remove_cost")
    _open(await lock_order(ctx, order_id, whole=True))
    found = await ctx.db.scalar(
        select(OrderCost).where(
            OrderCost.id == cost_id, OrderCost.order_id == order_id, OrderCost.removed_at.is_(None)
        )
    )
    if found is None:
        raise NotFound("orders.cost_not_found", "There is no such cost.")
    if not sees_fees(ctx) and found.recorded_by_id != ctx.user_id:
        raise Forbidden(
            "orders.not_your_charge", "Only the person who recorded a charge can remove it."
        )
    found.removed_at = ctx.now
    await record_event(
        ctx,
        order_id,
        rules.EventKind.CHARGE_REMOVED,
        data={
            "cost_id": str(found.id),
            "description": found.description,
            "amount": f"{found.amount:.2f}",
        },
    )


async def billable_charges(
    ctx: RequestContext, order_ids: Collection[UUID]
) -> list[BillableCharge]:
    rows = await ctx.db.execute(
        select(OrderCost.id, OrderCost.order_id, OrderCost.description, OrderCost.amount)
        .where(
            OrderCost.order_id.in_(order_ids),
            OrderCost.billable,
            OrderCost.removed_at.is_(None),
        )
        .order_by(OrderCost.created_at, OrderCost.id)
        .with_for_update(read=True)
    )
    return [BillableCharge(*row) for row in rows.tuples()]
