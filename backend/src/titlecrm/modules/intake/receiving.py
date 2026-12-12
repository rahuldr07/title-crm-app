import hashlib
from collections.abc import Sequence
from dataclasses import dataclass
from email.utils import parseaddr
from enum import StrEnum
from uuid import UUID, uuid7

from sqlalchemy import exists, or_, select, text
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.inbound import handled, receive
from titlecrm.core.jobs import defer
from titlecrm.core.models import InboundEvent
from titlecrm.modules.intake.history import Result, Step, note
from titlecrm.modules.intake.loading import READ
from titlecrm.modules.intake.models import (
    DraftStatus,
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    MessageStatus,
)
from titlecrm.modules.intake.parsing import MAX_MESSAGE_BYTES, Parsed, clean
from titlecrm.modules.intake.reading import read_email_note, reread

EXTRACT = "intake.extract"
FETCH = "intake.fetch_resend"
TOO_LARGE = f"The message is larger than {MAX_MESSAGE_BYTES >> 20} MB, so it was not kept."
UNREADABLE = "The message could not be read as an email, so it was not kept."
NOT_FETCHED = "The message could not be fetched from the mail provider."
NOT_DUPLICATE = text("status <> 'duplicate'")
OFFICE_TYPES = (
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/rtf",
    "text/rtf",
    "application/vnd.oasis.opendocument.text",
)
OFFICE_ENDINGS = (".doc", ".docx", ".rtf", ".odt")
DOCUMENT_TYPES = (
    "application/pdf",
    "application/octet-stream",
    "image/png",
    "image/x-png",
    "image/jpeg",
    "image/jpg",
    "image/pjpeg",
    "image/tiff",
    *OFFICE_TYPES,
)
DOCUMENT_ENDINGS = (".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff", *OFFICE_ENDINGS)


class Outcome(StrEnum):
    ACCEPTED = "accepted"
    DUPLICATE = "duplicate"
    REJECTED = "rejected"
    FAILED = "failed"


@dataclass(frozen=True, slots=True)
class Unfetched:
    address_id: UUID
    recipient: str
    email_id: str
    sender: str
    subject: str
    error: str


@dataclass(frozen=True, slots=True)
class Incoming:
    message_id: UUID
    address_id: UUID
    recipient: str
    provider: str
    event_id: str
    size: int
    raw_key: str | None
    attachment_keys: tuple[str, ...]
    parsed: Parsed
    dmarc: str


def _row(ctx: RequestContext, incoming: Incoming, event: UUID) -> dict[str, object]:
    parsed = incoming.parsed
    return {
        "id": incoming.message_id,
        "tenant_id": ctx.tenant_id,
        "address_id": incoming.address_id,
        "inbound_event_id": event,
        "provider": incoming.provider,
        "provider_event_id": incoming.event_id,
        "received_at": ctx.now,
        "from_address": parsed.from_address,
        "from_name": parsed.from_name,
        "to_address": incoming.recipient,
        "subject": parsed.subject,
        "text_body": parsed.text,
        "rfc_message_id": parsed.rfc_message_id,
        "content_hash": parsed.content_hash,
        "dmarc": incoming.dmarc,
        "raw_key": incoming.raw_key,
        "raw_size": incoming.size,
        "attachments_dropped": parsed.dropped,
        "status": MessageStatus.NEW,
    }


async def _earlier(ctx: RequestContext, parsed: Parsed) -> UUID | None:
    same = [IntakeMessage.content_hash == parsed.content_hash]
    if parsed.rfc_message_id:
        same.append(IntakeMessage.rfc_message_id == parsed.rfc_message_id)
    return await ctx.db.scalar(
        select(IntakeMessage.id)
        .where(IntakeMessage.status != MessageStatus.DUPLICATE, or_(*same))
        .order_by(IntakeMessage.received_at, IntakeMessage.id)
        .limit(1)
    )


def _unusable(incoming: Incoming) -> tuple[str, str]:
    if incoming.parsed.too_large:
        return "too_large", TOO_LARGE
    return "unreadable", UNREADABLE


async def _note_unusable(
    ctx: RequestContext, incoming: Incoming, message_id: UUID, reason: str
) -> None:
    detail: dict[str, object] = {
        "reason": reason,
        "bytes": incoming.size,
        "dmarc": incoming.dmarc,
    }
    await note(ctx, message_id, Step.RECEIVED, Result.FAILED, detail)


async def _attachments(
    ctx: RequestContext, incoming: Incoming, message_id: UUID
) -> list[IntakeAttachment]:
    attachments = [
        IntakeAttachment(
            tenant_id=ctx.tenant_id,
            message_id=message_id,
            position=position,
            filename=found.filename,
            content_type=found.content_type,
            size=len(found.data),
            storage_key=key,
            sha256=found.sha256,
        )
        for position, (found, key) in enumerate(
            zip(incoming.parsed.attachments, incoming.attachment_keys, strict=True)
        )
    ]
    ctx.db.add_all(attachments)
    await ctx.db.flush()
    return attachments


def has_documents(files: Sequence[IntakeAttachment]) -> bool:
    return any(
        file.content_type in DOCUMENT_TYPES or file.filename.lower().endswith(DOCUMENT_ENDINGS)
        for file in files
    )


def to_read(files: Sequence[IntakeAttachment]) -> bool:
    return has_documents(files) or settings().anthropic_api_key is not None


async def new_draft(
    ctx: RequestContext, message: IntakeMessage, *, problem: str | None, documents: bool
) -> None:
    await ctx.db.execute(
        insert(IntakeDraft)
        .values(
            tenant_id=ctx.tenant_id,
            message_id=message.id,
            position=0,
            status=DraftStatus.NEEDS_REVIEW,
            evidence={},
            corrected=[],
            readings={},
            reading="reading" if documents else "done",
            problem=problem,
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "message_id", "position"])
    )


async def record(ctx: RequestContext, incoming: Incoming) -> Outcome:
    await ctx.set_command("intake.receive")
    payload = {
        "recipient": incoming.recipient,
        "bytes": incoming.size,
        "sha256": incoming.parsed.content_hash,
    }
    if not await receive(ctx, incoming.provider, incoming.event_id, payload, EXTRACT):
        return await _refill(ctx, incoming)
    event = await ctx.db.scalar(
        select(InboundEvent.id).where(
            InboundEvent.provider == incoming.provider, InboundEvent.event_id == incoming.event_id
        )
    )
    if event is None:
        raise RuntimeError("the inbound event was stored but cannot be read back")
    row = _row(ctx, incoming, event)
    if incoming.parsed.too_large or incoming.parsed.unreadable:
        reason, why = _unusable(incoming)
        failed = {
            **row,
            "rfc_message_id": None,
            "raw_key": None,
            "status": MessageStatus.FAILED,
            "failure_reason": why,
        }
        stored = IntakeMessage(**failed)
        ctx.db.add(stored)
        await ctx.db.flush()
        await new_draft(ctx, stored, problem=reason, documents=False)
        await ctx.db.flush()
        await _note_unusable(ctx, incoming, stored.id, reason)
        return Outcome.FAILED
    earlier = await _earlier(ctx, incoming.parsed)
    if earlier is None:
        made = await ctx.db.scalar(
            insert(IntakeMessage)
            .values(row)
            .on_conflict_do_nothing(
                index_elements=["tenant_id", "rfc_message_id"], index_where=NOT_DUPLICATE
            )
            .returning(IntakeMessage.id)
        )
        if made is not None:
            stored = await ctx.db.get_one(IntakeMessage, made)
            attachments = await _attachments(ctx, incoming, stored.id)
            await new_draft(ctx, stored, problem=None, documents=to_read(attachments))
            await ctx.db.flush()
            await note(
                ctx,
                stored.id,
                Step.RECEIVED,
                Result.DONE,
                {
                    "attachments": len(attachments),
                    "dropped": incoming.parsed.dropped,
                    "dmarc": incoming.dmarc,
                },
            )
            return Outcome.ACCEPTED
        earlier = await _earlier(ctx, incoming.parsed)
    copy = {**row, "raw_key": None, "status": MessageStatus.DUPLICATE, "duplicate_of_id": earlier}
    ctx.db.add(IntakeMessage(**copy))
    return Outcome.DUPLICATE


async def _unfetched(ctx: RequestContext, email_id: str) -> IntakeMessage | None:
    return await ctx.db.scalar(
        select(IntakeMessage)
        .where(
            IntakeMessage.provider == "resend",
            IntakeMessage.provider_event_id == email_id,
            IntakeMessage.status == MessageStatus.FAILED,
            exists().where(
                IntakeDraft.message_id == IntakeMessage.id, IntakeDraft.problem == "not_fetched"
            ),
        )
        .with_for_update()
    )


async def record_unfetched(ctx: RequestContext, unfetched: Unfetched) -> None:
    await ctx.set_command("intake.receive")
    payload = {
        "email_id": unfetched.email_id,
        "recipient": unfetched.recipient,
        "address_id": str(unfetched.address_id),
        "from": unfetched.sender,
        "subject": unfetched.subject,
    }
    failed: dict[str, object] = {"reason": "not_fetched", "error": unfetched.error}
    if not await receive(ctx, "resend", unfetched.email_id, payload, EXTRACT):
        earlier = await _unfetched(ctx, unfetched.email_id)
        if earlier is not None:
            await note(ctx, earlier.id, Step.RECEIVED, Result.FAILED, failed)
        return
    event = await ctx.db.scalar(
        select(InboundEvent.id).where(
            InboundEvent.provider == "resend", InboundEvent.event_id == unfetched.email_id
        )
    )
    name, address = parseaddr(unfetched.sender)
    stored = IntakeMessage(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        address_id=unfetched.address_id,
        inbound_event_id=event,
        provider="resend",
        provider_event_id=unfetched.email_id,
        received_at=ctx.now,
        from_address=address.lower()[:320] if "@" in address else "",
        from_name=clean(name, 200) or None,
        to_address=unfetched.recipient,
        subject=unfetched.subject,
        text_body="",
        content_hash=hashlib.sha256(unfetched.email_id.encode()).hexdigest(),
        raw_size=0,
        status=MessageStatus.FAILED,
        failure_reason=NOT_FETCHED,
    )
    ctx.db.add(stored)
    await ctx.db.flush()
    await new_draft(ctx, stored, problem="not_fetched", documents=False)
    await ctx.db.flush()
    await note(ctx, stored.id, Step.RECEIVED, Result.FAILED, failed)


async def _refill(ctx: RequestContext, incoming: Incoming) -> Outcome:
    message = await _unfetched(ctx, incoming.event_id)
    if message is None or message.provider != incoming.provider:
        return Outcome.DUPLICATE
    draft = await ctx.db.scalar(
        select(IntakeDraft)
        .where(IntakeDraft.message_id == message.id, IntakeDraft.position == 0)
        .with_for_update()
    )
    if draft is None:
        return Outcome.DUPLICATE
    parsed = incoming.parsed
    if parsed.too_large or parsed.unreadable:
        reason, message.failure_reason = _unusable(incoming)
        draft.problem = reason
        await _note_unusable(ctx, incoming, message.id, reason)
        return Outcome.FAILED
    earlier = await _earlier(ctx, parsed)
    if earlier is not None and earlier != message.id:
        message.status = MessageStatus.DUPLICATE
        message.duplicate_of_id = earlier
        message.failure_reason = None
        draft.status = DraftStatus.DISMISSED
        draft.dismiss_reason = "The same mail had already arrived."
        draft.problem = None
        draft.decided_at = ctx.now
        await note(ctx, message.id, Step.RECEIVED, Result.SKIPPED, {"duplicate_of": str(earlier)})
        return Outcome.DUPLICATE
    kept = {"id", "inbound_event_id", "received_at"}
    for key, value in _row(ctx, incoming, message.id).items():
        if key not in kept:
            setattr(message, key, value)
    message.status = MessageStatus.NEW
    message.failure_reason = None
    attachments = await _attachments(ctx, incoming, message.id)
    draft.problem = None
    draft.reading = "reading" if to_read(attachments) else "done"
    await note(
        ctx,
        message.id,
        Step.RECEIVED,
        Result.DONE,
        {"attachments": len(attachments), "dropped": parsed.dropped, "dmarc": incoming.dmarc},
    )
    if message.inbound_event_id is not None:
        await defer(ctx, EXTRACT, event=message.inbound_event_id)
    return Outcome.ACCEPTED


async def extract_draft(ctx: RequestContext, event: UUID) -> None:
    await ctx.set_command(EXTRACT)
    message = await ctx.db.scalar(
        select(IntakeMessage).where(IntakeMessage.inbound_event_id == event).with_for_update()
    )
    if message is not None and message.status is MessageStatus.NEW:
        draft = await ctx.db.scalar(
            select(IntakeDraft).where(
                IntakeDraft.message_id == message.id, IntakeDraft.position == 0
            )
        )
        if draft is not None:
            if draft.reading == "reading":
                await defer(
                    ctx, READ, queueing_lock=f"intake.read:{message.id}", message=message.id
                )
            await reread(ctx, message.id, after=read_email_note(ctx, message.id))
            message.status = MessageStatus.DRAFTED
    await handled(ctx, event)
