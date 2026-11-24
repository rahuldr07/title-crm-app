import asyncio
import json
from collections.abc import AsyncGenerator, AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager, suppress
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import Request

from tests.auth.conftest import signed_in
from tests.chat.conftest import Crew, Person
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity
from titlecrm.core.live import Hub
from titlecrm.modules.auth.dependencies import COOKIE, identify
from titlecrm.modules.chat import jobs, service
from titlecrm.modules.chat.schemas import MessageCreate
from titlecrm.modules.chat.stream import _events

type Frame = tuple[str, dict[str, Any]]
type Identify = Callable[..., Awaitable[Identity]] | None
QUIET = 0.4
WAIT = 10.0


def parse(raw: bytes) -> Frame:
    fields = dict(line.split(": ", 1) for line in raw.decode().strip().split("\n"))
    return fields["event"], json.loads(fields["data"])


class Stream:
    def __init__(self, frames: AsyncIterator[bytes]) -> None:
        self.frames = frames

    async def next(self, wait: float = WAIT) -> Frame:
        return parse(await asyncio.wait_for(anext(self.frames), wait))

    async def silent(self) -> bool:
        try:
            await asyncio.wait_for(anext(self.frames), QUIET)
        except TimeoutError:
            return True
        return False

    async def ended(self) -> list[Frame]:
        seen: list[Frame] = []
        async with asyncio.timeout(WAIT):
            async for raw in self.frames:
                seen.append(parse(raw))
        return seen


def request(crew: Crew, hub: Hub, raw: str | None = None, check: Identify = None) -> Request:
    state = SimpleNamespace(engine=crew.engine, hub=hub, identify=check)
    headers = [(b"cookie", f"{COOKIE}={raw}".encode())] if raw else []
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/api/chat/stream",
        "headers": headers,
        "query_string": b"",
        "app": SimpleNamespace(state=state),
    }
    return Request(scope)


async def open_stream(
    crew: Crew,
    hub: Hub,
    who: Person,
    ends_at: datetime | None = None,
    raw: str | None = None,
) -> Stream:
    ctx = await crew.ctx(who)
    signed = Identity(crew.tenant, UserActor(who.account), ctx.capabilities, ends_at=ends_at)
    stream = Stream(_events(request(crew, hub, raw, identify), ctx, signed))
    assert await stream.next() == ("resync", {})
    return stream


@asynccontextmanager
async def live(url: str, hub: Hub, *streams: Stream) -> AsyncIterator[None]:
    listener = asyncio.create_task(hub._listen(url))
    try:
        for stream in streams:
            assert await stream.next() == ("resync", {})
        yield
    finally:
        listener.cancel()
        with suppress(asyncio.CancelledError):
            await listener
        for stream in streams:
            if isinstance(stream.frames, AsyncGenerator):
                with suppress(BaseException):
                    await stream.frames.aclose()


async def test_a_committed_send_wakes_its_members_only(crew: Crew, app_url: str) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    hub = Hub()
    asha, ravi, meena = [
        await open_stream(crew, hub, who) for who in (crew.asha, crew.ravi, crew.meena)
    ]
    async with live(app_url, hub, asha, ravi, meena):
        await crew.send(crew.asha, direct, "the deed is recorded")
        wake = ("wake", {"k": "message", "c": str(direct), "a": str(crew.asha.account)})
        assert await asha.next() == wake
        assert await ravi.next() == wake
        assert await meena.silent()


async def sent_then_undone(crew: Crew, conversation: UUID) -> None:
    async with transaction(crew.engine, await crew.ctx(crew.asha)) as ctx:
        sent = MessageCreate(body="never mind", client_id=uuid7())
        await service.add_message(ctx, conversation, sent)
        raise RuntimeError("rolled back")


async def test_a_rolled_back_send_wakes_no_one(crew: Crew, app_url: str) -> None:
    direct = await crew.direct(crew.asha, crew.ravi)
    group = await crew.group(crew.lead, crew.asha, crew.ravi)
    hub = Hub()
    ravi = await open_stream(crew, hub, crew.ravi)
    async with live(app_url, hub, ravi):
        with pytest.raises(RuntimeError):
            await sent_then_undone(crew, direct)
        await crew.send(crew.asha, group, "this one stays")
        assert await ravi.next() == (
            "wake",
            {"k": "message", "c": str(group), "a": str(crew.asha.account)},
        )
    assert crew.rows("SELECT count(*) FROM chat_messages WHERE conversation_id = :c", c=direct) == [
        (0,)
    ]


async def test_a_chat_access_wake_closes_only_that_persons_stream(crew: Crew, app_url: str) -> None:
    await crew.group(crew.lead, crew.asha, crew.ravi)
    hub = Hub()
    ravi = await open_stream(crew, hub, crew.ravi)
    asha = await open_stream(crew, hub, crew.asha)
    async with live(app_url, hub, ravi, asha):
        crew.write("UPDATE accounts SET status = 'disabled' WHERE id = :a", a=crew.ravi.account)
        await crew.job(jobs.leave_company, account_id=crew.ravi.account)
        seen = await ravi.ended()
        assert seen
        assert {kind for kind, _ in seen} == {"wake"}
        assert {data["k"] for _, data in seen} == {"member"}
        assert await asha.next() == ("wake", {"k": "member", "c": seen[0][1]["c"]})


def last_seen(crew: Crew, who: Person) -> datetime:
    return crew.rows(
        "SELECT last_seen_at FROM account_sessions WHERE account_id = :a", a=who.account
    )[0][0]


async def test_a_session_re_check_does_not_touch_the_session(crew: Crew, app_url: str) -> None:
    raw = await signed_in(crew.engine, crew.tenant, crew.asha.account)
    crew.write(
        "UPDATE account_sessions SET last_seen_at = now() - interval '5 minutes'"
        " WHERE account_id = :a",
        a=crew.asha.account,
    )
    before = last_seen(crew, crew.asha)
    hub = Hub()
    asha = await open_stream(crew, hub, crew.asha, datetime.now(UTC) - timedelta(seconds=1), raw)
    assert await asha.next() == ("ping", {})
    assert await asha.silent()
    assert last_seen(crew, crew.asha) == before
    await identify(request(crew, hub, raw))
    assert last_seen(crew, crew.asha) > before


async def test_a_re_check_that_finds_the_session_ended_closes_the_stream(crew: Crew) -> None:
    raw = await signed_in(crew.engine, crew.tenant, crew.asha.account)
    crew.write(
        "UPDATE account_sessions SET revoked_at = now() WHERE account_id = :a",
        a=crew.asha.account,
    )
    hub = Hub()
    asha = await open_stream(crew, hub, crew.asha, datetime.now(UTC) - timedelta(seconds=1), raw)
    assert await asha.ended() == [("ping", {})]
