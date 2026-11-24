from uuid import UUID

from tests.chat.conftest import Crew, Person
from titlecrm.modules.chat import queries, rules, service
from titlecrm.modules.chat.schemas import ReadUpdate, SyncFilter, SyncOut


async def sync(
    crew: Crew, who: Person, since: str | None = None, opened: dict[UUID, int] | None = None
) -> SyncOut:
    wanted = SyncFilter(since=since, open=[f"{c}:{seq}" for c, seq in (opened or {}).items()])
    return await crew.run(who, queries.sync, wanted)


def listed(found: SyncOut, conversation: UUID) -> bool:
    return any(c.id == conversation for c in found.conversations)


def backfill(crew: Crew, conversation: UUID, author: Person, count: int, start: int = 1) -> None:
    crew.write(
        "INSERT INTO chat_messages (id, tenant_id, conversation_id, seq, author_id, body,"
        " client_id) SELECT gen_random_uuid(), :t, :c, n, :a, 'line ' || n, gen_random_uuid()"
        " FROM generate_series(CAST(:s AS bigint), CAST(:n AS bigint)) n",
        c=conversation,
        a=author.account,
        s=start,
        n=count,
    )
    crew.write(
        "UPDATE chat_counters SET last_seq = :n, changed_xid = pg_current_xact_id()"
        " WHERE conversation_id = :c",
        c=conversation,
        n=count,
    )


async def test_an_old_cursor_after_removal_returns_nothing_for_that_conversation(
    crew: Crew,
) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.asha, group, "before")
    first = await sync(crew, crew.ravi, None, {group: 0})
    assert listed(first, group)
    assert [m.body for m in first.messages[group]] == ["before"]
    await crew.send(crew.asha, group, "after you were here")
    await crew.run(crew.lead, service.remove_member, group, crew.ravi.account)
    await crew.send(crew.asha, group, "after you left")
    later = await sync(crew, crew.ravi, first.cursor, {group: 1})
    assert not listed(later, group)
    assert group not in later.messages
    assert later.gone == [group]
    fresh = await sync(crew, crew.ravi)
    assert not listed(fresh, group)
    assert fresh.gone == []


async def test_a_cursor_only_returns_what_changed(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    direct = await crew.direct(crew.asha, crew.ravi)
    first = await sync(crew, crew.ravi)
    assert first.reset is True
    assert listed(first, group)
    assert listed(first, direct)
    await crew.send(crew.asha, direct, "only here")
    later = await sync(crew, crew.ravi, first.cursor, {direct: 0})
    assert later.reset is False
    assert [c.id for c in later.conversations] == [direct]
    assert [m.body for m in later.messages[direct]] == ["only here"]


async def test_more_than_three_pages_behind_resets(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    first = await sync(crew, crew.ravi)
    total = rules.CATCH_UP_PAGES * rules.PAGE + 1
    backfill(crew, group, crew.asha, total)
    behind = await sync(crew, crew.ravi, first.cursor, {group: 0})
    assert behind.reset is True
    assert [m.seq for m in behind.messages[group]] == list(range(total - rules.PAGE + 1, total + 1))
    caught = await sync(crew, crew.ravi, behind.cursor, {group: total})
    assert caught.reset is False
    assert group not in caught.messages
    backfill(crew, group, crew.asha, total + 10, total + 1)
    near = await sync(crew, crew.ravi, caught.cursor, {group: total})
    assert near.reset is False
    assert [m.seq for m in near.messages[group]] == list(range(total + 1, total + 11))


async def test_unread_is_last_seq_minus_the_read_pointer(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    for n in range(5):
        await crew.send(crew.asha, direct, f"line {n}")
    found = next(c for c in (await sync(crew, crew.ravi)).conversations if c.id == direct)
    assert (found.last_seq, found.last_read_seq, found.unread) == (5, 0, 5)
    assert (await crew.run(crew.ravi, queries.unread)).direct == 5
    read = await crew.run(crew.ravi, service.mark_read, direct, ReadUpdate(seq=3))
    assert (read.last_read_seq, read.unread) == (3, 2)
    back = await crew.run(crew.ravi, service.mark_read, direct, ReadUpdate(seq=1))
    assert back.unread == 2
    past = await crew.run(crew.ravi, service.mark_read, direct, ReadUpdate(seq=99))
    assert (past.last_read_seq, past.unread) == (5, 0)
    mine = next(c for c in (await sync(crew, crew.asha)).conversations if c.id == direct)
    assert mine.unread == 0


async def test_mentions_count_only_above_the_read_pointer(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.asha, group, "@Ravi Kumar first")
    await crew.send(crew.asha, group, "nothing for you")
    await crew.send(crew.lead, group, "@Ravi Kumar second")
    found = await crew.run(crew.ravi, queries.conversation, group)
    assert (found.mentions, found.unread) == (2, 3)
    assert (await crew.run(crew.ravi, queries.unread)).mentions == 2
    read = await crew.run(crew.ravi, service.mark_read, group, ReadUpdate(seq=2))
    assert (read.mentions, read.unread) == (1, 1)
    assert (await crew.run(crew.ravi, queries.unread)).mentions == 1
    assert (await crew.run(crew.asha, queries.conversation, group)).mentions == 0
