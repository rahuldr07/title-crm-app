from typing import Any
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.export import plain_all, trim
from titlecrm.modules.orders.models import Order, OrderRating, OrderStage

LIMIT = 2000


async def export_person(ctx: RequestContext, account: UUID) -> dict[str, Any]:
    ratings = await ctx.db.execute(
        select(
            Order.number,
            OrderRating.stage,
            OrderRating.accuracy,
            OrderRating.completeness,
            OrderRating.format,
            OrderRating.score,
            OrderRating.overall,
            OrderRating.defect,
            OrderRating.note,
            OrderRating.rated_at,
        )
        .join(Order, Order.id == OrderRating.order_id)
        .where(OrderRating.rated_id == account)
        .order_by(OrderRating.rated_at.desc())
        .limit(LIMIT + 1)
    )
    finished = await ctx.db.scalar(
        select(func.count()).select_from(OrderStage).where(OrderStage.finished_by_id == account)
    )
    kept, cut = trim(ratings.all(), LIMIT)
    return {
        "truncated": ["ratings_received"] if cut else [],
        "ratings_received": plain_all(
            kept,
            (
                "number",
                "stage",
                "accuracy",
                "completeness",
                "format",
                "score",
                "overall",
                "defect",
                "note",
                "rated_at",
            ),
        ),
        "stages_finished": finished or 0,
    }
