import asyncio
import json
import logging
import secrets
import signal
import threading
from collections.abc import Awaitable, Callable
from contextlib import suppress
from dataclasses import dataclass
from types import FrameType, TracebackType
from typing import Literal, Self
from uuid import UUID

import psycopg
from sqlalchemy import text

from titlecrm.core.context import RequestContext

log = logging.getLogger("titlecrm.live")

type Channel = Literal["chat", "chat_access"]
type Members = tuple[frozenset[UUID], frozenset[UUID], frozenset[UUID]]
type Loader = Callable[[], Awaitable[Members]]

NOTIFY = text("SELECT pg_notify(:channel, :payload)")
PAYLOAD_LIMIT = 1024
QUEUE_SIZE = 100
BACKOFF = (1, 2, 5, 10)
USAGE_EVERY = 60
USAGE_WARNING = 0.5
RETRY_MS = (1000, 5000)
EXIT_SIGNALS = (signal.SIGINT, signal.SIGTERM)


@dataclass(frozen=True, slots=True)
class Wake:
    kind: str
    conversation_id: UUID | None = None
    author_id: UUID | None = None
    retry: int | None = None


RESYNC = Wake("resync")
ACCESS = Wake("access")


async def publish(ctx: RequestContext, channel: Channel, payload: dict[str, str]) -> None:
    if ctx.tenant_id is None:
        raise ValueError("a live update belongs to a company")
    body = json.dumps({**payload, "tenant": str(ctx.tenant_id)}, separators=(",", ":"))
    size = len(body.encode())
    if size > PAYLOAD_LIMIT:
        raise ValueError(f"a live payload of {size} bytes is over the {PAYLOAD_LIMIT} byte limit")
    await ctx.db.execute(NOTIFY, {"channel": channel, "payload": body})


def _id(value: object) -> UUID | None:
    return UUID(value) if isinstance(value, str) and value else None


class Subscription:
    def __init__(self, hub: Hub, tenant: UUID, account: UUID, loader: Loader) -> None:
        self.hub = hub
        self.tenant = tenant
        self.account = account
        self.conversations: frozenset[UUID] = frozenset()
        self.peers: frozenset[UUID] = frozenset()
        self.membered: frozenset[UUID] = frozenset()
        self._loader = loader
        self._queue: asyncio.Queue[Wake] = asyncio.Queue(QUEUE_SIZE)
        self._reloading: asyncio.Task[None] | None = None
        self._dirty = False
        self._ended = False

    async def __aenter__(self) -> Self:
        self.conversations, self.peers, self.membered = await self._loader()
        self.hub._subscriptions.setdefault(self.tenant, set()).add(self)
        return self

    async def __aexit__(
        self,
        kind: type[BaseException] | None,
        error: BaseException | None,
        trace: TracebackType | None,
    ) -> None:
        found = self.hub._subscriptions.get(self.tenant, set())
        found.discard(self)
        if not found:
            self.hub._subscriptions.pop(self.tenant, None)
        if self._reloading is not None:
            self._reloading.cancel()

    def __aiter__(self) -> Self:
        return self

    async def __anext__(self) -> Wake:
        if self._ended:
            raise StopAsyncIteration
        wake = await self._queue.get()
        self._ended = wake.kind == "close"
        return wake

    def offer(self, wake: Wake) -> None:
        try:
            self._queue.put_nowait(wake)
        except asyncio.QueueFull:
            self._replace(RESYNC)

    def close(self, retry: int) -> None:
        if self._reloading is not None:
            self._reloading.cancel()
        self._replace(Wake("close", retry=retry))

    def reload(self) -> None:
        if self._reloading is not None and not self._reloading.done():
            self._dirty = True
            return
        self._reloading = asyncio.create_task(self._reload())

    def _replace(self, wake: Wake) -> None:
        while not self._queue.empty():
            self._queue.get_nowait()
        self._queue.put_nowait(wake)

    async def _reload(self) -> None:
        self._dirty = True
        while self._dirty:
            self._dirty = False
            try:
                self.conversations, self.peers, self.membered = await self._loader()
            except Exception:
                log.exception("could not reload the conversations of a live subscriber")
                self.offer(RESYNC)


class Hub:
    def __init__(self) -> None:
        self._subscriptions: dict[UUID, set[Subscription]] = {}
        self._task: asyncio.Task[None] | None = None

    def start(self, dsn: str) -> None:
        self._task = asyncio.create_task(self._listen(dsn))
        if threading.current_thread() is threading.main_thread():
            for number in EXIT_SIGNALS:
                self._close_on(number)

    def close(self) -> None:
        for found in list(self._subscriptions.values()):
            for subscription in list(found):
                subscription.close(RETRY_MS[0] + secrets.randbelow(RETRY_MS[1] - RETRY_MS[0] + 1))

    async def stop(self) -> None:
        self.close()
        if self._task is not None:
            self._task.cancel()
            with suppress(asyncio.CancelledError):
                await self._task
            self._task = None

    def _close_on(self, number: int) -> None:
        previous = signal.getsignal(number)
        if not callable(previous):
            return
        loop = asyncio.get_running_loop()

        def handle(received: int, frame: FrameType | None) -> None:
            loop.call_soon_threadsafe(self.close)
            previous(received, frame)

        signal.signal(number, handle)

    def subscribe(self, tenant: UUID, account: UUID, loader: Loader) -> Subscription:
        return Subscription(self, tenant, account, loader)

    def _broadcast(self, wake: Wake) -> None:
        for found in list(self._subscriptions.values()):
            for subscription in list(found):
                subscription.offer(wake)

    def _dispatch(self, channel: str, raw: str) -> None:
        try:
            found = json.loads(raw)
            tenant = UUID(found["tenant"])
            kind = found.get("kind")
            account = _id(found.get("account"))
            wake = Wake(str(kind), _id(found.get("conversation")), _id(found.get("author")))
        except ValueError, KeyError, TypeError, AttributeError:
            log.warning("ignored a malformed %s notification", channel)
            return
        for subscription in list(self._subscriptions.get(tenant, ())):
            if channel == "chat_access":
                if account is None or subscription.account == account:
                    subscription.offer(ACCESS)
            elif kind == "presence":
                if account in subscription.peers:
                    subscription.offer(Wake("presence", author_id=account))
            elif kind == "member" and (
                subscription.account == account or wake.conversation_id in subscription.membered
            ):
                subscription.reload()
                subscription.offer(wake)
            elif kind and (
                wake.conversation_id is None or wake.conversation_id in subscription.conversations
            ):
                subscription.offer(wake)

    async def _listen(self, dsn: str) -> None:
        failures = 0
        while True:
            try:
                async with await psycopg.AsyncConnection.connect(
                    dsn,
                    autocommit=True,
                    keepalives=1,
                    keepalives_idle=30,
                    keepalives_interval=10,
                    keepalives_count=3,
                ) as db:
                    await db.execute("LISTEN chat")
                    await db.execute("LISTEN chat_access")
                    self._broadcast(RESYNC)
                    while True:
                        async for note in db.notifies(timeout=USAGE_EVERY):
                            self._dispatch(note.channel, note.payload)
                        async with asyncio.timeout(10):
                            await self._measure(db)
                        failures = 0
            except Exception as error:
                delay = BACKOFF[min(failures, len(BACKOFF) - 1)]
                failures += 1
                log.warning(
                    "the live listener lost the database with %s; reconnecting in %s s",
                    type(error).__name__,
                    delay,
                )
                await asyncio.sleep(delay)

    async def _measure(self, db: psycopg.AsyncConnection) -> None:
        row = await (await db.execute("SELECT pg_notification_queue_usage()")).fetchone()
        usage = float(row[0]) if row else 0.0
        report = log.warning if usage > USAGE_WARNING else log.info
        report("the notification queue is %.1f%% full", usage * 100)
