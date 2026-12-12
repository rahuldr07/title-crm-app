from uuid import UUID

from sqlalchemy import or_, select

from titlecrm.core.context import RequestContext
from titlecrm.modules.intake.models import IntakeEvent, Result, Step


async def note(
    ctx: RequestContext,
    message_id: UUID,
    step: Step,
    result: Result,
    detail: dict[str, object] | None = None,
    draft_id: UUID | None = None,
) -> None:
    ctx.db.add(
        IntakeEvent(
            tenant_id=ctx.tenant_id,
            message_id=message_id,
            draft_id=draft_id,
            at=ctx.now,
            step=step,
            result=result,
            detail=detail or {},
            actor_id=ctx.user_id,
        )
    )


async def history(
    ctx: RequestContext, message_id: UUID, draft_id: UUID | None = None
) -> list[IntakeEvent]:
    query = select(IntakeEvent).where(IntakeEvent.message_id == message_id)
    if draft_id is not None:
        query = query.where(or_(IntakeEvent.draft_id.is_(None), IntakeEvent.draft_id == draft_id))
    rows = await ctx.db.scalars(query.order_by(IntakeEvent.at, IntakeEvent.id))
    return list(rows)
