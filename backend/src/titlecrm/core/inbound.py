import base64
import binascii
import hashlib
import hmac
import logging
from collections.abc import Mapping
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

from procrastinate import JobContext
from sqlalchemy import func, text, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.context import RequestContext, platform_context
from titlecrm.core.database import transaction
from titlecrm.core.jobs import current_engine, defer, periodic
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


def svix_signed(secret: str, headers: Mapping[str, str], body: bytes, now: datetime) -> bool:
    message_id = headers.get("svix-id")
    timestamp = headers.get("svix-timestamp")
    signatures = headers.get("svix-signature")
    if message_id is None or timestamp is None or signatures is None or not timestamp.isascii():
        return False
    if not timestamp.isdigit() or len(timestamp) > TIMESTAMP_DIGITS:
        return False
    if abs(now - datetime.fromtimestamp(int(timestamp), UTC)) > TOLERANCE:
        return False
    try:
        key = base64.b64decode(secret.removeprefix("whsec_"))
    except binascii.Error:
        return False
    digest = hmac.new(key, f"{message_id}.{timestamp}.".encode() + body, hashlib.sha256).digest()
    expected = base64.b64encode(digest)
    return any(
        hmac.compare_digest(expected, entry[3:].encode())
        for entry in signatures.split()
        if entry.startswith("v1,")
    )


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
    async with transaction(engine, platform_context("inbound.check", now), read_only=True) as ctx:
        stale = (await ctx.db.execute(COUNT, {"before": now - UNHANDLED_AFTER})).scalar_one()
    if stale:
        log.error("%s inbound events are still unhandled after %s", stale, UNHANDLED_AFTER)
    return stale


@periodic("inbound.check_unhandled", "*/5 * * * *")
async def check(context: JobContext, timestamp: int) -> None:
    await unhandled(current_engine(), datetime.now(UTC))
