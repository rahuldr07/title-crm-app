import base64
from collections import defaultdict
from collections.abc import Collection, Sequence
from datetime import date, timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import (
    BigInteger,
    Row,
    Text,
    Uuid,
    all_,
    and_,
    any_,
    case,
    cast,
    false,
    func,
    not_,
    or_,
    select,
    true,
    tuple_,
)
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.sql.elements import ColumnElement, literal_column

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import refused
from titlecrm.core.orm import Xid8
from titlecrm.modules.attendance import next_shift, on_the_clock, zone_and_today
from titlecrm.modules.auth import active_account_ids
from titlecrm.modules.chat import rules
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
    Settings,
)
from titlecrm.modules.chat.rules import Code
from titlecrm.modules.chat.schemas import (
    ChatMessageOut,
    ChatMessagePage,
    ConversationOut,
    LastMessageOut,
    MessageFilter,
    OrderCardOut,
    PageFilter,
    PersonOut,
    PersonPage,
    PresenceFilter,
    PresenceOut,
    SeenFilter,
    SeenOut,
    SyncCursor,
    SyncFilter,
    SyncOut,
    UnreadOut,
)
from titlecrm.modules.leave import pay_leave
from titlecrm.modules.orders import order_cards, visible_order_ids, working_now
from titlecrm.modules.staff import Colleague, colleagues

MY_IDS = cast(select(func.chat_my_conversations()).scalar_subquery(), ARRAY(Uuid()))
MINE = any_(MY_IDS)
PEERS = select(Member.conversation_id, Member.account_id).where(
    Member.conversation_id == MINE, Member.left_at.is_(None)
)
FOREVER = literal_column("'infinity'::timestamptz")
XMIN = cast(cast(func.pg_snapshot_xmin(func.pg_current_snapshot()), Text), BigInteger)
CATCH_UP = rules.CATCH_UP_PAGES * rules.PAGE
LEAVE_AHEAD = timedelta(days=31)
LEAVE_GAP = 4
STAGES = {
    "search": "Search",
    "search_qc": "Search QC",
    "typing": "Typing",
    "typing_qc": "Typing QC",
    "rts": "RTS",
}


async def _people(ctx: RequestContext) -> dict[UUID, Colleague]:
    found = {p.account_id: p for p in await colleagues(ctx) if p.account_id and p.status != "left"}
    active = await active_account_ids(ctx, found)
    return {account: p for account, p in found.items() if account in active}


def _rows_query(ctx: RequestContext) -> Any:
    now = func.now()
    return (
        select(
            Conversation,
            func.coalesce(Counter.last_seq, 0).label("last_seq"),
            Counter.last_message_at,
            func.coalesce(MemberState.last_read_seq, 0).label("last_read_seq"),
            func.coalesce(MemberState.muted_until > now, false()).label("muted"),
            case(
                (MemberState.muted_until == FOREVER, None),
                (MemberState.muted_until > now, MemberState.muted_until),
                else_=None,
            ).label("muted_until"),
            func.coalesce(MemberState.pinned, false()).label("pinned"),
            func.coalesce(MemberState.hidden, false()).label("hidden"),
            Member.role,
        )
        .outerjoin(Counter, Counter.conversation_id == Conversation.id)
        .outerjoin(
            MemberState,
            and_(
                MemberState.conversation_id == Conversation.id,
                MemberState.account_id == ctx.user_id,
            ),
        )
        .outerjoin(
            Member,
            and_(
                Member.conversation_id == Conversation.id,
                Member.account_id == ctx.user_id,
                Member.left_at.is_(None),
            ),
        )
        .where(Conversation.id == MINE)
    )


async def _rows(ctx: RequestContext) -> list[Row[Any]]:
    return list(await ctx.db.execute(_rows_query(ctx)))


async def _find(ctx: RequestContext, conversation_id: UUID) -> Row[Any] | None:
    found = await ctx.db.execute(_rows_query(ctx).where(Conversation.id == conversation_id))
    return found.first()


async def _one(ctx: RequestContext, conversation_id: UUID) -> Row[Any]:
    found = await _find(ctx, conversation_id)
    if found is None:
        raise refused(rules.refusal(Code.NOT_MEMBER))
    return found


def _since(x: int) -> ColumnElement[Any]:
    return cast(str(x), Xid8())


async def _counts(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, int]:
    rows = await ctx.db.execute(
        select(Member.conversation_id, func.count())
        .where(Member.conversation_id.in_(list(ids)), Member.left_at.is_(None))
        .group_by(Member.conversation_id)
    )
    return dict(rows.tuples().all())


def _mentioned(ctx: RequestContext) -> Any:
    return (
        select(Mention.conversation_id, func.count().label("n"))
        .join(
            Message,
            and_(Message.conversation_id == Mention.conversation_id, Message.seq == Mention.seq),
        )
        .outerjoin(
            MemberState,
            and_(
                MemberState.conversation_id == Mention.conversation_id,
                MemberState.account_id == ctx.user_id,
            ),
        )
        .where(
            Mention.account_id == ctx.user_id,
            Mention.conversation_id == MINE,
            Mention.seq > func.coalesce(MemberState.last_read_seq, 0),
            Message.removed_at.is_(None),
        )
        .group_by(Mention.conversation_id)
    )


async def _audience(ctx: RequestContext, row: Row[Any], people: Collection[UUID]) -> list[UUID]:
    if row.Conversation.kind == Kind.ANNOUNCE:
        return list(people)
    found = await ctx.db.scalars(
        select(Member.account_id).where(
            Member.conversation_id == row.Conversation.id, Member.left_at.is_(None)
        )
    )
    return [who for who in found if who in people]


def _line(body: str) -> str:
    return next((line for line in body.split("\n") if line.strip()), "").replace("**", "").strip()


def _other(conversation: Conversation, me: UUID | None) -> UUID | None:
    if conversation.kind != Kind.DIRECT:
        return None
    return conversation.direct_b if conversation.direct_a == me else conversation.direct_a


async def _present(
    ctx: RequestContext,
    rows: Sequence[Row[Any]],
    people: dict[UUID, Colleague],
    counts: dict[UUID, int],
) -> list[ConversationOut]:
    ids = [row.Conversation.id for row in rows]
    if not ids:
        return []
    found = await ctx.db.execute(_mentioned(ctx).where(Mention.conversation_id.in_(ids)))
    mentions: dict[UUID, int] = dict(found.tuples().all())
    last = {
        m.conversation_id: m
        for m in await ctx.db.scalars(
            select(Message)
            .join(
                Counter,
                and_(
                    Counter.conversation_id == Message.conversation_id,
                    Counter.last_seq == Message.seq,
                ),
            )
            .where(Message.conversation_id.in_(ids))
        )
    }
    out: list[ConversationOut] = []
    for row in rows:
        c = row.Conversation
        other = _other(c, ctx.user_id)
        named = people.get(other) if other else None
        message = last.get(c.id)
        author = people.get(message.author_id) if message else None
        out.append(
            ConversationOut(
                id=c.id,
                kind=c.kind,
                title=named.full_name if named else (c.title or ""),
                department_id=c.department_id,
                order_id=c.order_id,
                direct_with=other,
                who_adds=c.who_adds,
                role=row.role,
                member_count=len(people) if c.kind == Kind.ANNOUNCE else counts.get(c.id, 0),
                last_seq=row.last_seq,
                last_message_at=row.last_message_at,
                last_read_seq=row.last_read_seq,
                unread=max(0, row.last_seq - row.last_read_seq),
                mentions=mentions.get(c.id, 0),
                muted=row.muted,
                muted_until=row.muted_until,
                pinned=row.pinned,
                hidden=row.hidden,
                last_message=LastMessageOut(
                    id=message.id,
                    seq=message.seq,
                    author_id=message.author_id,
                    author_name=author.full_name if author else None,
                    line="" if message.removed_at else _line(message.body),
                    removed=message.removed_at is not None,
                    created_at=message.created_at,
                )
                if message
                else None,
            )
        )
    return out


async def _messages_out(ctx: RequestContext, messages: Sequence[Message]) -> list[ChatMessageOut]:
    if not messages:
        return []
    keys = [(m.conversation_id, m.seq) for m in messages]
    named: dict[tuple[UUID, int], list[UUID]] = defaultdict(list)
    for conversation, seq, who in await ctx.db.execute(
        select(Mention.conversation_id, Mention.seq, Mention.account_id).where(
            tuple_(Mention.conversation_id, Mention.seq).in_(keys)
        )
    ):
        named[conversation, seq].append(who)
    linked: dict[tuple[UUID, int], list[UUID]] = defaultdict(list)
    for conversation, seq, order in await ctx.db.execute(
        select(MessageOrder.conversation_id, MessageOrder.seq, MessageOrder.order_id).where(
            tuple_(MessageOrder.conversation_id, MessageOrder.seq).in_(keys)
        )
    ):
        linked[conversation, seq].append(order)
    reacted: dict[UUID, dict[str, list[UUID]]] = defaultdict(lambda: defaultdict(list))
    for message, emoji, who in await ctx.db.execute(
        select(MessageReaction.message_id, MessageReaction.emoji, MessageReaction.account_id)
        .where(MessageReaction.message_id.in_([m.id for m in messages]))
        .order_by(MessageReaction.created_at, MessageReaction.id)
    ):
        reacted[message][emoji.value].append(who)
    cards = await order_cards(ctx, {o for found in linked.values() for o in found})
    return [
        ChatMessageOut(
            id=m.id,
            seq=m.seq,
            conversation_id=m.conversation_id,
            author_id=m.author_id,
            body="" if m.removed_at else m.body,
            mentions=[] if m.removed_at else named[m.conversation_id, m.seq],
            orders=[]
            if m.removed_at
            else [
                OrderCardOut.model_validate(cards[o], from_attributes=True)
                for o in linked[m.conversation_id, m.seq]
                if o in cards
            ],
            reply_to_seq=m.reply_to_seq,
            client_id=m.client_id,
            edited_at=m.edited_at,
            removed_at=m.removed_at,
            created_at=m.created_at,
            reactions={emoji: list(who) for emoji, who in reacted[m.id].items()},
        )
        for m in messages
    ]


def _page(people: dict[UUID, Colleague], ids: Collection[UUID], wanted: PageFilter) -> PersonPage:
    listed = sorted((people[i].full_name, i) for i in ids if i in people)
    if wanted.after is not None:
        after = people.get(wanted.after)
        mark = (after.full_name, wanted.after) if after else None
        listed = [item for item in listed if mark is not None and item > mark]
    shown = listed[: wanted.limit]
    return PersonPage(
        people=[PersonOut(account_id=i, name=name) for name, i in shown],
        next_after=shown[-1][1] if len(listed) > wanted.limit else None,
    )


async def conversations(ctx: RequestContext) -> list[ConversationOut]:
    ctx.require("chat.use")
    rows = await _rows(ctx)
    counts = await _counts(ctx, [row.Conversation.id for row in rows])
    return await _present(ctx, rows, await _people(ctx), counts)


async def conversation(ctx: RequestContext, conversation_id: UUID) -> ConversationOut:
    ctx.require("chat.use")
    row = await _one(ctx, conversation_id)
    counts = await _counts(ctx, [conversation_id])
    return (await _present(ctx, [row], await _people(ctx), counts))[0]


async def messages(
    ctx: RequestContext, conversation_id: UUID, wanted: MessageFilter
) -> ChatMessagePage:
    ctx.require("chat.use")
    await _one(ctx, conversation_id)
    query = select(Message).where(Message.conversation_id == conversation_id)
    if wanted.before_seq is not None:
        query = query.where(Message.seq < wanted.before_seq)
    found = list(await ctx.db.scalars(query.order_by(Message.seq.desc()).limit(wanted.limit + 1)))
    shown = found[: wanted.limit][::-1]
    return ChatMessagePage(messages=await _messages_out(ctx, shown), more=len(found) > wanted.limit)


async def members(ctx: RequestContext, conversation_id: UUID, wanted: PageFilter) -> PersonPage:
    ctx.require("chat.use")
    row = await _one(ctx, conversation_id)
    people = await _people(ctx)
    return _page(people, await _audience(ctx, row, people), wanted)


async def people(ctx: RequestContext, wanted: PageFilter) -> PersonPage:
    ctx.require("chat.use")
    found = await _people(ctx)
    return _page(found, [who for who in found if who != ctx.user_id], wanted)


async def seen(ctx: RequestContext, conversation_id: UUID, wanted: SeenFilter) -> SeenOut:
    ctx.require("chat.use")
    row = await _one(ctx, conversation_id)
    people = await _people(ctx)
    others = [who for who in await _audience(ctx, row, people) if who != ctx.user_id]
    readers = await ctx.db.scalars(
        select(MemberState.account_id).where(
            MemberState.conversation_id == conversation_id,
            MemberState.last_read_seq >= wanted.seq,
            MemberState.account_id.in_(others),
        )
    )
    shown = sorted((people[who].full_name, who) for who in readers)
    return SeenOut(
        seen=[PersonOut(account_id=who, name=name) for name, who in shown], total=len(others)
    )


async def unread(ctx: RequestContext) -> UnreadOut:
    ctx.require("chat.use")
    counted = _mentioned(ctx).subquery()
    muted = func.coalesce(MemberState.muted_until > func.now(), false())
    breaks = func.coalesce(select(Settings.mentions_break_mute).scalar_subquery(), true())
    direct = and_(Conversation.kind == Kind.DIRECT, not_(muted))
    behind = func.greatest(
        func.coalesce(Counter.last_seq, 0) - func.coalesce(MemberState.last_read_seq, 0), 0
    )
    mentioned = case(
        (direct, 0), (and_(muted, not_(breaks)), 0), else_=func.coalesce(counted.c.n, 0)
    )
    row = (
        await ctx.db.execute(
            select(
                func.coalesce(func.sum(case((direct, behind), else_=0)), 0),
                func.coalesce(func.sum(mentioned), 0),
            )
            .select_from(Conversation)
            .outerjoin(Counter, Counter.conversation_id == Conversation.id)
            .outerjoin(
                MemberState,
                and_(
                    MemberState.conversation_id == Conversation.id,
                    MemberState.account_id == ctx.user_id,
                ),
            )
            .outerjoin(counted, counted.c.conversation_id == Conversation.id)
            .where(Conversation.id == MINE)
        )
    ).one()
    return UnreadOut(direct=row[0], mentions=row[1])


async def _visible(ctx: RequestContext, ids: Collection[UUID]) -> set[UUID]:
    if not ids:
        return set()
    seen = (await visible_order_ids(ctx)).subquery()
    return set(await ctx.db.scalars(select(seen.c.id).where(seen.c.id.in_(list(ids)))))


def _until(today: date, days: Collection[date]) -> date:
    until = today
    for day in sorted(days):
        if day > until and (day - until).days > LEAVE_GAP:
            break
        until = max(until, day)
    return until


async def presence(ctx: RequestContext, wanted: PresenceFilter) -> list[PresenceOut]:
    ctx.require("chat.use")
    people = await _people(ctx)
    accounts = [who for who in dict.fromkeys(wanted.ids) if who in people]
    staff = [people[who].id for who in accounts]
    _, today = await zone_and_today(ctx)
    clock = await on_the_clock(ctx, staff)
    away: dict[UUID, set[date]] = defaultdict(set)
    for item in await pay_leave(ctx, staff, today, today + LEAVE_AHEAD):
        away[item.staff_member_id].add(item.day)
    back = await next_shift(ctx, staff, away)
    working = await working_now(ctx, accounts)
    visible = await _visible(ctx, {mark.order_id for mark in working.values()})
    me = people.get(ctx.user_id) if ctx.user_id else None
    zone = rules.Zone.IST if me is None or me.department_ids else rules.Zone.ET
    out: list[PresenceOut] = []
    for who in accounts:
        member = people[who].id
        mark = working.get(who)
        shown = mark is not None and mark.order_id in visible
        facts = rules.PresenceFacts(
            checked_in=clock.get(member),
            break_since=None,
            stage=STAGES.get(mark.stage.value, mark.stage.value) if mark else None,
            order=mark.number if mark and shown else None,
            leave_until=_until(today, away[member]) if today in away[member] else None,
            back=back.get(member),
        )
        view = rules.presence(facts, zone, ctx.now)
        out.append(
            PresenceOut(
                account_id=who,
                state=view.state,
                sentence=view.sentence,
                order_id=mark.order_id if mark and shown else None,
                since=facts.break_since or facts.checked_in,
                until=facts.leave_until,
                back=facts.back,
                order=facts.order,
                stage=facts.stage if shown else None,
            )
        )
    return out


def _cursor(text: str | None) -> SyncCursor | None:
    if not text:
        return None
    try:
        return SyncCursor.model_validate_json(base64.urlsafe_b64decode(text.encode()))
    except ValueError:
        return None


def _opened(wanted: SyncFilter) -> dict[UUID, int]:
    found: dict[UUID, int] = {}
    for item in wanted.open:
        conversation, seq = item.split(":")
        found.setdefault(UUID(conversation), int(seq))
    return found


async def sync(ctx: RequestContext, wanted: SyncFilter) -> SyncOut:
    ctx.require("chat.use")
    x = await ctx.db.scalar(select(XMIN)) or 0
    cursor = _cursor(wanted.since)
    query = _rows_query(ctx)
    gone: list[UUID] = []
    if cursor is not None:
        since = _since(cursor.x)
        query = query.where(
            or_(
                Counter.changed_xid >= since,
                MemberState.changed_xid >= since,
                Member.changed_xid >= since,
            )
        )
        gone = list(
            await ctx.db.scalars(
                select(MemberState.conversation_id).where(
                    MemberState.account_id == ctx.user_id,
                    MemberState.changed_xid >= since,
                    MemberState.conversation_id != all_(MY_IDS),
                )
            )
        )
    changed = list(await ctx.db.execute(query))
    opened = _opened(wanted)
    found_rows = {row.Conversation.id: row for row in changed}
    if opened:
        found_rows |= {
            row.Conversation.id: row
            for row in await ctx.db.execute(
                _rows_query(ctx).where(Conversation.id.in_(list(opened)))
            )
        }
    reset = cursor is None
    wanted_messages: list[ColumnElement[bool]] = []
    for conversation, had in opened.items():
        row = found_rows.get(conversation)
        if row is None:
            continue
        if cursor is None or row.last_seq - had > CATCH_UP:
            reset = True
            newer = Message.seq > row.last_seq - rules.PAGE
        else:
            newer = or_(Message.seq > had, Message.changed_xid >= _since(cursor.x))
        wanted_messages.append(and_(Message.conversation_id == conversation, newer))
    messages: dict[UUID, list[ChatMessageOut]] = {}
    if wanted_messages:
        ranked = (
            select(
                Message.id,
                func.row_number()
                .over(partition_by=Message.conversation_id, order_by=Message.seq.desc())
                .label("n"),
                func.count().over(partition_by=Message.conversation_id).label("total"),
            )
            .where(or_(*wanted_messages))
            .subquery()
        )
        listed = (
            await ctx.db.execute(
                select(Message, ranked.c.total)
                .join(ranked, ranked.c.id == Message.id)
                .where(ranked.c.n <= CATCH_UP)
                .order_by(Message.conversation_id, Message.seq)
            )
        ).all()
        reset = reset or any(total > CATCH_UP for _, total in listed)
        for message in await _messages_out(ctx, [found for found, _ in listed]):
            messages.setdefault(message.conversation_id, []).append(message)
    counts = await _counts(ctx, [row.Conversation.id for row in changed])
    return SyncOut(
        cursor=base64.urlsafe_b64encode(SyncCursor(x=x).model_dump_json().encode()).decode(),
        conversations=await _present(ctx, changed, await _people(ctx), counts),
        gone=gone,
        messages=messages,
        reset=reset,
    )


def _manages(row: Row[Any]) -> bool:
    c = row.Conversation
    return c.kind == Kind.GROUP and (c.who_adds == "anyone" or row.role == MemberRole.OWNER)
