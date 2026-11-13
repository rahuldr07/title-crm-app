import asyncio
import hashlib
import logging
import re
from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import UTC, datetime
from uuid import UUID, uuid7

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core import security
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work, task
from titlecrm.infrastructure import storage
from titlecrm.modules.intake import parsing
from titlecrm.modules.intake.receiving import Incoming, Outcome, extract_draft, record

log = logging.getLogger("titlecrm.intake")
LOOKUP = text("SELECT tenant_id, address_id FROM intake_tenant_by_address(:local)")
LOCAL = re.compile(r"[a-z0-9][a-z0-9-]{0,62}[a-z0-9]")
RECEIVER = "intake.receive"


@dataclass(frozen=True, slots=True)
class Envelope:
    recipient: str
    raw: bytes
    provider: str
    event_id: str


@dataclass(frozen=True, slots=True)
class Receipt:
    outcome: Outcome
    message_id: UUID | None


async def _resolve(
    engine: AsyncEngine, envelope: Envelope, now: datetime
) -> tuple[UUID, UUID] | None:
    local, _, domain = envelope.recipient.strip().lower().rpartition("@")
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor(RECEIVER), now=now)
    async with transaction(engine, anonymous) as ctx:
        found = None
        if domain == settings().intake_domain and LOCAL.fullmatch(local):
            found = (await ctx.db.execute(LOOKUP, {"local": local})).first()
        if found is None:
            await security.record(
                ctx,
                "intake.rejected",
                None,
                {
                    "provider": envelope.provider,
                    "event_id": envelope.event_id[:200],
                    "recipient_sha256": hashlib.sha256(envelope.recipient.encode()).hexdigest(),
                    "bytes": len(envelope.raw),
                },
            )
            return None
    return found.tenant_id, found.address_id


async def receive_message(
    engine: AsyncEngine, envelope: Envelope, now: datetime | None = None
) -> Receipt:
    now = now or datetime.now(UTC)
    resolved = await _resolve(engine, envelope, now)
    if resolved is None:
        log.warning("intake %s event refused: unknown recipient", envelope.provider)
        return Receipt(Outcome.REJECTED, None)
    tenant_id, address_id = resolved
    parsed = await asyncio.to_thread(parsing.parse, envelope.raw)
    message_id = uuid7()
    folder = ("intake", str(message_id))
    raw_key = (
        None
        if parsed.too_large or parsed.unreadable
        else storage.key_for(tenant_id, *folder, "raw.eml")
    )
    keys = tuple(
        storage.key_for(tenant_id, *folder, f"attachment-{position}")
        for position in range(len(parsed.attachments))
    )
    if raw_key is not None:
        await storage.put(raw_key, envelope.raw, "message/rfc822")
    for key, found in zip(keys, parsed.attachments, strict=True):
        await storage.put(key, found.data, found.content_type)
    company = RequestContext(
        scope=Scope.TENANT, actor=SystemActor(RECEIVER), tenant_id=tenant_id, now=now
    )
    incoming = Incoming(
        message_id=message_id,
        address_id=address_id,
        recipient=envelope.recipient.strip().lower()[:320],
        provider=envelope.provider,
        event_id=envelope.event_id,
        size=len(envelope.raw),
        raw_key=raw_key,
        attachment_keys=keys,
        parsed=parsed,
    )
    try:
        async with transaction(engine, company) as ctx:
            outcome = await record(ctx, incoming)
    except Exception:
        await _discard(raw_key, keys)
        raise
    if outcome is not Outcome.ACCEPTED:
        await _discard(raw_key, keys)
    log.info("intake %s event %s as message %s", envelope.provider, outcome.value, message_id)
    return Receipt(outcome, message_id)


async def _discard(raw_key: str | None, keys: tuple[str, ...]) -> None:
    for key in (*([raw_key] if raw_key else []), *keys):
        await storage.delete(key)


async def file_body(key: str) -> AsyncIterator[bytes]:
    yield await storage.get(key)


@task("intake.extract", attempts=3)
async def extract(work: Work, event: UUID) -> None:
    async with work.write() as ctx:
        await extract_draft(ctx, event)
