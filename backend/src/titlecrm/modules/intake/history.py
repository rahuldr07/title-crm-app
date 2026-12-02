from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.intake.models import IntakeDraft, IntakeEvent, Result, Step


async def note(
    ctx: RequestContext,
    message_id: UUID,
    step: Step,
    result: Result,
    detail: dict[str, object] | None = None,
) -> None:
    draft_id = await ctx.db.scalar(
        select(IntakeDraft.id).where(IntakeDraft.message_id == message_id)
    )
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


async def history(ctx: RequestContext, message_id: UUID) -> list[IntakeEvent]:
    rows = await ctx.db.scalars(
        select(IntakeEvent)
        .where(IntakeEvent.message_id == message_id)
        .order_by(IntakeEvent.at, IntakeEvent.id)
    )
    return list(rows)
