import asyncio
from collections.abc import Awaitable, Callable, Iterator
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.attendance.conftest import department
from tests.chat.conftest import Crew, Person, code, listening
from tests.core.test_dependencies import serve
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Problem, TooMany
from titlecrm.main import create_app
from titlecrm.modules.auth import service as auth_service
from titlecrm.modules.chat import jobs, queries, service
from titlecrm.modules.chat.models import Kind
from titlecrm.modules.chat.schemas import (
    ChatNoteCreate,
    DirectOpen,
    MembersCreate,
    MessageCreate,
    MessageFilter,
)
from titlecrm.modules.privacy import jobs as privacy_jobs

THREAD = "/api/chat/orders/{}/thread/open"


@pytest.fixture
def http(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as client:
        yield app, client
    settings.cache_clear()


async def as_person(crew: Crew, app: FastAPI, who: Person) -> None:
    found = await crew.ctx(who)
    signed = Identity(
        crew.tenant, UserActor(who.account), found.capabilities, granted=found.granted
    )
    app.dependency_overrides[identity] = lambda: signed


async def refusal(act: Awaitable[Any]) -> Problem:
    with pytest.raises(Problem) as refused:
        await act
    return refused.value


def together[T](
    barrier: asyncio.Barrier, act: Callable[..., Awaitable[T]]
) -> Callable[..., Awaitable[T]]:
    async def at_once(ctx: RequestContext, *args: Any) -> T:
        await barrier.wait()
        return await act(ctx, *args)

    return at_once


def messages_in(crew: Crew, conversation: UUID) -> list[tuple[int, str]]:
    return [
        (row.seq, row.body)
        for row in crew.rows(
            "SELECT seq, body FROM chat_messages WHERE conversation_id = :c ORDER BY seq",
            c=conversation,
        )
    ]


def woke(heard: list[dict[str, str]], conversation: UUID, kind: str = "message") -> int:
    return sum(
        1 for n in heard if n.get("kind") == kind and n.get("conversation") == str(conversation)
    )


async def test_a_retried_client_id_gives_one_message_one_seq_and_one_wake(
    crew: Crew, app_url: str
) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    client = uuid7()
    async with listening(app_url) as ear:
        first = await crew.send(crew.asha, direct, "Title is clear", client)
        again = await crew.send(crew.asha, direct, " Title is clear \n", client)
        heard = await ear.heard()
    assert (again.id, again.seq) == (first.id, first.seq) == (again.id, 1)
    assert messages_in(crew, direct) == [(1, "Title is clear")]
    assert crew.rows("SELECT last_seq FROM chat_counters WHERE conversation_id = :c", c=direct) == [
        (1,)
    ]
    assert woke(heard, direct) == 1


@pytest.mark.concurrency
async def test_a_retry_racing_the_first_send_gives_one_message_and_one_wake(
    crew: Crew, app_url: str
) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    client = uuid7()
    barrier = asyncio.Barrier(3)
    async with listening(app_url) as ear:
        sent = await asyncio.gather(
            *(
                crew.run(
                    crew.asha,
                    together(barrier, service.add_message),
                    direct,
                    MessageCreate(body="Payoff letter attached", client_id=client),
                )
                for _ in range(3)
            )
        )
        heard = await ear.heard()
    assert {(m.id, m.seq) for m in sent} == {(sent[0].id, 1)}
    assert messages_in(crew, direct) == [(1, "Payoff letter attached")]
    assert woke(heard, direct) == 1


async def test_a_client_id_reused_for_other_text_or_another_conversation_is_refused(
    crew: Crew,
) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    other = await crew.direct(crew.asha, crew.meena)
    client = uuid7()
    await crew.send(crew.asha, direct, "first words", client)
    changed = await refusal(crew.send(crew.asha, direct, "other words", client))
    assert code(changed) == "chat.duplicate_mismatch"
    moved = await refusal(crew.send(crew.asha, other, "first words", client))
    assert code(moved) == "chat.duplicate_mismatch"
    assert messages_in(crew, other) == []


@pytest.mark.concurrency
async def test_concurrent_direct_opens_for_one_pair_make_one_conversation(crew: Crew) -> None:
    barrier = asyncio.Barrier(4)
    pairs = [(crew.asha, crew.ravi), (crew.ravi, crew.asha)] * 2
    made = await asyncio.gather(
        *(
            crew.run(a, together(barrier, service.open_direct), DirectOpen(account_id=b.account))
            for a, b in pairs
        )
    )
    opened = [c.id for c in made]
    assert len(set(opened)) == 1
    rows = crew.rows(
        "SELECT count(*) FROM chat_conversations WHERE tenant_id = :t AND kind = 'direct'",
        t=crew.tenant,
    )
    assert rows == [(1,)]
    members = crew.rows(
        "SELECT count(*) FROM chat_members WHERE conversation_id = :c AND left_at IS NULL",
        c=opened[0],
    )
    assert members == [(2,)]


@pytest.mark.concurrency
async def test_concurrent_sends_get_consecutive_seqs_with_no_gaps(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi, crew.meena)
    senders = [crew.asha, crew.ravi, crew.meena, crew.lead] * 3
    barrier = asyncio.Barrier(len(senders))
    sent = await asyncio.gather(
        *(
            crew.run(
                who,
                together(barrier, service.add_message),
                group,
                MessageCreate(body=f"note {n}", client_id=uuid7()),
            )
            for n, who in enumerate(senders)
        )
    )
    assert sorted(m.seq for m in sent) == list(range(1, len(senders) + 1))
    assert [seq for seq, _ in messages_in(crew, group)] == list(range(1, len(senders) + 1))


async def test_only_people_allowed_to_make_groups_make_them(crew: Crew) -> None:
    refused = await refusal(crew.group(crew.asha, crew.ravi))
    assert code(refused) == "chat.no_group_permission"
    made = await crew.group(crew.lead, crew.asha, crew.ravi)
    found = await crew.run(crew.lead, queries.conversation, made)
    assert (found.kind, found.role, found.member_count) == (Kind.GROUP, "owner", 3)


async def test_a_group_holds_at_most_two_hundred_people(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha)
    crew.write(
        "WITH made AS ("
        " INSERT INTO accounts (id, tenant_id, email, name, status)"
        " SELECT gen_random_uuid(), :t, 'filler' || n || '-' || :tag || '@acme.example',"
        " 'Filler', 'active' FROM generate_series(1, 198) n RETURNING id)"
        " INSERT INTO chat_members (id, tenant_id, conversation_id, account_id)"
        " SELECT gen_random_uuid(), :t, :c, id FROM made",
        c=group,
        tag=uuid7().hex,
    )
    full = await refusal(
        crew.run(
            crew.lead, service.add_members, group, MembersCreate(account_ids=[crew.meena.account])
        )
    )
    assert code(full) == "chat.group_full"
    crew.write(
        "UPDATE chat_members SET left_at = now() WHERE conversation_id = :c AND account_id IN"
        " (SELECT id FROM accounts WHERE name = 'Filler' AND tenant_id = :t LIMIT 1)",
        c=group,
    )
    added = await crew.run(
        crew.lead, service.add_members, group, MembersCreate(account_ids=[crew.meena.account])
    )
    assert added.member_count == 200


async def test_announcements_are_read_only_except_for_announcers(crew: Crew) -> None:
    announce = crew.rows(
        "SELECT id FROM chat_conversations WHERE tenant_id = :t AND kind = 'announce'",
        t=crew.tenant,
    )[0][0]
    for who in (crew.asha, crew.lead):
        refused = await refusal(crew.send(who, announce, "may I?"))
        assert code(refused) == "chat.read_only"
    sent = await crew.send(crew.admin, announce, "Office closed Friday")
    assert sent.seq == 1
    page = await crew.run(crew.asha, queries.messages, announce, MessageFilter())
    assert [m.body for m in page.messages] == ["Office closed Friday"]


async def test_the_twenty_first_message_in_a_minute_is_too_fast(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    for n in range(20):
        await crew.send(crew.asha, direct, f"line {n}")
    with pytest.raises(TooMany) as refused:
        await crew.send(crew.asha, direct, "one too many")
    assert (refused.value.code, refused.value.status) == ("chat.too_fast", 429)
    assert len(messages_in(crew, direct)) == 20
    other = await crew.send(crew.ravi, direct, "my turn")
    assert other.seq == 21


async def test_a_retry_after_twenty_messages_returns_the_stored_one(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    clients = [uuid7() for _ in range(20)]
    for n, client in enumerate(clients):
        await crew.send(crew.asha, direct, f"line {n}", client)
    again = await crew.send(crew.asha, direct, "line 19", clients[-1])
    assert (again.seq, again.body) == (20, "line 19")
    assert len(messages_in(crew, direct)) == 20


async def test_a_message_naming_a_hidden_order_is_refused(crew: Crew) -> None:
    crew.hide_orders()
    crew.order("ORD-00077")
    mine = crew.order("ORD-00078", crew.asha)
    direct = await crew.direct(crew.asha, crew.ravi)
    hidden = await refusal(crew.send(crew.asha, direct, "is #ORD-00077 done?"))
    assert code(hidden) == "chat.order_hidden"
    assert messages_in(crew, direct) == []
    sent = await crew.send(crew.asha, direct, "working ord-00078 now")
    assert [card.id for card in sent.orders] == [mine]
    assert sent.orders[0].works is True


async def test_a_card_is_shown_only_to_those_who_see_the_order(crew: Crew) -> None:
    crew.hide_orders()
    order = crew.order("ORD-00091", crew.asha)
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.lead, group, "please check #ORD-00091")
    none: list[UUID] = []
    for who, cards in ((crew.lead, [order]), (crew.asha, [order]), (crew.ravi, none)):
        page = await crew.run(who, queries.messages, group, MessageFilter())
        assert [card.id for card in page.messages[0].orders] == cards


async def test_save_to_notes_needs_the_order_to_be_seen_and_worked(crew: Crew) -> None:
    crew.hide_orders()
    order = crew.order("ORD-00092", crew.asha)
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    sent = await crew.send(crew.lead, group, "Borrower name is spelled Rao")
    hidden = await refusal(
        crew.run(crew.ravi, service.save_to_note, sent.id, ChatNoteCreate(order_id=order))
    )
    assert code(hidden) == "chat.order_hidden"
    await crew.run(crew.asha, service.save_to_note, sent.id, ChatNoteCreate(order_id=order))
    notes = crew.rows("SELECT body FROM order_notes WHERE order_id = :o", o=order)
    assert len(notes) == 1
    assert notes[0].body.startswith("From chat, Lata Lead, ")
    assert notes[0].body.endswith(": Borrower name is spelled Rao")


async def test_opening_an_order_thread_over_http(
    crew: Crew, http: tuple[FastAPI, TestClient]
) -> None:
    app, client = http
    crew.hide_orders()
    order = crew.order("ORD-00093", crew.asha)
    await as_person(crew, app, crew.asha)
    opened = client.post(THREAD.format(order))
    assert opened.status_code == 200, opened.text
    body = opened.json()
    assert (body["kind"], body["title"], body["role"]) == ("order", "ORD-00093", "member")
    assert client.post(THREAD.format(order)).json()["id"] == body["id"]
    shown = client.get(f"/api/chat/orders/{order}/thread")
    assert shown.json()["conversation_id"] == body["id"]
    await as_person(crew, app, crew.ravi)
    refused = client.post(THREAD.format(order))
    assert (refused.status_code, refused.json()["code"]) == (403, "chat.order_hidden")
    count = crew.rows("SELECT count(*) FROM chat_conversations WHERE order_id = :o", o=order)
    assert count == [(1,)]


async def test_only_people_who_work_the_order_post_in_its_thread(crew: Crew) -> None:
    order = crew.order("ORD-00094", crew.asha)

    async def open_thread(ctx: RequestContext) -> UUID:
        return await jobs.open_order_thread(ctx, order, "ORD-00094")

    made = await crew.run(crew.meena, open_thread)
    assert (await crew.send(crew.asha, made, "search started")).seq == 1
    refused = await refusal(crew.send(crew.meena, made, "can I help?"))
    assert code(refused) == "chat.order_work"


async def test_syncing_an_order_thread_always_wakes_and_bumps_only_on_a_join(
    crew: Crew, app_url: str
) -> None:
    order = crew.order("ORD-00095", crew.asha)
    await crew.job(jobs.sync_order_thread, order_id=order)
    assert crew.rows("SELECT id FROM chat_conversations WHERE order_id = :o", o=order) == []

    async def open_thread(ctx: RequestContext) -> UUID:
        return await jobs.open_order_thread(ctx, order, "ORD-00095")

    thread = await crew.run(crew.asha, open_thread)

    def counter() -> str:
        query = "SELECT changed_xid::text FROM chat_counters WHERE conversation_id = :c"
        return str(crew.rows(query, c=thread)[0][0])

    crew.hold(order, crew.ravi, "typing")
    before = counter()
    async with listening(app_url) as ear:
        await crew.job(jobs.sync_order_thread, order_id=order)
        joined = await ear.heard()
    assert counter() != before
    assert woke(joined, thread, "conversation") == 1
    assert [n["account"] for n in joined if n.get("kind") == "member"] == [str(crew.ravi.account)]
    still = counter()
    async with listening(app_url) as ear:
        await crew.job(jobs.sync_order_thread, order_id=order)
        quiet = await ear.heard()
    assert counter() == still
    assert woke(quiet, thread, "conversation") == 1
    assert [n for n in quiet if n.get("kind") == "member"] == []
    members = crew.rows(
        "SELECT account_id FROM chat_members WHERE conversation_id = :c AND left_at IS NULL",
        c=thread,
    )
    assert {row[0] for row in members} == {crew.asha.account, crew.ravi.account}


async def test_disabling_an_account_queues_leaving_the_company(crew: Crew) -> None:
    async def disable(ctx: RequestContext) -> None:
        await auth_service.disable_account(ctx, crew.ravi.account)

    await crew.run(crew.admin, disable)
    queued = crew.rows(
        "SELECT args->>'account_id' FROM procrastinate.procrastinate_jobs"
        " WHERE task_name = 'chat.leave_company' AND args->>'tenant_id' = :t",
        t=str(crew.tenant),
    )
    assert queued == [(str(crew.ravi.account),)]


async def test_off_boarding_keeps_the_messages_and_ends_every_membership(
    crew: Crew, app_url: str
) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    group = await crew.group(crew.lead, crew.ravi, crew.asha)
    await crew.send(crew.ravi, direct, "handing over ORD files")
    await crew.send(crew.ravi, group, "my last day")
    crew.write("UPDATE accounts SET status = 'disabled' WHERE id = :a", a=crew.ravi.account)
    async with listening(app_url) as ear:
        await crew.job(jobs.leave_company, account_id=crew.ravi.account)
        heard = await ear.heard()
    assert [n.get("account") for n in heard if n["channel"] == "chat_access"] == [
        str(crew.ravi.account)
    ]
    current = crew.rows(
        "SELECT count(*) FROM chat_members WHERE account_id = :a AND left_at IS NULL",
        a=crew.ravi.account,
    )
    assert current == [(0,)]
    assert messages_in(crew, direct) == [(1, "handing over ORD files")]
    assert messages_in(crew, group) == [(1, "my last day")]
    refused = await refusal(crew.send(crew.asha, direct, "are you there?"))
    assert code(refused) == "chat.read_only"
    page = await crew.run(crew.asha, queries.messages, direct, MessageFilter())
    assert [m.author_id for m in page.messages] == [crew.ravi.account]


async def test_a_returning_account_gets_its_direct_messages_back(crew: Crew, app_url: str) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    await crew.send(crew.ravi, direct, "handing over ORD files")

    async def disable(ctx: RequestContext) -> None:
        await auth_service.disable_account(ctx, crew.ravi.account)

    async def enable(ctx: RequestContext) -> None:
        await auth_service.enable_account(ctx, crew.ravi.account)

    crew.write("UPDATE accounts SET password_hash = 'set' WHERE id = :a", a=crew.ravi.account)
    await crew.run(crew.admin, disable)
    await crew.job(jobs.leave_company, account_id=crew.ravi.account)
    await crew.run(crew.admin, enable)
    queued = crew.rows(
        "SELECT args->>'account_id' FROM procrastinate.procrastinate_jobs"
        " WHERE task_name = 'chat.rejoin_company' AND args->>'tenant_id' = :t",
        t=str(crew.tenant),
    )
    assert queued == [(str(crew.ravi.account),)]
    async with listening(app_url) as ear:
        await crew.job(jobs.rejoin_company, account_id=crew.ravi.account)
        heard = await ear.heard()
    assert [n.get("account") for n in heard if n.get("kind") == "member"] == [
        str(crew.ravi.account)
    ]
    opened = await crew.run(
        crew.ravi, service.open_direct, DirectOpen(account_id=crew.asha.account)
    )
    assert opened.id == direct
    page = await crew.run(crew.ravi, queries.messages, direct, MessageFilter())
    assert [m.body for m in page.messages] == ["handing over ORD files"]


async def test_leaving_the_company_does_nothing_for_an_active_account(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.ravi)
    await crew.job(jobs.leave_company, account_id=crew.ravi.account)
    found = await crew.run(crew.ravi, queries.conversation, group)
    assert found.role == "member"


async def test_the_nightly_check_repairs_a_room_that_drifted(crew: Crew) -> None:
    desk = await department(crew.engine, crew.tenant)
    kiran = await crew.hire("Kiran Das", (desk,))
    await crew.rooms()
    room = crew.rows("SELECT id FROM chat_conversations WHERE department_id = :d", d=desk)[0][0]

    def members() -> set[UUID]:
        query = "SELECT account_id FROM chat_members WHERE conversation_id = :c AND left_at IS NULL"
        return {row[0] for row in crew.rows(query, c=room)}

    assert members() == {kiran.account}
    crew.write("UPDATE chat_members SET left_at = now() WHERE conversation_id = :c", c=room)
    crew.write(
        "INSERT INTO chat_members (id, tenant_id, conversation_id, account_id)"
        " VALUES (gen_random_uuid(), :t, :c, :a)",
        c=room,
        a=crew.meena.account,
    )
    assert members() == {crew.meena.account}
    await crew.rooms()
    assert members() == {kiran.account}


async def test_an_erasure_removes_the_persons_messages_and_earlier_exports(crew: Crew) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.ravi, direct, "my phone is 98400 12345")
    await crew.send(crew.ravi, group, "@Asha Rao ping")
    kept = await crew.send(crew.asha, group, "fine by me")
    crew.write(
        "INSERT INTO chat_reactions (id, tenant_id, conversation_id, message_id, account_id, emoji)"
        " VALUES (gen_random_uuid(), :t, :c, :m, :a, '👍')",
        c=group,
        m=kept.id,
        a=crew.ravi.account,
    )
    access, erasure = uuid7(), uuid7()
    crew.write(
        "INSERT INTO data_requests (id, tenant_id, kind, status, subject_account_id,"
        " requested_by_id, filed_at, decided_by_id, decided_at)"
        " VALUES (:r, :t, 'access', 'completed', :a, :a, now(), :a, now())",
        r=access,
        a=crew.ravi.account,
    )
    await crew.job(privacy_jobs.include_chat, request_id=access)
    exported = crew.rows(
        "SELECT body FROM data_request_attachments WHERE request_id = :r", r=access
    )
    assert [m["body"] for m in exported[0][0]["messages"]] == [
        "my phone is 98400 12345",
        "@Asha Rao ping",
    ]
    crew.write(
        "INSERT INTO data_requests (id, tenant_id, kind, status, subject_account_id,"
        " requested_by_id, filed_at) VALUES (:r, :t, 'erasure', 'open', :a, :a, now())",
        r=erasure,
        a=crew.ravi.account,
    )
    await crew.job(privacy_jobs.include_chat, request_id=erasure)
    assert messages_in(crew, direct) == [(1, "Message removed")]
    assert messages_in(crew, group) == [(1, "Message removed"), (2, "fine by me")]
    removed = crew.rows(
        "SELECT count(*) FROM chat_messages WHERE author_id = :a AND removed_at IS NOT NULL",
        a=crew.ravi.account,
    )
    assert removed == [(2,)]
    for query in (
        "SELECT count(*) FROM chat_mentions WHERE conversation_id = :c",
        "SELECT count(*) FROM chat_reactions WHERE conversation_id = :c",
    ):
        assert crew.rows(query, c=group) == [(0,)]
    assert crew.rows(
        "SELECT count(*) FROM data_request_attachments WHERE request_id = :r", r=access
    ) == [(0,)]
    result = crew.rows("SELECT result FROM data_requests WHERE id = :r", r=erasure)[0][0]
    assert result == {"chat_messages_removed": 2}


async def test_removed_members_lose_mentions_in_their_unread_count(crew: Crew) -> None:
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    await crew.send(crew.asha, group, "@Ravi Kumar look")
    unread = await crew.run(crew.ravi, queries.unread)
    assert unread.mentions == 1
    await crew.run(crew.lead, service.remove_member, group, crew.ravi.account)
    assert (await crew.run(crew.ravi, queries.unread)).mentions == 0
