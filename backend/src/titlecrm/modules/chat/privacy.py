from typing import Any
from uuid import UUID

from sqlalchemy import delete, func, select, tuple_, update

from titlecrm.core import live
from titlecrm.core.context import RequestContext
from titlecrm.modules.chat.jobs import system
from titlecrm.modules.chat.models import Conversation, Mention, Message, MessageOrder, Revision
from titlecrm.modules.chat.service import XID, _bump

ERASED = "Message removed"


async def export_person(ctx: RequestContext, account: UUID) -> dict[str, Any]:
    await system(ctx, "chat.export_person")
    rows = await ctx.db.execute(
        select(
            func.coalesce(Conversation.title, "Direct message"), Message.created_at, Message.body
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
    await system(ctx, "chat.erase_person")
    written = select(Message.conversation_id, Message.seq).where(Message.author_id == account)
    for model in (Mention, MessageOrder):
        await ctx.db.execute(
            delete(model).where(tuple_(model.conversation_id, model.seq).in_(written))
        )
    await ctx.db.execute(
        delete(Revision).where(
            Revision.message_id.in_(select(Message.id).where(Message.author_id == account))
        )
    )
    changed = (
        await ctx.db.scalars(
            update(Message)
            .where(Message.author_id == account)
            .values(body=ERASED, changed_xid=XID)
            .returning(Message.conversation_id)
        )
    ).all()
    for conversation in set(changed):
        await _bump(ctx, conversation)
        await live.publish(ctx, "chat", {"kind": "change", "conversation": str(conversation)})
    return len(changed)
