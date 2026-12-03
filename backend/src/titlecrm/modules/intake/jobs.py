import asyncio
import base64
import hashlib
import logging
import re
from collections.abc import AsyncIterator, Sequence
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from functools import partial
from pathlib import Path
from typing import Any
from uuid import UUID, uuid7

from procrastinate import JobContext
from sqlalchemy import Row, exists, or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core import security
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, platform_context
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.core.inbound import handled, receive
from titlecrm.core.jobs import Work, current_engine, defer, in_flight, periodic, task
from titlecrm.core.models import InboundEvent
from titlecrm.infrastructure import claude, email, storage
from titlecrm.infrastructure.pdf_reading import read_file
from titlecrm.modules.intake import parsing, rules, service
from titlecrm.modules.intake.history import Result, Step, note
from titlecrm.modules.intake.loading import AUTOMATIC, CLAUDE, OPEN, READ, lock_message
from titlecrm.modules.intake.models import (
    IntakeAttachment,
    IntakeDraft,
    IntakeEvent,
    IntakeMessage,
    IntakePage,
    MessageStatus,
)
from titlecrm.modules.intake.reading import (
    SCANNED,
    StoredFile,
    StoredPage,
    conclude,
    read_email_note,
    record_claude,
    record_pages,
    reread,
)
from titlecrm.modules.intake.receiving import (
    FETCH,
    NOT_FETCHED,
    TOO_LARGE,
    Incoming,
    Outcome,
    Unfetched,
    extract_draft,
    new_draft,
    record,
    record_unfetched,
    to_read,
)
from titlecrm.modules.intake.schemas import ClaudeMail, ResendMail

log = logging.getLogger("titlecrm.intake")
LOOKUP = text("SELECT tenant_id, address_id FROM intake_tenant_by_address(:local)")
LOCAL = re.compile(r"[a-z0-9][a-z0-9-]{0,62}[a-z0-9]")
RECEIVER = "intake.receive"
MAX_BYTES = 24_000_000
MAX_IMAGES = 100
STALE_AFTER = timedelta(minutes=10)
SWEEP = "intake.sweep"
STALE = text("SELECT tenant_id, message_id, kind FROM intake_stale_messages(:before)")
PROMPT = (Path(__file__).parent / "templates" / "claude_reading.txt").read_text()


@dataclass(frozen=True, slots=True)
class Envelope:
    recipient: str
    raw: bytes
    provider: str
    event_id: str
    dmarc: str | None = None
    delivered: tuple[UUID, UUID] | None = None


@dataclass(frozen=True, slots=True)
class Receipt:
    outcome: Outcome
    message_id: UUID | None


async def _lookup(ctx: RequestContext, recipient: str) -> Row[Any] | None:
    local, _, domain = recipient.strip().lower().rpartition("@")
    if domain == settings().intake_domain and LOCAL.fullmatch(local):
        return (await ctx.db.execute(LOOKUP, {"local": local})).first()
    return None


async def _resolve(
    engine: AsyncEngine, envelope: Envelope, now: datetime
) -> tuple[UUID, UUID] | None:
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor(RECEIVER), now=now)
    async with transaction(engine, anonymous) as ctx:
        found = await _lookup(ctx, envelope.recipient)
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


async def take_resend(
    engine: AsyncEngine, svix_id: str, mail: ResendMail, now: datetime | None = None
) -> int:
    now = now or datetime.now(UTC)
    anonymous = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor(RECEIVER), now=now)
    companies: dict[UUID, tuple[UUID, str]] = {}
    async with transaction(engine, anonymous) as ctx:
        for recipient in (*mail.received_for, *mail.to):
            found = await _lookup(ctx, recipient)
            if found is not None and found.tenant_id not in companies:
                companies[found.tenant_id] = (found.address_id, recipient.strip().lower()[:320])
        if not companies:
            await security.record(
                ctx,
                "intake.rejected",
                None,
                {
                    "provider": "resend",
                    "event_id": svix_id[:200],
                    "recipients": len(mail.received_for) + len(mail.to),
                    "email_id": mail.email_id[:200],
                },
            )
            return 0
    for tenant_id, (address_id, recipient) in companies.items():
        company = RequestContext(
            scope=Scope.TENANT, actor=SystemActor(RECEIVER), tenant_id=tenant_id, now=now
        )
        payload = {
            "email_id": mail.email_id,
            "recipient": recipient,
            "address_id": str(address_id),
            "from": mail.sender[:320],
            "subject": mail.subject[:500],
        }
        async with transaction(engine, company) as ctx:
            await ctx.set_command(RECEIVER)
            await receive(ctx, "resend.webhook", svix_id, payload, FETCH)
    return len(companies)


async def fetch_gave_up(work: Work, facts: dict[str, Any], error: str) -> None:
    event = UUID(str(facts["event"]))
    async with work.write() as ctx:
        payload = await ctx.db.scalar(select(InboundEvent.payload).where(InboundEvent.id == event))
        if payload is None:
            return
        await record_unfetched(
            ctx,
            Unfetched(
                UUID(payload["address_id"]),
                payload["recipient"],
                payload["email_id"],
                payload["from"],
                payload["subject"],
                error,
            ),
        )
        await handled(ctx, event)


@task(FETCH, attempts=5, on_give_up=fetch_gave_up)
async def fetch_resend(work: Work, event: UUID) -> None:
    async with work.read() as ctx:
        payload = await ctx.db.scalar(select(InboundEvent.payload).where(InboundEvent.id == event))
    if payload is None:
        return
    found = await email.received(payload["email_id"], parsing.MAX_MESSAGE_BYTES)
    tenant_id = work.ctx.tenant_id
    if tenant_id is None:
        raise RuntimeError("The fetch job has no company")
    envelope = Envelope(
        payload["recipient"],
        found.raw,
        "resend",
        payload["email_id"],
        found.dmarc,
        (tenant_id, UUID(payload["address_id"])),
    )
    receipt = await receive_message(work.engine, envelope)
    if receipt.outcome is Outcome.REJECTED:
        raise RuntimeError("The fetched mail was not delivered to its company")
    async with work.write() as ctx:
        await handled(ctx, event)


async def receive_message(
    engine: AsyncEngine, envelope: Envelope, now: datetime | None = None
) -> Receipt:
    now = now or datetime.now(UTC)
    resolved = envelope.delivered or await _resolve(engine, envelope, now)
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
        dmarc=envelope.dmarc or parsed.dmarc,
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


async def gave_up(step: Step, work: Work, facts: dict[str, Any], error: str) -> None:
    async with work.write() as ctx:
        await ctx.set_command("intake.give_up")
        event = UUID(str(facts["event"])) if "event" in facts else None
        held = None
        if event is not None:
            held = await ctx.db.scalar(
                select(IntakeMessage)
                .where(IntakeMessage.inbound_event_id == event)
                .with_for_update()
            )
            message = held.id if held else None
        else:
            message = UUID(str(facts["message"]))
        if message is None:
            return
        await lock_message(ctx, message)
        await ctx.db.execute(
            update(IntakeDraft).where(IntakeDraft.message_id == message).values(reading="done")
        )
        await note(ctx, message, step, Result.FAILED, {"error": error})
        if event is not None and held is not None:
            if held.status is MessageStatus.NEW:
                held.status = MessageStatus.DRAFTED
            await handled(ctx, event)


@task("intake.extract", attempts=3, on_give_up=partial(gave_up, Step.READ_EMAIL))
async def extract(work: Work, event: UUID) -> None:
    async with work.write() as ctx:
        await extract_draft(ctx, event)


@task(READ, queue="pdf", attempts=3, on_give_up=partial(gave_up, Step.READ_FILES))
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
    if tenant_id is None:
        return
    if not files:
        async with work.write() as ctx:
            await ctx.set_command(READ)
            await conclude(ctx, message)
        return
    found: dict[UUID, StoredFile] = {}
    written: list[str] = []
    try:
        for file in files:
            reading = await read_file(
                await storage.get(file.storage_key), file.content_type, file.filename
            )
            pages: list[StoredPage] = []
            for page in reading.pages:
                name = f"{file.position}-{page.number}"
                image, thumb = (
                    storage.key_for(tenant_id, "intake", str(message), "pages", f"{name}{end}.png")
                    for end in ("", "-thumb")
                )
                for key, data in ((image, page.image), (thumb, page.thumb)):
                    await storage.put(key, data, "image/png")
                    written.append(key)
                lines: list[dict[str, object]] = [
                    {"t": line.text, "b": list(line.box)} for line in page.lines
                ]
                pages.append(
                    StoredPage(
                        page.number, page.width, page.height, page.scanned, lines, image, thumb
                    )
                )
            found[file.id] = StoredFile(reading.state.value, reading.page_count, tuple(pages))
        async with work.write() as ctx:
            await record_pages(ctx, message, found)
    except Exception:
        await _discard(None, tuple(written))
        raise


def _block(kind: str, media_type: str, data: bytes) -> dict[str, object]:
    source = {"type": "base64", "media_type": media_type, "data": base64.b64encode(data).decode()}
    return {"type": kind, "source": source}


async def _content(
    files: Sequence[Row[Any]], images: Sequence[Row[Any]], email: str
) -> list[dict[str, object]] | None:
    content: list[dict[str, object]] = []
    size = count = 0
    for number, file in enumerate(files, start=1):
        blocks: list[dict[str, object]] = []
        if file.wanted:
            data = await storage.get(file.storage_key)
            if data.startswith(b"%PDF-") and file.page_count == file.pages_kept:
                blocks.append(_block("document", "application/pdf", data))
            else:
                for page in images:
                    if page.attachment_id == file.id:
                        data = await storage.get(page.image_key)
                        blocks.append(_block("image", "image/png", data))
        added = sum(len(str(block["source"])) for block in blocks)
        pictures = sum(block["type"] == "image" for block in blocks)
        if not blocks or size + added > MAX_BYTES or count + pictures > MAX_IMAGES:
            if file.form:
                return None
            content.append({"type": "text", "text": f"Document {number} (not included)"})
            continue
        size, count = size + added, count + pictures
        content.append({"type": "text", "text": f"Document {number}"})
        content.extend(blocks)
    content.append({"type": "text", "text": f"Document {len(files) + 1} (the email)\n{email}"})
    return content


@task(CLAUDE, attempts=3, on_give_up=partial(gave_up, Step.READ_WITH_CLAUDE))
async def read_with_claude(work: Work, message: UUID) -> None:
    async with work.read() as ctx:
        wanted = await ctx.db.scalar(
            select(exists().where(IntakeDraft.message_id == message, IntakeDraft.status.in_(OPEN)))
        )
        files = (
            await ctx.db.execute(
                select(
                    IntakeAttachment.id,
                    IntakeAttachment.storage_key,
                    IntakeAttachment.page_count,
                    IntakeAttachment.pages_kept,
                    or_(
                        IntakeAttachment.role == "form", IntakeAttachment.read_state.in_(SCANNED)
                    ).label("wanted"),
                    (IntakeAttachment.role == "form").label("form"),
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
                select(
                    IntakeMessage.from_address,
                    IntakeMessage.from_name,
                    IntakeMessage.subject,
                    IntakeMessage.text_body,
                    IntakeMessage.dmarc,
                ).where(IntakeMessage.id == message)
            )
        ).one()
        email = "\n".join(
            rules.email_source(
                rules.Mail(mail.from_address, mail.from_name, mail.subject, mail.text_body)
            ).lines
        )
    reading = None
    blank = not files and not email.strip()
    unread: tuple[Result, dict[str, object]] | None = None
    try:
        if settings().anthropic_api_key is None:
            unread = (Result.SKIPPED, {"reason": "no key"})
        elif not wanted:
            unread = (Result.SKIPPED, {"reason": "closed"})
        elif mail.dmarc == "fail":
            unread = (Result.SKIPPED, {"reason": "sender not verified"})
        elif (content := None if blank else await _content(files, images, email)) is None:
            unread = (Result.SKIPPED, {"reason": "nothing to send"})
        else:
            reading = await claude.parse(system=PROMPT, content=content, output=ClaudeMail)
    except Exception as error:
        unread = (Result.FAILED, {"error": type(error).__name__})
        log.warning("claude reading of message %s failed with %s", message, type(error).__name__)
    async with work.write() as ctx:
        await record_claude(ctx, message, reading, [file.id for file in files], unread)


async def automatic_gave_up(work: Work, facts: dict[str, Any], error: str) -> None:
    draft = UUID(str(facts["draft"]))
    async with work.write() as ctx:
        await ctx.set_command("intake.give_up")
        found = await ctx.db.scalar(
            select(IntakeDraft).where(IntakeDraft.id == draft).with_for_update()
        )
        if found is None or found.status not in OPEN:
            return
        await note(
            ctx, found.message_id, Step.ORDER_CREATED, Result.FAILED, {"error": error}, found.id
        )


@task(AUTOMATIC, attempts=3, on_give_up=automatic_gave_up)
async def create_automatically(work: Work, draft: UUID) -> None:
    try:
        async with work.write() as ctx:
            await service.create_automatically(
                replace(ctx, capabilities=service.AUTOMATIC_CAPABILITIES), draft
            )
    except Problem as error:
        async with work.write() as ctx:
            await service.not_created(
                replace(ctx, capabilities=service.AUTOMATIC_CAPABILITIES), draft, error.code
            )


async def _recover(ctx: RequestContext, message_id: UUID) -> None:
    message = await ctx.db.get(IntakeMessage, message_id, with_for_update=True)
    if message is None or message.status not in (MessageStatus.NEW, MessageStatus.FAILED):
        return
    held = await ctx.db.scalar(select(IntakeDraft.id).where(IntakeDraft.message_id == message_id))
    if held is not None:
        return
    files = list(
        await ctx.db.scalars(
            select(IntakeAttachment).where(IntakeAttachment.message_id == message_id)
        )
    )
    failed = message.status is MessageStatus.FAILED
    problem = None
    if failed:
        problem = {TOO_LARGE: "too_large", NOT_FETCHED: "not_fetched"}.get(
            message.failure_reason or "", "unreadable"
        )
    documents = not failed and to_read(files)
    await new_draft(ctx, message, problem=problem, documents=documents)
    if not failed:
        await reread(ctx, message_id, after=read_email_note(ctx, message_id))
        message.status = MessageStatus.DRAFTED
        if message.inbound_event_id is not None:
            await handled(ctx, message.inbound_event_id)
    if documents:
        await defer(ctx, READ, queueing_lock=f"intake.read:{message_id}", message=message_id)
    await note(ctx, message_id, Step.RECOVERED, Result.DONE, {"problem": problem})


async def _unstick(ctx: RequestContext, message_id: UUID) -> None:
    await lock_message(ctx, message_id)
    stopped = await ctx.db.scalar(
        update(IntakeDraft)
        .where(
            IntakeDraft.message_id == message_id,
            IntakeDraft.reading == "reading",
            ~select(IntakeMessage.id)
            .where(IntakeMessage.id == message_id, IntakeMessage.status == MessageStatus.NEW)
            .exists(),
            ~or_(*(in_flight(name, "message", IntakeDraft.message_id) for name in (READ, CLAUDE))),
        )
        .values(reading="done")
        .returning(IntakeDraft.id)
    )
    if stopped is not None:
        files_read = await ctx.db.scalar(
            select(
                exists().where(
                    IntakeEvent.message_id == message_id,
                    IntakeEvent.step == Step.READ_FILES,
                    IntakeEvent.result == Result.DONE,
                )
            )
        )
        step = Step.READ_WITH_CLAUDE if files_read else Step.READ_FILES
        await note(ctx, message_id, step, Result.FAILED, {"error": "stopped"})


async def repair(engine: AsyncEngine, now: datetime) -> int:
    async with transaction(engine, platform_context(SWEEP, now), read_only=True) as ctx:
        stale = list(await ctx.db.execute(STALE, {"before": now - STALE_AFTER}))
    for row in stale:
        scoped = RequestContext(
            scope=Scope.TENANT, actor=SystemActor(SWEEP), tenant_id=row.tenant_id, now=now
        )
        try:
            async with transaction(engine, scoped) as ctx:
                await ctx.set_command(SWEEP)
                if row.kind == "no_draft":
                    await _recover(ctx, row.message_id)
                else:
                    await _unstick(ctx, row.message_id)
        except Exception:
            log.exception("could not repair %s intake message %s", row.kind, row.message_id)
    return len(stale)


@periodic(SWEEP, "*/5 * * * *")
async def sweep(context: JobContext, timestamp: int) -> None:
    await repair(current_engine(), datetime.now(UTC))
