from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.models import IntakeAlias


async def known(ctx: RequestContext) -> list[rules.Learned]:
    rows = await ctx.db.scalars(
        select(IntakeAlias).order_by(IntakeAlias.created_at, IntakeAlias.id)
    )
    return [
        rules.Learned(row.kind, row.client_id, row.text, row.target_id, row.learned_from_draft_id)
        for row in rows
    ]
