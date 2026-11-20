from collections import defaultdict
from datetime import datetime
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.clients import client_labels, product_labels
from titlecrm.modules.orders import rules
from titlecrm.modules.orders.loading import load_statuses, visible_orders
from titlecrm.modules.orders.models import Order, OrderStage
from titlecrm.modules.orders.schemas import BudgetRisk, BudgetRiskQuery, BudgetRisks
from titlecrm.modules.sla import Shares, load_calendar

SECONDS_PER_HOUR = 3600
CHUNK = 500


def _hours(seconds: float) -> float:
    return round(seconds / SECONDS_PER_HOUR, 2)


def _entered(order: Order, at: int, finished: dict[rules.Stage, datetime]) -> datetime:
    earlier = [m for held, m in finished.items() if rules.STAGE_ORDER.index(held) < at]
    return max(earlier, default=order.received_at)


async def budget_risks(ctx: RequestContext, wanted: BudgetRiskQuery) -> BudgetRisks:
    ctx.require("settings.workflow.view")
    calendar = await load_calendar(ctx)
    statuses = await load_statuses(ctx)
    proposal = (
        (
            wanted.product_id,
            Shares(
                wanted.search_bps or 0,
                wanted.search_qc_bps or 0,
                wanted.typing_bps or 0,
                wanted.typing_qc_bps or 0,
                wanted.rts_bps or 0,
            ),
        )
        if wanted.search_bps is not None
        else None
    )
    open_orders = await ctx.db.stream_scalars(
        (await visible_orders(ctx))
        .where(Order.status_code.not_in([rules.SENT, rules.CANCELED]))
        .order_by(Order.due_at, Order.id)
        .execution_options(yield_per=CHUNK)
    )
    shown: list[tuple[Order, int, BudgetRisk]] = []
    total = 0
    async for order in open_orders:
        stage = rules.stage_owning(statuses, order.resume_status_code or order.status_code)
        at = rules.STAGE_ORDER.index(stage) if stage is not None else 0
        windows = calendar.windows(
            order.turnaround_hours,
            order.product_id,
            order.tier.value,
            proposal=proposal,
            buffer_bps=wanted.buffer_bps,
        )
        elapsed = (ctx.now - order.received_at).total_seconds()
        checkpoint = windows[at].by.total_seconds()
        later = sum(w.span.total_seconds() for w in windows[at + 1 :])
        needs = max(0.0, checkpoint - elapsed) + later
        remaining = order.turnaround_hours * SECONDS_PER_HOUR - elapsed
        behind, doomed = elapsed > checkpoint, needs > remaining
        if not (behind or doomed):
            continue
        total += 1
        if len(shown) == wanted.limit:
            continue
        shown.append(
            (
                order,
                at,
                BudgetRisk(
                    order_id=order.id,
                    number=order.number,
                    client_id=order.client_id,
                    client_code="",
                    client_name="",
                    product_code="",
                    stage=rules.STAGE_ORDER[at],
                    status=order.status_code,
                    due_at=order.due_at,
                    in_stage_hours=0.0,
                    budget_hours=_hours(windows[at].span.total_seconds()),
                    checkpoint_hours=_hours(checkpoint),
                    elapsed_hours=_hours(elapsed),
                    turnaround_hours=order.turnaround_hours,
                    behind=behind,
                    doomed=doomed,
                    needs_hours=_hours(needs),
                    remaining_hours=_hours(remaining),
                    short_hours=_hours(needs - remaining),
                ),
            )
        )
    finished: dict[UUID, dict[rules.Stage, datetime]] = defaultdict(dict)
    for order_id, held, moment in await ctx.db.execute(
        select(OrderStage.order_id, OrderStage.stage, OrderStage.finished_at).where(
            OrderStage.order_id.in_([o.id for o, _, _ in shown]),
            OrderStage.finished_at.is_not(None),
        )
    ):
        finished[order_id][held] = moment
    clients = await client_labels(ctx, {o.client_id for o, _, _ in shown})
    products = await product_labels(ctx, {o.product_id for o, _, _ in shown})
    return BudgetRisks(
        rows=[
            risk.model_copy(
                update={
                    "client_code": clients[order.client_id].code,
                    "client_name": clients[order.client_id].name,
                    "product_code": products[order.product_id].code,
                    "in_stage_hours": _hours(
                        max(
                            0.0, (ctx.now - _entered(order, at, finished[order.id])).total_seconds()
                        )
                    ),
                }
            )
            for order, at, risk in shown
        ],
        total=total,
    )
