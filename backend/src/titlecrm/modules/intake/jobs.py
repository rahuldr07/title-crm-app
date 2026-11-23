import asyncio
import base64
import hashlib
import logging
import re
from collections.abc import AsyncIterator
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID, uuid7

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core import security
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work, task
from titlecrm.infrastructure import claude, storage
from titlecrm.infrastructure.pdf_reading import FileReading, read_file
from titlecrm.modules.intake import parsing
from titlecrm.modules.intake.loading import CLAUDE, READ
from titlecrm.modules.intake.models import IntakeAttachment, IntakeMessage, IntakePage
from titlecrm.modules.intake.reading import SCANNED, record_claude, record_pages
from titlecrm.modules.intake.receiving import Incoming, Outcome, extract_draft, record
from titlecrm.modules.intake.schemas import ClaudeReading

log = logging.getLogger("titlecrm.intake")
LOOKUP = text("SELECT tenant_id, address_id FROM intake_tenant_by_address(:local)")
LOCAL = re.compile(r"[a-z0-9][a-z0-9-]{0,62}[a-z0-9]")
RECEIVER = "intake.receive"
PROMPT = (Path(__file__).parent / "templates" / "claude_reading.txt").read_text()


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


@task(READ, queue="pdf", attempts=3)
async def read_documents(work: Work, message: UUID) -> None:
    async with work.read() as ctx:
        files = (
            await ctx.db.execute(
                select(
                    IntakeAttachment.id,
                    IntakeAttachment.position,
                    IntakeAttachment.storage_key,
                    IntakeAttachment.content_type,
                    IntakeAttachment.filename,
                ).where(
                    IntakeAttachment.message_id == message, IntakeAttachment.read_state.is_(None)
                )
            )
        ).all()
        tenant_id = ctx.tenant_id
    if tenant_id is None or not files:
        return
    found: dict[UUID, tuple[FileReading, tuple[tuple[str, str], ...]]] = {}
    written: list[str] = []
    try:
        for file in files:
            reading = await read_file(
                await storage.get(file.storage_key), file.content_type, file.filename
            )
            keys: list[tuple[str, str]] = []
            for page in reading.pages:
                name = f"{file.position}-{page.number}"
                image, thumb = (
                    storage.key_for(tenant_id, "intake", str(message), "pages", f"{name}{end}.png")
                    for end in ("", "-thumb")
                )
                for key, data in ((image, page.image), (thumb, page.thumb)):
                    await storage.put(key, data, "image/png")
                    written.append(key)
                keys.append((image, thumb))
            kept = tuple(replace(page, image=b"", thumb=b"") for page in reading.pages)
            found[file.id] = (replace(reading, pages=kept), tuple(keys))
        async with work.write() as ctx:
            await record_pages(ctx, message, found)
    except Exception:
        await _discard(None, tuple(written))
        raise


def _block(kind: str, media_type: str, data: bytes) -> dict[str, object]:
    source = {"type": "base64", "media_type": media_type, "data": base64.b64encode(data).decode()}
    return {"type": kind, "source": source}


@task(CLAUDE, attempts=3)
async def read_with_claude(work: Work, message: UUID) -> None:
    async with work.read() as ctx:
        files = (
            await ctx.db.execute(
                select(
                    IntakeAttachment.id,
                    IntakeAttachment.storage_key,
                    IntakeAttachment.page_count,
                    IntakeAttachment.pages_kept,
                )
                .where(
                    IntakeAttachment.message_id == message,
                    IntakeAttachment.read_state.in_(("read", *SCANNED)),
                )
                .order_by(IntakeAttachment.position)
            )
        ).all()
        images = (
            await ctx.db.execute(
                select(IntakePage.attachment_id, IntakePage.image_key)
                .where(IntakePage.attachment_id.in_([file.id for file in files]))
                .order_by(IntakePage.number)
            )
        ).all()
        mail = (
            await ctx.db.execute(
                select(IntakeMessage.subject, IntakeMessage.text_body).where(
                    IntakeMessage.id == message
                )
            )
        ).one()
    reading = None
    try:
        content: list[dict[str, object]] = []
        for number, file in enumerate(files, start=1):
            content.append({"type": "text", "text": f"Document {number}"})
            data = await storage.get(file.storage_key)
            if data.startswith(b"%PDF-") and file.page_count == file.pages_kept:
                content.append(_block("document", "application/pdf", data))
                continue
            for page in images:
                if page.attachment_id == file.id:
                    content.append(_block("image", "image/png", await storage.get(page.image_key)))
        email = (
            f"Document {len(files) + 1} (the email)\nSubject: {mail.subject}\n\n{mail.text_body}"
        )
        content.append({"type": "text", "text": email})
        reading = await claude.parse(system=PROMPT, content=content, output=ClaudeReading)
    except Exception as error:
        log.warning("claude reading of message %s failed with %s", message, type(error).__name__)
    async with work.write() as ctx:
        await record_claude(ctx, message, reading, [file.id for file in files])
