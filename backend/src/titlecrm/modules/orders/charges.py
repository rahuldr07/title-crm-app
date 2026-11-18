from collections.abc import Collection
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden, Invalid, NotFound
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import load_statuses, lock_order, sees_fees, shown
from titlecrm.modules.orders.models import Order, OrderCost, OrderStage
from titlecrm.modules.orders.schemas import CostCreate, CostOut
from titlecrm.modules.permissions import covers


@dataclass(frozen=True, slots=True)
class BillableCharge:
    cost_id: UUID
    order_id: UUID
    description: str
    amount: Decimal


async def _holds_stage(ctx: RequestContext, order: Order) -> bool:
    stage = rules.stage_owning(
        await load_statuses(ctx), order.resume_status_code or order.status_code
    )
    if stage is None or ctx.user_id is None:
        return False
    holder = await ctx.db.scalar(
        select(OrderStage.assignee_id).where(
            OrderStage.order_id == order.id, OrderStage.stage == stage
        )
    )
    return holder == ctx.user_id


def _open(order: Order) -> None:
    if order.status_code == rules.SENT:
        raise Invalid(
            "orders.charges_closed",
            f"{order.number} is sent, so its charges are closed. Ask accounts to add the charge"
            " to the invoice.",
        )
    if order.status_code == rules.CANCELED:
        raise Invalid(
            "orders.charges_closed", f"{order.number} is canceled, so it takes no charges."
        )


async def add_cost(ctx: RequestContext, order_id: UUID, body: CostCreate) -> CostOut:
    ctx.require("orders.view")
    await ctx.set_command("orders.add_cost")
    order = await lock_order(ctx, order_id)
    _open(order)
    fees = sees_fees(ctx)
    if not fees and not covers(ctx, "orders.charges", own=await _holds_stage(ctx, order)):
        raise Forbidden(
            "orders.not_your_stage", "Only the person holding the current stage records a charge."
        )
    if not fees and not body.billable:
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
    return (await shown(ctx, [made]))[0]


async def remove_cost(ctx: RequestContext, order_id: UUID, cost_id: UUID) -> None:
    ctx.require("orders.view")
    await ctx.set_command("orders.remove_cost")
    _open(await lock_order(ctx, order_id))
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
