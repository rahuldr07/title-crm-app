from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, or_, select, tuple_, update

from titlecrm.core import live
from titlecrm.core.context import RequestContext, SystemActor
from titlecrm.modules.chat.jobs import system
from titlecrm.modules.chat.models import (
    Conversation,
    Mention,
    Message,
    MessageOrder,
    MessageReaction,
    Revision,
)
from titlecrm.modules.chat.service import XID, _bump

ERASED = "Message removed"


async def _system(ctx: RequestContext, command: str) -> None:
    if not isinstance(ctx.actor, SystemActor):
        raise PermissionError(f"{command} runs only in a job")
    await system(ctx, command)


async def export_person(ctx: RequestContext, account: UUID) -> dict[str, Any]:
    await _system(ctx, "chat.export_person")
    rows = await ctx.db.execute(
        select(
            func.coalesce(Conversation.title, Conversation.kind), Message.created_at, Message.body
        )
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(Message.author_id == account)
        .order_by(Message.created_at, Message.id)
    )
    return {
        "messages": [
            {"conversation": title, "at": at.isoformat(), "body": body} for title, at, body in rows
        ]
    }


async def erase_person(ctx: RequestContext, account: UUID) -> int:
    await _system(ctx, "chat.erase_person")
    written = select(Message.conversation_id, Message.seq).where(Message.author_id == account)
    mine = select(Message.id).where(Message.author_id == account)
    await ctx.db.execute(
        delete(MessageReaction).where(
            or_(MessageReaction.message_id.in_(mine), MessageReaction.account_id == account)
        )
    )
    for model in (Mention, MessageOrder):
        await ctx.db.execute(
            delete(model).where(tuple_(model.conversation_id, model.seq).in_(written))
        )
    await ctx.db.execute(delete(Revision).where(Revision.message_id.in_(mine)))
    changed = (
        await ctx.db.scalars(
            update(Message)
            .where(Message.author_id == account)
            .values(body=ERASED, removed_at=ctx.now, edited_at=None, changed_xid=XID)
            .returning(Message.conversation_id)
        )
    ).all()
    for conversation in set(changed):
        await _bump(ctx, conversation)
        await live.publish(ctx, "chat", {"kind": "change", "conversation": str(conversation)})
    return len(changed)
