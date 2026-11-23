from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

from sqlalchemy import or_, select, text
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.inbound import handled, receive
from titlecrm.core.jobs import defer
from titlecrm.core.models import InboundEvent
from titlecrm.modules.clients import active_products, client_contacts
from titlecrm.modules.counties import county_names
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.loading import READ, recheck
from titlecrm.modules.intake.models import (
    DraftStatus,
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    MessageStatus,
)
from titlecrm.modules.intake.parsing import MAX_MESSAGE_BYTES, Parsed

EXTRACT = "intake.extract"
TOO_LARGE = f"The message is larger than {MAX_MESSAGE_BYTES >> 20} MB, so it was not kept."
UNREADABLE = "The message could not be read as an email, so it was not kept."
NOT_DUPLICATE = text("status <> 'duplicate'")
DOCUMENT_TYPES = ("application/pdf", "image/png", "image/jpeg", "image/tiff")
DOCUMENT_ENDINGS = (".pdf", ".png", ".jpg", ".jpeg", ".tif", ".tiff")


class Outcome(StrEnum):
    ACCEPTED = "accepted"
    DUPLICATE = "duplicate"
    REJECTED = "rejected"
    FAILED = "failed"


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


async def record(ctx: RequestContext, incoming: Incoming) -> Outcome:
    await ctx.set_command("intake.receive")
    payload = {
        "recipient": incoming.recipient,
        "bytes": incoming.size,
        "sha256": incoming.parsed.content_hash,
    }
    if not await receive(ctx, incoming.provider, incoming.event_id, payload, EXTRACT):
        return Outcome.DUPLICATE
    event = await ctx.db.scalar(
        select(InboundEvent.id).where(
            InboundEvent.provider == incoming.provider, InboundEvent.event_id == incoming.event_id
        )
    )
    if event is None:
        raise RuntimeError("the inbound event was stored but cannot be read back")
    row = _row(ctx, incoming, event)
    if incoming.parsed.too_large or incoming.parsed.unreadable:
        failed = {
            **row,
            "rfc_message_id": None,
            "raw_key": None,
            "status": MessageStatus.FAILED,
            "failure_reason": TOO_LARGE if incoming.parsed.too_large else UNREADABLE,
        }
        ctx.db.add(IntakeMessage(**failed))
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
            ctx.db.add_all(
                IntakeAttachment(
                    tenant_id=ctx.tenant_id,
                    message_id=incoming.message_id,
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
            )
            return Outcome.ACCEPTED
        earlier = await _earlier(ctx, incoming.parsed)
    copy = {**row, "raw_key": None, "status": MessageStatus.DUPLICATE, "duplicate_of_id": earlier}
    ctx.db.add(IntakeMessage(**copy))
    return Outcome.DUPLICATE


async def extract_draft(ctx: RequestContext, event: UUID) -> None:
    await ctx.set_command(EXTRACT)
    message = await ctx.db.scalar(
        select(IntakeMessage).where(IntakeMessage.inbound_event_id == event).with_for_update()
    )
    if message is not None and message.status is MessageStatus.NEW:
        found = rules.extract(
            rules.Mail(message.from_address, message.from_name, message.subject, message.text_body),
            [
                rules.ClientFact(c.id, c.code, c.name, c.billing_email)
                for c in await client_contacts(ctx)
            ],
            [rules.ProductFact(p.id, p.code, p.name) for p in await active_products(ctx)],
            [rules.CountyFact(c.id, c.state, c.name) for c in await county_names(ctx)],
        )
        draft = IntakeDraft(
            tenant_id=ctx.tenant_id,
            message_id=message.id,
            status=DraftStatus.NEEDS_REVIEW,
            client_id=found.client_id,
            client_file_number=found.client_file_number,
            product_id=found.product_id,
            tier=found.tier,
            property_street=found.property_street,
            property_city=found.property_city,
            property_state=found.property_state,
            property_zip=found.property_zip,
            county_id=found.county_id,
            buyers=list(found.buyers),
            sellers=list(found.sellers),
            evidence=dict(found.evidence),
            corrected=[],
        )
        files = await ctx.db.execute(
            select(IntakeAttachment.content_type, IntakeAttachment.filename).where(
                IntakeAttachment.message_id == message.id
            )
        )
        if any(
            file.content_type in DOCUMENT_TYPES or file.filename.lower().endswith(DOCUMENT_ENDINGS)
            for file in files
        ):
            draft.reading = "reading"
            await defer(ctx, READ, queueing_lock=f"intake.read:{message.id}", message=message.id)
        await recheck(ctx, draft)
        ctx.db.add(draft)
        message.status = MessageStatus.DRAFTED
    await handled(ctx, event)
