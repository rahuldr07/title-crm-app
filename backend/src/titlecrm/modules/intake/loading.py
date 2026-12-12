from collections import defaultdict
from collections.abc import Sequence
from dataclasses import asdict, replace
from typing import Literal, cast
from uuid import UUID

from sqlalchemy import ColumnElement, and_, case, exists, func, or_, select, type_coerce

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound
from titlecrm.core.jobs import in_flight
from titlecrm.modules.clients import client_contacts
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.history import Result, Step, history, note
from titlecrm.modules.intake.learning import known
from titlecrm.modules.intake.models import (
    DraftKind,
    DraftStatus,
    IntakeAddress,
    IntakeAlias,
    IntakeAttachment,
    IntakeDraft,
    IntakeEvent,
    IntakeMessage,
)
from titlecrm.modules.intake.schemas import (
    AddressOut,
    AttachmentOut,
    ChangeOut,
    DraftDetail,
    DraftOut,
    EventOut,
    InstructionOut,
    MessageOut,
    ReadingOut,
)
from titlecrm.modules.orders import (
    OrderCreate,
    OrderFacts,
    OrderLikeness,
    OrderRef,
    open_order_like,
    order_facts,
    order_numbers,
)
from titlecrm.modules.permissions import covers
from titlecrm.modules.staff import names_of_accounts

OPEN = (DraftStatus.READY, DraftStatus.NEEDS_REVIEW)
AUTOMATIC = "intake.create_automatically"
READ = "intake.read_documents"
CLAUDE = "intake.read_with_claude"
CLOSED = "This draft is already decided; reopen it first if it was dismissed."
MESSAGE = (
    IntakeMessage.id,
    IntakeMessage.received_at,
    IntakeMessage.from_address,
    IntakeMessage.from_name,
    IntakeMessage.to_address,
    IntakeMessage.subject,
    IntakeMessage.attachments_dropped,
)


def facts(draft: IntakeDraft) -> dict[str, object]:
    return {name: getattr(draft, name) for name in rules.REQUIRED}


def likeness(client_id: UUID, found: IntakeDraft | OrderCreate) -> OrderLikeness:
    return OrderLikeness(
        client_id,
        found.client_file_number,
        found.property_street,
        found.property_city,
        found.property_state,
    )


async def lock_message(ctx: RequestContext, message_id: UUID) -> IntakeMessage:
    return await ctx.db.get_one(IntakeMessage, message_id, with_for_update=True)


async def alike(ctx: RequestContext, message_id: UUID, wanted: OrderLikeness) -> OrderRef | None:
    found = await open_order_like(ctx, wanted)
    if found is not None and await ctx.db.scalar(
        select(
            exists().where(
                IntakeDraft.message_id == message_id,
                IntakeDraft.order_id == found.id,
                IntakeDraft.applied.is_(False),
            )
        )
    ):
        return await open_order_like(ctx, replace(wanted, file_number=None))
    return found


def instructions_of(draft: IntakeDraft) -> str | None:
    return rules.numbered([str(item["text"]) for item in draft.instructions])


def revision(draft: IntakeDraft) -> dict[str, object]:
    return {
        **{
            name: getattr(draft, name)
            for name in rules.COMPARED
            if name != "instructions" and (name != "tier" or name in draft.readings)
        },
        "instructions": [str(item["text"]) for item in draft.instructions],
    }


def shadow_values(draft: IntakeDraft) -> dict[str, object]:
    return {
        **{
            name: rules.plain(getattr(draft, name))
            for name in ("client_id", *rules.COMPARED)
            if name != "instructions"
        },
        "instructions": [str(item["text"]) for item in draft.instructions],
    }


async def _orders_read(ctx: RequestContext, message_id: UUID) -> int:
    reads = [
        event
        for event in await history(ctx, message_id)
        if event.step is Step.READ_WITH_CLAUDE and event.result is Result.DONE
    ]
    if not reads:
        return 1
    detail = reads[-1].detail
    return max(1, int(detail.get("kept", detail.get("orders", 1))))


async def judge(ctx: RequestContext, draft: IntakeDraft, alike: bool) -> list[str]:
    message = await ctx.db.get_one(IntakeMessage, draft.message_id)
    mail = rules.Mail(message.from_address, message.from_name, message.subject, message.text_body)
    clients = [
        rules.ClientFact(c.id, c.code, c.name, c.billing_email) for c in await client_contacts(ctx)
    ]
    passed = message.dmarc == "pass"
    forwarded = draft.client_via == "forward" and not (
        draft.forwarded_by_client
        and rules.client_of(message.from_address.lower(), clients) == draft.client_id
    )
    addresses = {row.text for row in await known(ctx) if row.kind == "client_address"}
    unmatched = any(
        rules.client_of(link.address.lower(), clients) is None
        and rules.normal(link.address) not in addresses
        for link in mail.chain
    )
    alias = await ctx.db.get(IntakeAlias, draft.client_alias_id) if draft.client_alias_id else None
    vouched = (
        alias is not None
        and alias.target_id == draft.client_id
        and alias.learned_via == "sender"
        and alias.learned_dmarc == "pass"
        and passed
        and not unmatched
    )
    plain = rules.match_client(mail, clients)
    explained = draft.client_alias_id is None and plain is not None and plain.id == draft.client_id
    return rules.verdict(
        rules.Judged(
            kind=draft.kind.value,
            values={
                name: getattr(draft, name)
                for name in (
                    "client_id",
                    "product_id",
                    "county_id",
                    "property_street",
                    "property_city",
                    "property_state",
                )
            },
            readings=draft.readings,
            alike=alike,
            claude=draft.claude_check,
            trusted=message.provider == "resend" and passed,
            touched=bool(draft.corrected),
            forwarded=forwarded,
            alias_unverified=draft.client_id is not None and not vouched and not explained,
            not_in_latest_reading=draft.position >= await _orders_read(ctx, draft.message_id),
        )
    )


async def recheck(ctx: RequestContext, draft: IntakeDraft) -> list[str]:
    found = None
    if draft.client_id is not None:
        found = await alike(ctx, draft.message_id, likeness(draft.client_id, draft))
    draft.duplicate_of_order_id = found.id if found else None
    whole = (
        draft.kind is DraftKind.NEW_ORDER
        and not rules.missing(facts(draft))
        and rules.ready(draft.readings)
        and found is None
    )
    draft.status = DraftStatus.READY if whole else DraftStatus.NEEDS_REVIEW
    reasons = await judge(ctx, draft, found is not None)
    detail: dict[str, object] = {
        "status": draft.status.value,
        "missing": rules.missing(facts(draft)),
        "problems": sorted(
            name for name, held in draft.readings.items() if held["state"] in rules.PROBLEMS
        ),
        "duplicate_of": (await order_numbers(ctx, [found.id]))[found.id] if found else None,
        "kind": draft.kind.value,
        "would_create": not reasons,
        "reasons": reasons,
    }
    last = [
        event
        for event in await history(ctx, draft.message_id, draft.id)
        if event.step is Step.CHECKED and event.draft_id == draft.id
    ]
    if not last or last[-1].detail != detail:
        await note(ctx, draft.message_id, Step.CHECKED, Result.DONE, detail, draft.id)
    return reasons


def still_reading() -> ColumnElement[bool]:
    return and_(
        IntakeDraft.reading == "reading",
        or_(*(in_flight(name, "message", IntakeDraft.message_id) for name in (READ, CLAUDE))),
    )


def shown_status() -> ColumnElement[DraftStatus]:
    waiting = and_(IntakeDraft.status == DraftStatus.READY, still_reading())
    return type_coerce(
        case((waiting, DraftStatus.NEEDS_REVIEW.value), else_=IntakeDraft.status),
        IntakeDraft.status.type,
    )


async def find_draft(ctx: RequestContext, draft_id: UUID, *, lock: bool = False) -> IntakeDraft:
    query = select(IntakeDraft).where(IntakeDraft.id == draft_id)
    if lock:
        query = query.with_for_update().execution_options(populate_existing=True)
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("intake.draft_not_found", "There is no such draft.")
    return found


def require_open(draft: IntakeDraft) -> None:
    if draft.status not in OPEN:
        raise Conflict("intake.draft_closed", CLOSED)


async def present(ctx: RequestContext, drafts: Sequence[IntakeDraft]) -> list[DraftOut]:
    ids = [draft.message_id for draft in drafts]
    messages = {
        row.id: row
        for row in await ctx.db.execute(select(*MESSAGE).where(IntakeMessage.id.in_(ids)))
    }
    files: dict[UUID, list[AttachmentOut]] = defaultdict(list)
    for row in await ctx.db.scalars(
        select(IntakeAttachment)
        .where(IntakeAttachment.message_id.in_(ids))
        .order_by(IntakeAttachment.message_id, IntakeAttachment.position)
    ):
        files[row.message_id].append(
            AttachmentOut(
                id=row.id, filename=row.filename, content_type=row.content_type, size=row.size
            )
        )
    orders = {
        found
        for draft in drafts
        for found in (draft.duplicate_of_order_id, draft.order_id)
        if found is not None
    }
    numbers = await order_numbers(ctx, orders) if orders else {}
    duplicates = {draft.duplicate_of_order_id for draft in drafts if draft.duplicate_of_order_id}
    facts_of = await order_facts(ctx, duplicates) if duplicates else dict[UUID, OrderFacts]()
    statuses = {
        row.id: row
        for row in await ctx.db.execute(
            select(
                IntakeDraft.id,
                shown_status().label("status"),
                still_reading().label("reading"),
            ).where(IntakeDraft.id.in_([draft.id for draft in drafts]))
        )
    }
    counts = {
        row.message_id: row.total
        for row in await ctx.db.execute(
            select(IntakeDraft.message_id, func.count().label("total"))
            .where(IntakeDraft.message_id.in_(ids))
            .group_by(IntakeDraft.message_id)
        )
    }
    skipped = {
        row.draft_id: row.reason
        for row in await ctx.db.execute(
            select(IntakeEvent.draft_id, IntakeEvent.detail["reason"].as_string().label("reason"))
            .where(
                IntakeEvent.draft_id.in_([draft.id for draft in drafts if not draft.reasons]),
                IntakeEvent.step == Step.ORDER_CREATED,
                IntakeEvent.result == Result.SKIPPED,
            )
            .order_by(IntakeEvent.at, IntakeEvent.id)
        )
    }
    shown: list[DraftOut] = []
    for draft in drafts:
        message = messages[draft.message_id]
        live = statuses.get(draft.id)
        like = facts_of.get(draft.duplicate_of_order_id) if draft.duplicate_of_order_id else None
        shown.append(
            DraftOut(
                id=draft.id,
                status=live.status if live else draft.status,
                message=MessageOut(
                    id=message.id,
                    received_at=message.received_at,
                    from_address=message.from_address,
                    from_name=message.from_name,
                    to_address=message.to_address,
                    subject=message.subject,
                    attachments=files[message.id],
                    attachments_dropped=message.attachments_dropped,
                ),
                client_id=draft.client_id,
                client_file_number=draft.client_file_number,
                product_id=draft.product_id,
                tier=rules.Tier(draft.tier),
                property_street=draft.property_street,
                property_city=draft.property_city,
                property_state=draft.property_state,
                property_zip=draft.property_zip,
                county_id=draft.county_id,
                buyers=list(draft.buyers),
                sellers=list(draft.sellers),
                evidence={key: str(value) for key, value in draft.evidence.items()},
                missing=rules.missing(facts(draft)) if draft.status in OPEN else [],
                corrected=list(draft.corrected),
                duplicate_of_order_id=draft.duplicate_of_order_id,
                duplicate_of_order_number=numbers.get(draft.duplicate_of_order_id)
                if draft.duplicate_of_order_id
                else None,
                order_id=draft.order_id,
                order_number=numbers.get(draft.order_id) if draft.order_id else None,
                decided_by_id=draft.decided_by_id,
                decided_at=draft.decided_at,
                dismiss_reason=draft.dismiss_reason,
                created_at=draft.created_at,
                parcel_number=draft.parcel_number,
                legal_description=draft.legal_description,
                lender=draft.lender,
                former_names=list(draft.former_names),
                instructions=[InstructionOut.model_validate(i) for i in draft.instructions],
                readings={
                    name: ReadingOut.model_validate(found) for name, found in draft.readings.items()
                },
                reading="reading" if live and live.reading else "done",
                changes=[
                    ChangeOut(field=name, order=theirs, draft=mine)
                    for name, theirs, mine in rules.changes(revision(draft), asdict(like))
                ]
                if like
                else [],
                applied=draft.applied,
                duplicate_of_order_status=like.status_code if like else None,
                duplicate_of_order_version=like.lock_version if like else None,
                duplicate_of_order_created_at=like.created_at if like else None,
                problem=draft.problem,
                ordered_by_address=draft.ordered_by_address,
                ordered_by_name=draft.ordered_by_name,
                client_via=cast("Literal['sender', 'forward'] | None", draft.client_via),
                forwarded_by_client=draft.forwarded_by_client,
                kind=draft.kind,
                position=draft.position,
                orders_in_mail=counts.get(draft.message_id, 1),
                automatic=draft.status is DraftStatus.CREATED
                and draft.decided_by_id is None
                and not draft.applied,
                reasons=draft.reasons,
                skipped=skipped.get(draft.id),
            )
        )
    return shown


async def present_one(ctx: RequestContext, draft: IntakeDraft) -> DraftDetail:
    await ctx.db.flush()
    (shown,) = await present(ctx, [draft])
    body = select(IntakeMessage.text_body).where(IntakeMessage.id == draft.message_id)
    return DraftDetail(
        **dict(shown),
        text_body=(await ctx.db.execute(body)).scalar_one(),
        history=await events_of(ctx, draft.message_id, draft.id),
    )


async def events_of(
    ctx: RequestContext, message_id: UUID, draft_id: UUID | None = None
) -> list[EventOut]:
    events = await history(ctx, message_id, draft_id)
    actors = {event.actor_id for event in events if event.actor_id is not None}
    names = await names_of_accounts(ctx, actors) if actors else {}
    return [
        EventOut(
            at=event.at,
            step=event.step,
            result=event.result,
            detail=event.detail,
            by=names.get(event.actor_id) if event.actor_id else None,
        )
        for event in events
    ]


def address_out(ctx: RequestContext, found: IntakeAddress | None, paused: bool) -> AddressOut:
    return AddressOut(
        address=f"{found.local_part}@{settings().intake_domain}" if found else None,
        created_at=found.created_at if found else None,
        can_rotate=covers(ctx, "intake.manage", own=False),
        automatic_paused=paused,
    )
