from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse

from titlecrm.core.dependencies import Command, Identity, Query, identity
from titlecrm.modules.chat import jobs, queries, service
from titlecrm.modules.chat.rules import Code
from titlecrm.modules.chat.schemas import (
    ChatMessageOut,
    ChatMessagePage,
    ChatNoteCreate,
    ConversationOut,
    ConversationUpdate,
    DirectOpen,
    FlagUpdate,
    GroupCreate,
    MembersCreate,
    MessageCreate,
    MessageFilter,
    MessageUpdate,
    MuteUpdate,
    OrderThreadOut,
    PageFilter,
    PersonPage,
    PresenceFilter,
    PresenceOut,
    ReactionUpdate,
    ReadUpdate,
    SeenFilter,
    SeenOut,
    SyncFilter,
    SyncOut,
    UnreadOut,
)
from titlecrm.modules.chat.stream import open_stream

router = APIRouter(prefix="/api/chat", tags=["chat"])


@router.get("/sync")
async def sync(wanted: Annotated[SyncFilter, fastapi.Query()], ctx: Query) -> SyncOut:
    return await queries.sync(ctx, wanted)


@router.get(
    "/stream",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}},
)
async def stream(
    request: Request, who: Annotated[Identity, Depends(identity)], ctx: Query
) -> StreamingResponse:
    return open_stream(request, ctx, who)


@router.get("/conversations")
async def list_conversations(ctx: Query) -> list[ConversationOut]:
    return await queries.conversations(ctx)


@router.get("/conversations/{conversation_id:uuid}")
async def get_conversation(conversation_id: UUID, ctx: Query) -> ConversationOut:
    return await queries.conversation(ctx, conversation_id)


@router.get("/conversations/{conversation_id:uuid}/messages")
async def list_messages(
    conversation_id: UUID, wanted: Annotated[MessageFilter, fastapi.Query()], ctx: Query
) -> ChatMessagePage:
    return await queries.messages(ctx, conversation_id, wanted)


@router.get("/conversations/{conversation_id:uuid}/members")
async def list_members(
    conversation_id: UUID, wanted: Annotated[PageFilter, fastapi.Query()], ctx: Query
) -> PersonPage:
    return await queries.members(ctx, conversation_id, wanted)


@router.get("/conversations/{conversation_id:uuid}/seen")
async def seen(
    conversation_id: UUID, wanted: Annotated[SeenFilter, fastapi.Query()], ctx: Query
) -> SeenOut:
    return await queries.seen(ctx, conversation_id, wanted)


@router.get("/people")
async def list_people(wanted: Annotated[PageFilter, fastapi.Query()], ctx: Query) -> PersonPage:
    return await queries.people(ctx, wanted)


@router.get("/unread")
async def unread(ctx: Query) -> UnreadOut:
    return await queries.unread(ctx)


@router.get("/presence")
async def presence(
    wanted: Annotated[PresenceFilter, fastapi.Query()], ctx: Query
) -> list[PresenceOut]:
    return await queries.presence(ctx, wanted)


@router.get("/orders/{order_id:uuid}/thread")
async def get_order_thread(order_id: UUID, ctx: Query) -> OrderThreadOut:
    card = await service.order_card(ctx, order_id, work=None)
    found = await jobs.order_thread_size(ctx, order_id)
    made, count = found or (None, 0)
    return OrderThreadOut(conversation_id=made, messages=count, card=card)


@router.post("/orders/{order_id:uuid}/thread/open")
async def open_order_thread(order_id: UUID, ctx: Command) -> ConversationOut:
    card = await service.order_card(ctx, order_id, work=Code.ORDER_HIDDEN)
    made = await jobs.open_order_thread(ctx, order_id, card.number)
    return await queries.conversation(ctx, made)


@router.post("/directs/open")
async def open_direct(body: DirectOpen, ctx: Command) -> ConversationOut:
    return await service.open_direct(ctx, body)


@router.post("/groups/add")
async def add_group(body: GroupCreate, ctx: Command) -> ConversationOut:
    return await service.add_group(ctx, body)


@router.post("/conversations/{conversation_id:uuid}/change")
async def change_conversation(
    conversation_id: UUID, body: ConversationUpdate, ctx: Command
) -> ConversationOut:
    return await service.change_conversation(ctx, conversation_id, body)


@router.post("/conversations/{conversation_id:uuid}/members/add")
async def add_members(conversation_id: UUID, body: MembersCreate, ctx: Command) -> ConversationOut:
    return await service.add_members(ctx, conversation_id, body)


@router.post("/conversations/{conversation_id:uuid}/members/{account_id:uuid}/remove")
async def remove_member(conversation_id: UUID, account_id: UUID, ctx: Command) -> ConversationOut:
    return await service.remove_member(ctx, conversation_id, account_id)


@router.post("/conversations/{conversation_id:uuid}/leave", status_code=204)
async def leave(conversation_id: UUID, ctx: Command) -> None:
    await service.leave(ctx, conversation_id)


@router.post("/conversations/{conversation_id:uuid}/read")
async def mark_read(conversation_id: UUID, body: ReadUpdate, ctx: Command) -> ConversationOut:
    return await service.mark_read(ctx, conversation_id, body)


@router.post("/conversations/{conversation_id:uuid}/mute")
async def mute(conversation_id: UUID, body: MuteUpdate, ctx: Command) -> ConversationOut:
    return await service.mute(ctx, conversation_id, body)


@router.post("/conversations/{conversation_id:uuid}/pin")
async def pin(conversation_id: UUID, body: FlagUpdate, ctx: Command) -> ConversationOut:
    return await service.pin(ctx, conversation_id, body)


@router.post("/conversations/{conversation_id:uuid}/hide")
async def hide(conversation_id: UUID, body: FlagUpdate, ctx: Command) -> ConversationOut:
    return await service.hide(ctx, conversation_id, body)


@router.post("/conversations/{conversation_id:uuid}/messages/add")
async def add_message(conversation_id: UUID, body: MessageCreate, ctx: Command) -> ChatMessageOut:
    return await service.add_message(ctx, conversation_id, body)


@router.post("/messages/{message_id:uuid}/change")
async def change_message(message_id: UUID, body: MessageUpdate, ctx: Command) -> ChatMessageOut:
    return await service.change_message(ctx, message_id, body)


@router.post("/messages/{message_id:uuid}/remove")
async def remove_message(message_id: UUID, ctx: Command) -> ChatMessageOut:
    return await service.remove_message(ctx, message_id)


@router.post("/messages/{message_id:uuid}/reactions/add")
async def add_reaction(message_id: UUID, body: ReactionUpdate, ctx: Command) -> ChatMessageOut:
    return await service.add_reaction(ctx, message_id, body)


@router.post("/messages/{message_id:uuid}/reactions/remove")
async def remove_reaction(message_id: UUID, body: ReactionUpdate, ctx: Command) -> ChatMessageOut:
    return await service.remove_reaction(ctx, message_id, body)


@router.post("/messages/{message_id:uuid}/save-to-note", status_code=204)
async def save_to_note(message_id: UUID, body: ChatNoteCreate, ctx: Command) -> None:
    await service.save_to_note(ctx, message_id, body)
