import hashlib
import hmac
import logging
from datetime import UTC, datetime, timedelta
from typing import Any, cast
from uuid import UUID, uuid7

from procrastinate import JobContext
from sqlalchemy import func, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import ENGINE, app, default_engine, defer
from titlecrm.core.models import InboundEvent

log = logging.getLogger("titlecrm.inbound")

UNHANDLED_AFTER = timedelta(minutes=10)
COUNT = text("SELECT count_unhandled_events(:before)")
TOLERANCE = timedelta(minutes=5)
SCHEME = "v1="
TIMESTAMP_DIGITS = 11


def sign(secret: bytes, timestamp: str, body: bytes) -> str:
    return SCHEME + hmac.new(secret, timestamp.encode() + b"." + body, hashlib.sha256).hexdigest()


def signed(
    secret: bytes, timestamp: str | None, signature: str | None, body: bytes, now: datetime
) -> bool:
    if timestamp is None or signature is None or not timestamp.isascii():
        return False
    if not timestamp.isdigit() or len(timestamp) > TIMESTAMP_DIGITS:
        return False
    sent = datetime.fromtimestamp(int(timestamp), UTC)
    fresh = abs(now - sent) <= TOLERANCE
    matches = hmac.compare_digest(sign(secret, timestamp, body).encode(), signature.encode())
    return matches and fresh


async def receive(
    ctx: RequestContext, provider: str, event_id: str, payload: dict[str, Any], handler: str
) -> bool:
    statement = (
        insert(InboundEvent)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            provider=provider,
            event_id=event_id,
            payload=payload,
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "provider", "event_id"])
        .returning(InboundEvent.id)
    )
    event = (await ctx.db.execute(statement)).scalar_one_or_none()
    if event is None:
        return False
    await defer(ctx, handler, event=event)
    return True


async def handled(ctx: RequestContext, event: UUID) -> None:
    await ctx.db.execute(
        update(InboundEvent).where(InboundEvent.id == event).values(handled_at=func.now())
    )


async def unhandled(engine: AsyncEngine, now: datetime) -> int:
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("inbound.check"), now=now)
    async with transaction(engine, platform, read_only=True) as ctx:
        stale = (await ctx.db.execute(COUNT, {"before": now - UNHANDLED_AFTER})).scalar_one()
    if stale:
        log.error("%s inbound events are still unhandled after %s", stale, UNHANDLED_AFTER)
    return stale


async def check(context: JobContext, timestamp: int) -> None:
    await unhandled(ENGINE.get() or default_engine(), datetime.now(UTC))


app.periodic(cron="*/5 * * * *")(
    cast(
        "Any",
        app.task(name="inbound.check_unhandled", queueing_lock="inbound.check", pass_context=True)(
            check
        ),
    )
)
