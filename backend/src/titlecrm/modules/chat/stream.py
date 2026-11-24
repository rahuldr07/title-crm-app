import asyncio
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from itertools import count

from fastapi import Request
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity
from titlecrm.core.errors import Problem
from titlecrm.core.live import Members, Wake
from titlecrm.modules.chat.queries import MY_IDS, PEERS

PING = 25.0
HEADERS = {"cache-control": "no-cache", "x-accel-buffering": "no"}


def _frame(number: int, event: str, data: dict[str, str], retry: int | None = None) -> bytes:
    lines = [f"id: {number}", f"event: {event}"]
    if retry is not None:
        lines.append(f"retry: {retry}")
    lines.append(f"data: {json.dumps(data, separators=(',', ':'))}")
    return ("\n".join(lines) + "\n\n").encode()


def _ids(wake: Wake) -> dict[str, str]:
    found = {"k": wake.kind, "c": wake.conversation_id, "a": wake.author_id}
    return {key: str(value) for key, value in found.items() if value is not None}


async def _events(request: Request, ctx: RequestContext, who: Identity) -> AsyncIterator[bytes]:
    engine = request.app.state.engine

    async def load() -> Members:
        async with transaction(engine, ctx, read_only=True) as fresh:
            mine = frozenset(await fresh.db.scalar(select(MY_IDS)) or ())
            rows = (await fresh.db.execute(PEERS)).tuples().all()
            return mine, frozenset(a for _, a in rows), frozenset(c for c, _ in rows)

    numbers = count(1)
    ends = who.ends_at
    async with request.app.state.hub.subscribe(who.tenant_id, who.actor.user_id, load) as wakes:
        yield _frame(next(numbers), "resync", {})
        while True:
            left = PING if ends is None else (ends - datetime.now(UTC)).total_seconds()
            try:
                async with asyncio.timeout(max(0.0, min(PING, left))):
                    wake = await anext(wakes)
            except TimeoutError:
                yield _frame(next(numbers), "ping", {})
                if left > PING:
                    continue
                try:
                    ends = (await request.app.state.identify(request, touch=False)).ends_at
                except Problem:
                    return
                continue
            if wake.kind == "access":
                return
            if wake.kind == "close":
                yield _frame(next(numbers), "close", {}, wake.retry)
                return
            if wake.kind == "resync":
                yield _frame(next(numbers), "resync", {})
            else:
                yield _frame(next(numbers), "wake", _ids(wake))


def open_stream(request: Request, ctx: RequestContext, who: Identity) -> StreamingResponse:
    ctx.require("chat.use")
    return StreamingResponse(
        _events(request, ctx, who), media_type="text/event-stream", headers=HEADERS
    )
