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


def _hours(seconds: float) -> float:
    return round(seconds / SECONDS_PER_HOUR, 2)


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
    open_orders = list(
        await ctx.db.scalars(
            (await visible_orders(ctx)).where(
                Order.status_code.not_in([rules.SENT, rules.CANCELED])
            )
        )
    )
    finished: dict[UUID, dict[rules.Stage, datetime]] = defaultdict(dict)
    for order_id, stage, at in await ctx.db.execute(
        select(OrderStage.order_id, OrderStage.stage, OrderStage.finished_at).where(
            OrderStage.order_id.in_([o.id for o in open_orders]),
            OrderStage.finished_at.is_not(None),
        )
    ):
        finished[order_id][stage] = at
    found: list[tuple[Order, rules.Stage, BudgetRisk | None]] = []
    for order in open_orders:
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
        earlier = [
            moment
            for held, moment in finished[order.id].items()
            if rules.STAGE_ORDER.index(held) < at
        ]
        entered = max(earlier, default=order.received_at)
        found.append(
            (
                order,
                rules.STAGE_ORDER[at],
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
                    in_stage_hours=_hours(max(0.0, (ctx.now - entered).total_seconds())),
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
    found.sort(key=lambda item: (item[0].due_at, item[0].id))
    shown = found[: wanted.limit]
    clients = await client_labels(ctx, {o.client_id for o, _, _ in shown})
    products = await product_labels(ctx, {o.product_id for o, _, _ in shown})
    return BudgetRisks(
        rows=[
            risk.model_copy(
                update={
                    "client_code": clients[order.client_id].code,
                    "client_name": clients[order.client_id].name,
                    "product_code": products[order.product_id].code,
                }
            )
            for order, _, risk in shown
            if risk is not None
        ],
        total=len(found),
    )
