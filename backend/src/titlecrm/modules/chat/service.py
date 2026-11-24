from datetime import datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import ColumnElement, Row, delete, func, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core import live
from titlecrm.core.context import RequestContext
from titlecrm.core.database import constraint_of
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, Problem, TooMany, refused
from titlecrm.core.refusal import Refusal
from titlecrm.modules.attendance import on_the_clock
from titlecrm.modules.chat import queries, rules
from titlecrm.modules.chat.models import (
    Conversation,
    Counter,
    Kind,
    Member,
    MemberRole,
    MemberState,
    Mention,
    Message,
    MessageOrder,
    MessageReaction,
    Revision,
)
from titlecrm.modules.chat.rules import Code
from titlecrm.modules.chat.schemas import (
    ChatMessageOut,
    ChatNoteCreate,
    ConversationOut,
    ConversationUpdate,
    DirectOpen,
    FlagUpdate,
    GroupCreate,
    MembersCreate,
    MessageCreate,
    MessageUpdate,
    MuteUpdate,
    OrderCardOut,
    ReactionUpdate,
    ReadUpdate,
)
from titlecrm.modules.orders import note_from_chat, numbered_orders, order_cards, stage_holders
from titlecrm.modules.staff import Colleague

PICK_SOMEONE = "Pick someone else on the team to message."
OWNERS_ONLY = "Only the group's owners can change it or add and remove people. Ask one of them."
GROUPS_ONLY = "You can leave a group only. Mute or hide this conversation instead."
HOLDS_STAGE = "You hold a stage on this order, so you stay in its thread until it moves on."
REMOVED = "This message was removed, so it takes no reactions."
FLOOD_WINDOW = timedelta(minutes=1)
STATE_KEY = ["tenant_id", "conversation_id", "account_id"]
XID = func.pg_current_xact_id()
CLIENT_KEY = "uq_chat_messages_tenant_id_author_id_client_id"
REPLY_MISSING = "Reply to a message in this conversation."


def _refuse(code: Code) -> Problem:
    return refused(rules.refusal(code))


def _check(found: Refusal | None) -> None:
    if found is not None:
        raise refused(found)


async def _publish(ctx: RequestContext, kind: str, conversation: UUID) -> None:
    await live.publish(
        ctx, "chat", {"kind": kind, "conversation": str(conversation), "author": str(ctx.user_id)}
    )


async def _members_changed(ctx: RequestContext, conversation: UUID, accounts: list[UUID]) -> None:
    for account in accounts:
        await live.publish(
            ctx,
            "chat",
            {"kind": "member", "conversation": str(conversation), "account": str(account)},
        )


async def _state(ctx: RequestContext, conversation: UUID, values: dict[str, Any]) -> None:
    statement = insert(MemberState).values(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        conversation_id=conversation,
        account_id=ctx.user_id,
        **values,
    )
    change = {**values, "updated_at": func.now(), "changed_xid": XID}
    if "last_read_seq" in values:
        change["last_read_seq"] = func.greatest(
            MemberState.last_read_seq, statement.excluded.last_read_seq
        )
    await ctx.db.execute(statement.on_conflict_do_update(index_elements=STATE_KEY, set_=change))


async def _join(
    ctx: RequestContext, conversation: UUID, accounts: list[UUID], role: MemberRole
) -> None:
    if not accounts:
        return
    statement = insert(Member).values(
        [
            {
                "id": uuid7(),
                "tenant_id": ctx.tenant_id,
                "conversation_id": conversation,
                "account_id": account,
                "role": role,
            }
            for account in accounts
        ]
    )
    await ctx.db.execute(
        statement.on_conflict_do_update(
            index_elements=STATE_KEY,
            set_={
                "left_at": None,
                "role": role,
                "joined_at": func.now(),
                "updated_at": func.now(),
                "changed_xid": XID,
            },
        )
    )
    await ctx.db.execute(
        insert(MemberState)
        .values(
            [
                {
                    "id": uuid7(),
                    "tenant_id": ctx.tenant_id,
                    "conversation_id": conversation,
                    "account_id": account,
                }
                for account in accounts
            ]
        )
        .on_conflict_do_nothing(index_elements=STATE_KEY)
    )


async def _start(
    ctx: RequestContext, conversation: UUID, owner: MemberRole, others: list[UUID]
) -> None:
    me = ctx.user_id
    if me is None:
        return
    await _join(ctx, conversation, [me], owner)
    await _join(ctx, conversation, others, MemberRole.MEMBER)
    await ctx.db.execute(
        insert(Counter).values(id=uuid7(), tenant_id=ctx.tenant_id, conversation_id=conversation)
    )
    await _members_changed(ctx, conversation, [me, *others])


async def _bump(ctx: RequestContext, conversation: UUID) -> None:
    await ctx.db.execute(
        update(Counter).where(Counter.conversation_id == conversation).values(changed_xid=XID)
    )


async def open_direct(ctx: RequestContext, body: DirectOpen) -> ConversationOut:
    ctx.require("chat.use")
    me = ctx.user_id
    if me is None or body.account_id == me:
        raise NotFound("chat.pick_someone", PICK_SOMEONE)
    if body.account_id not in await queries._people(ctx):
        raise NotFound("chat.pick_someone", PICK_SOMEONE)
    await ctx.set_command("chat.open_direct")
    a, b = rules.pair(me, body.account_id)
    made = uuid7()
    await ctx.db.execute(
        insert(Conversation)
        .values(
            id=made,
            tenant_id=ctx.tenant_id,
            kind=Kind.DIRECT,
            direct_a=a,
            direct_b=b,
            created_by=me,
        )
        .on_conflict_do_nothing()
    )
    found = await ctx.db.scalar(
        select(Conversation.id).where(Conversation.direct_a == a, Conversation.direct_b == b)
    )
    if found is None:
        raise _refuse(Code.NOT_MEMBER)
    if found == made:
        await _start(ctx, made, MemberRole.MEMBER, [body.account_id])
    else:
        await _state(ctx, found, {"hidden": False})
    return await queries.conversation(ctx, found)


async def add_group(ctx: RequestContext, body: GroupCreate) -> ConversationOut:
    ctx.require("chat.use")
    if ctx.scope_of("chat.groups.create") is None:
        raise _refuse(Code.NO_GROUP_PERMISSION)
    people = await queries._people(ctx)
    others = [who for who in dict.fromkeys(body.member_ids) if who in people and who != ctx.user_id]
    if len(others) + 1 > rules.GROUP_MAX:
        raise _refuse(Code.GROUP_FULL)
    await ctx.set_command("chat.add_group")
    made = uuid7()
    await ctx.db.execute(
        insert(Conversation).values(
            id=made,
            tenant_id=ctx.tenant_id,
            kind=Kind.GROUP,
            title=body.title,
            who_adds=body.who_adds,
            created_by=ctx.user_id,
        )
    )
    await _start(ctx, made, MemberRole.OWNER, others)
    return await queries.conversation(ctx, made)


async def change_conversation(
    ctx: RequestContext, conversation_id: UUID, body: ConversationUpdate
) -> ConversationOut:
    ctx.require("chat.use")
    row = await queries._one(ctx, conversation_id)
    owner = row.role == MemberRole.OWNER
    if not queries._manages(row) or (body.who_adds is not None and not owner):
        raise Forbidden("chat.owners_only", OWNERS_ONLY)
    values = body.model_dump(exclude_none=True)
    if values:
        await ctx.set_command("chat.change_conversation")
        await ctx.db.execute(
            update(Conversation).where(Conversation.id == conversation_id).values(**values)
        )
        await _bump(ctx, conversation_id)
        await _publish(ctx, "conversation", conversation_id)
    return await queries.conversation(ctx, conversation_id)


async def _current(ctx: RequestContext, conversation_id: UUID) -> set[UUID]:
    found = await ctx.db.scalars(
        select(Member.account_id).where(
            Member.conversation_id == conversation_id, Member.left_at.is_(None)
        )
    )
    return set(found)


async def add_members(
    ctx: RequestContext, conversation_id: UUID, body: MembersCreate
) -> ConversationOut:
    ctx.require("chat.use")
    row = await queries._one(ctx, conversation_id)
    if not queries._manages(row):
        raise Forbidden("chat.owners_only", OWNERS_ONLY)
    people = await queries._people(ctx)
    current = await _current(ctx, conversation_id)
    added = [w for w in dict.fromkeys(body.account_ids) if w in people and w not in current]
    if len(current) + len(added) > rules.GROUP_MAX:
        raise _refuse(Code.GROUP_FULL)
    await ctx.set_command("chat.add_members")
    await _join(ctx, conversation_id, added, MemberRole.MEMBER)
    await _bump(ctx, conversation_id)
    await _members_changed(ctx, conversation_id, added)
    return await queries.conversation(ctx, conversation_id)


async def _keep_owner(ctx: RequestContext, conversation_id: UUID, leaving: UUID) -> None:
    others = (Member.conversation_id == conversation_id, Member.left_at.is_(None))
    owners = select(func.count()).where(
        *others, Member.role == MemberRole.OWNER, Member.account_id != leaving
    )
    if await ctx.db.scalar(owners):
        return
    heir = (
        select(Member.id)
        .where(*others, Member.account_id != leaving)
        .order_by(Member.joined_at, Member.id)
        .limit(1)
        .scalar_subquery()
    )
    await ctx.db.execute(
        update(Member).where(Member.id == heir).values(role=MemberRole.OWNER, changed_xid=XID)
    )


async def _leave(ctx: RequestContext, conversation: Conversation, account: UUID) -> None:
    conversation_id = conversation.id
    current = (
        Member.conversation_id == conversation_id,
        Member.account_id == account,
        Member.left_at.is_(None),
    )
    role = await ctx.db.scalar(select(Member.role).where(*current))
    if role is None:
        return
    if conversation.kind == Kind.GROUP and role == MemberRole.OWNER:
        await _keep_owner(ctx, conversation_id, account)
    await ctx.db.execute(
        update(MemberState)
        .where(MemberState.conversation_id == conversation_id, MemberState.account_id == account)
        .values(changed_xid=XID)
    )
    await _bump(ctx, conversation_id)
    await ctx.db.execute(
        update(Member)
        .where(*current)
        .values(left_at=ctx.now, role=MemberRole.MEMBER, changed_xid=XID)
    )
    await _members_changed(ctx, conversation_id, [account])


async def remove_member(
    ctx: RequestContext, conversation_id: UUID, account_id: UUID
) -> ConversationOut:
    ctx.require("chat.use")
    row = await queries._one(ctx, conversation_id)
    if not queries._manages(row) or account_id == ctx.user_id:
        raise Forbidden("chat.owners_only", OWNERS_ONLY)
    target = await ctx.db.scalar(
        select(Member.role).where(
            Member.conversation_id == conversation_id,
            Member.account_id == account_id,
            Member.left_at.is_(None),
        )
    )
    if target == MemberRole.OWNER and row.role != MemberRole.OWNER:
        raise Forbidden("chat.owners_only", OWNERS_ONLY)
    await ctx.set_command("chat.remove_member")
    await _leave(ctx, row.Conversation, account_id)
    return await queries.conversation(ctx, conversation_id)


async def leave(ctx: RequestContext, conversation_id: UUID) -> None:
    ctx.require("chat.use")
    row = await queries._one(ctx, conversation_id)
    c = row.Conversation
    me = ctx.user_id
    if me is None:
        return
    if c.kind == Kind.ORDER and c.order_id and me in await stage_holders(ctx, c.order_id):
        raise Conflict("chat.holds_stage", HOLDS_STAGE)
    if c.kind not in (Kind.GROUP, Kind.ORDER):
        raise Conflict("chat.groups_only", GROUPS_ONLY)
    await ctx.set_command("chat.leave")
    await _leave(ctx, c, me)


async def mark_read(
    ctx: RequestContext, conversation_id: UUID, body: ReadUpdate
) -> ConversationOut:
    ctx.require("chat.use")
    row = await queries._one(ctx, conversation_id)
    seq = min(body.seq, row.last_seq)
    await _state(ctx, conversation_id, {"last_read_seq": seq})
    if row.Conversation.kind == Kind.DIRECT and seq > row.last_read_seq:
        await _publish(ctx, "read", conversation_id)
    return await queries.conversation(ctx, conversation_id)


async def mute(ctx: RequestContext, conversation_id: UUID, body: MuteUpdate) -> ConversationOut:
    ctx.require("chat.use")
    await queries._one(ctx, conversation_id)
    until: datetime | ColumnElement[Any] | None
    if body.duration == "off":
        until = None
    elif body.duration == "forever":
        until = queries.FOREVER
    else:
        until = ctx.now + timedelta(minutes=body.duration)
    await _state(ctx, conversation_id, {"muted_until": until})
    return await queries.conversation(ctx, conversation_id)


async def pin(ctx: RequestContext, conversation_id: UUID, body: FlagUpdate) -> ConversationOut:
    ctx.require("chat.use")
    await queries._one(ctx, conversation_id)
    await _state(ctx, conversation_id, {"pinned": body.on})
    return await queries.conversation(ctx, conversation_id)


async def hide(ctx: RequestContext, conversation_id: UUID, body: FlagUpdate) -> ConversationOut:
    ctx.require("chat.use")
    await queries._one(ctx, conversation_id)
    await _state(ctx, conversation_id, {"hidden": body.on})
    return await queries.conversation(ctx, conversation_id)


async def order_card(ctx: RequestContext, order_id: UUID, *, work: Code | None) -> OrderCardOut:
    ctx.require("chat.use")
    card = (await order_cards(ctx, [order_id])).get(order_id)
    if card is None:
        raise _refuse(Code.ORDER_HIDDEN)
    if work is not None and not card.works:
        raise _refuse(work)
    return OrderCardOut.model_validate(card, from_attributes=True)


async def _orders_in(ctx: RequestContext, text: str) -> tuple[list[UUID], bool]:
    found = await numbered_orders(ctx, rules.order_numbers(text))
    return [order for order, seen in found.items() if seen], not all(found.values())


async def _writable(
    ctx: RequestContext, row: Row[Any] | None, *, post: bool = True
) -> dict[UUID, Colleague]:
    announcer = ctx.scope_of("chat.announce") is not None
    if post:
        _check(
            rules.may_post(
                rules.Post(row is not None, row.Conversation.kind if row else "", announcer)
            )
        )
    people = await queries._people(ctx)
    c = row.Conversation if row else None
    other = queries._other(c, ctx.user_id) if c else None
    if c is None or c.retired_at is not None or (other is not None and other not in people):
        raise _refuse(Code.READ_ONLY)
    if post and c.kind == Kind.ORDER and c.order_id:
        await order_card(ctx, c.order_id, work=Code.ORDER_WORK)
    return people


async def _mark(
    ctx: RequestContext,
    row: Row[Any],
    people: dict[UUID, Colleague],
    message: Message,
    orders: list[UUID],
) -> None:
    c = row.Conversation
    seq, text = message.seq, message.body
    named: tuple[UUID, ...] = ()
    if "@" in text:
        audience = await queries._audience(ctx, row, people)
        here: set[UUID] = set()
        if c.kind != Kind.DIRECT and rules.HERE.search(text):
            clock = await on_the_clock(ctx, [people[who].id for who in audience])
            here = {who for who in audience if people[who].id in clock}
        named = rules.mentions(text, here, {who: people[who].full_name for who in audience})
    rows: list[tuple[type[Mention] | type[MessageOrder], str, list[UUID]]] = [
        (Mention, "account_id", [who for who in named if who != ctx.user_id]),
        (MessageOrder, "order_id", orders),
    ]
    for model, column, ids in rows:
        if ids:
            await ctx.db.execute(
                insert(model).values(
                    [
                        {
                            "id": uuid7(),
                            "tenant_id": ctx.tenant_id,
                            "conversation_id": c.id,
                            "seq": seq,
                            column: found,
                        }
                        for found in ids
                    ]
                )
            )


async def add_message(
    ctx: RequestContext, conversation_id: UUID, body: MessageCreate
) -> ChatMessageOut:
    ctx.require("chat.use")
    row = await queries._find(ctx, conversation_id)
    people = await _writable(ctx, row)
    if row is None:
        raise _refuse(Code.NOT_MEMBER)
    await ctx.db.execute(
        select(Counter.id).where(Counter.conversation_id == conversation_id).with_for_update()
    )
    had = await ctx.db.scalar(
        select(Message).where(Message.author_id == ctx.user_id, Message.client_id == body.client_id)
    )
    if had is not None:
        if not rules.same_retry(
            rules.Sent(had.conversation_id, had.body), rules.Sent(conversation_id, body.body)
        ):
            raise _refuse(Code.DUPLICATE_MISMATCH)
        return (await queries._messages_out(ctx, [had]))[0]
    recent = await ctx.db.scalar(
        select(func.count()).where(
            Message.author_id == ctx.user_id, Message.created_at > ctx.now - FLOOD_WINDOW
        )
    )
    if rules.too_fast(recent or 0):
        fast = rules.refusal(Code.TOO_FAST)
        raise TooMany(fast.code, fast.detail)
    text = body.body.strip()
    orders, hidden = await _orders_in(ctx, text)
    _check(rules.body_refusal(text, hidden))
    if body.reply_to_seq is not None and body.reply_to_seq > row.last_seq:
        raise Invalid("chat.reply_missing", REPLY_MISSING)
    seq = (
        await ctx.db.execute(
            update(Counter)
            .where(Counter.conversation_id == conversation_id)
            .values(last_seq=Counter.last_seq + 1, last_message_at=ctx.now, changed_xid=XID)
            .returning(Counter.last_seq)
        )
    ).scalar_one()
    made = Message(
        tenant_id=ctx.tenant_id,
        conversation_id=conversation_id,
        seq=seq,
        author_id=ctx.user_id,
        body=text,
        reply_to_seq=body.reply_to_seq,
        client_id=body.client_id,
        created_at=ctx.now,
    )
    ctx.db.add(made)
    try:
        await ctx.db.flush()
    except IntegrityError as error:
        if constraint_of(error) == CLIENT_KEY:
            raise _refuse(Code.DUPLICATE_MISMATCH) from error
        raise
    await _mark(ctx, row, people, made, orders)
    await _state(ctx, conversation_id, {"last_read_seq": seq, "hidden": False})
    await _publish(ctx, "message", conversation_id)
    return (await queries._messages_out(ctx, [made]))[0]


async def _message(ctx: RequestContext, message_id: UUID) -> tuple[Message, Row[Any]]:
    found = await ctx.db.scalar(select(Message).where(Message.id == message_id))
    row = await queries._find(ctx, found.conversation_id) if found else None
    if found is None or row is None:
        raise _refuse(Code.NOT_MEMBER)
    return found, row


async def _revise(ctx: RequestContext, message: Message, values: dict[str, Any]) -> None:
    ctx.db.add(
        Revision(
            tenant_id=ctx.tenant_id,
            conversation_id=message.conversation_id,
            message_id=message.id,
            body=message.body,
            changed_by=ctx.user_id,
        )
    )
    await ctx.db.execute(
        update(Message).where(Message.id == message.id).values(**values, changed_xid=XID)
    )
    await _bump(ctx, message.conversation_id)
    await ctx.db.flush()
    await ctx.db.refresh(message)


async def change_message(
    ctx: RequestContext, message_id: UUID, body: MessageUpdate
) -> ChatMessageOut:
    ctx.require("chat.use")
    message, row = await _message(ctx, message_id)
    people = await _writable(ctx, row)
    text = body.body.strip()
    orders, hidden = await _orders_in(ctx, text)
    _check(
        rules.may_edit(
            rules.Edit(
                message.author_id,
                ctx.user_id or message.author_id,
                message.created_at,
                message.removed_at is not None,
                text,
                hidden,
            ),
            ctx.now,
        )
    )
    await _revise(ctx, message, {"body": text, "edited_at": ctx.now})
    for model in (Mention, MessageOrder):
        await ctx.db.execute(
            delete(model).where(
                model.conversation_id == message.conversation_id, model.seq == message.seq
            )
        )
    await _mark(ctx, row, people, message, orders)
    await _publish(ctx, "change", message.conversation_id)
    return (await queries._messages_out(ctx, [message]))[0]


async def remove_message(ctx: RequestContext, message_id: UUID) -> ChatMessageOut:
    ctx.require("chat.use")
    message, row = await _message(ctx, message_id)
    if message.author_id != ctx.user_id:
        ctx.require("chat.moderate")
    _check(
        rules.may_remove(message.author_id, ctx.user_id or message.author_id, row.Conversation.kind)
    )
    if message.removed_at is None:
        await ctx.set_command("chat.remove_message")
        await _revise(ctx, message, {"removed_at": ctx.now, "removed_by": ctx.user_id})
        await _publish(ctx, "change", message.conversation_id)
    return (await queries._messages_out(ctx, [message]))[0]


async def _react(
    ctx: RequestContext, message_id: UUID, body: ReactionUpdate, on: bool
) -> ChatMessageOut:
    message, row = await _message(ctx, message_id)
    await _writable(ctx, row, post=False)
    if message.removed_at is not None:
        raise Conflict("chat.removed", REMOVED)
    mine = (
        MessageReaction.message_id == message.id,
        MessageReaction.account_id == ctx.user_id,
        MessageReaction.emoji == body.emoji,
    )
    if on:
        done = await ctx.db.execute(
            insert(MessageReaction)
            .values(
                id=uuid7(),
                tenant_id=ctx.tenant_id,
                conversation_id=message.conversation_id,
                message_id=message.id,
                account_id=ctx.user_id,
                emoji=body.emoji,
            )
            .on_conflict_do_nothing(
                index_elements=["tenant_id", "message_id", "account_id", "emoji"]
            )
        )
    else:
        done = await ctx.db.execute(delete(MessageReaction).where(*mine))
    if getattr(done, "rowcount", 0):
        await ctx.db.execute(
            update(Message)
            .where(Message.id == message.id)
            .values({Message.updated_at: func.now(), Message.changed_xid: XID})
        )
        await _bump(ctx, message.conversation_id)
        await _publish(ctx, "reaction", message.conversation_id)
    return (await queries._messages_out(ctx, [message]))[0]


async def add_reaction(
    ctx: RequestContext, message_id: UUID, body: ReactionUpdate
) -> ChatMessageOut:
    ctx.require("chat.use")
    return await _react(ctx, message_id, body, on=True)


async def remove_reaction(
    ctx: RequestContext, message_id: UUID, body: ReactionUpdate
) -> ChatMessageOut:
    ctx.require("chat.use")
    return await _react(ctx, message_id, body, on=False)


async def save_to_note(ctx: RequestContext, message_id: UUID, body: ChatNoteCreate) -> None:
    ctx.require("chat.use")
    message, _ = await _message(ctx, message_id)
    if message.removed_at is not None:
        raise _refuse(Code.NOT_MEMBER)
    await order_card(ctx, body.order_id, work=Code.ORDER_HIDDEN)
    await ctx.set_command("chat.save_to_note")
    await note_from_chat(ctx, body.order_id, message.body, message.author_id, message.created_at)
