from collections import defaultdict
from dataclasses import dataclass
from typing import Literal, cast
from uuid import UUID

from sqlalchemy import Uuid, func, literal, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.core.orm import close_to, paged, word_start
from titlecrm.core.words import MOST_FOUND
from titlecrm.modules.clients import active_products, automatic_clients, product_labels
from titlecrm.modules.company import intake_paused
from titlecrm.modules.counties import county_names
from titlecrm.modules.intake.loading import (
    OPEN,
    events_of,
    find_draft,
    present,
    present_one,
    shown_status,
)
from titlecrm.modules.intake.models import (
    AliasKind,
    IntakeAlias,
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    IntakePage,
)
from titlecrm.modules.intake.schemas import (
    AliasFilter,
    AliasOut,
    DocumentsOut,
    DraftCount,
    DraftDetail,
    DraftFilter,
    DraftOut,
    EmailOut,
    FileOut,
    InstructionOut,
    OrderDocumentsOut,
    PageOut,
    ReadingOut,
    Role,
    ShadowOut,
)
from titlecrm.modules.orders import visible_order_ids
from titlecrm.modules.permissions import covers
from titlecrm.modules.staff import names_of_accounts

SHADOW_WINDOW = 50
INLINE_SAFE = frozenset(
    {
        "application/pdf",
        "image/png",
        "image/jpeg",
        "image/gif",
        "image/tiff",
        "text/plain",
        "text/csv",
        "application/zip",
        "application/msword",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }
)


@dataclass(frozen=True, slots=True)
class StoredFile:
    key: str
    filename: str
    content_type: str
    size: int


async def drafts(ctx: RequestContext, wanted: DraftFilter) -> list[DraftOut]:
    ctx.require("intake.view")
    query = select(IntakeDraft)
    if wanted.status is not None:
        query = query.where(shown_status() == wanted.status)
    rows = await ctx.db.scalars(
        paged(query, IntakeDraft.created_at, IntakeDraft.id, wanted.cursor, wanted.limit)
    )
    return await present(ctx, list(rows))


async def draft(ctx: RequestContext, draft_id: UUID) -> DraftDetail:
    ctx.require("intake.view")
    return await present_one(ctx, await find_draft(ctx, draft_id))


async def draft_count(ctx: RequestContext) -> DraftCount:
    ctx.require("intake.view")
    return DraftCount(count=await open_draft_count(ctx))


async def open_draft_count(ctx: RequestContext) -> int:
    counted = select(func.count()).select_from(IntakeDraft).where(IntakeDraft.status.in_(OPEN))
    return await ctx.db.scalar(counted) or 0


async def lenders_starting(ctx: RequestContext, word: str, fuzzy: bool = False) -> dict[UUID, str]:
    if not word.strip():
        return {}
    match = close_to if fuzzy else word_start
    rows = await ctx.db.execute(
        select(IntakeDraft.order_id, IntakeDraft.lender)
        .where(
            IntakeDraft.order_id.in_(select(func.search_draft_lender_ids(word, fuzzy, type_=Uuid))),
            match(IntakeDraft.lender, word),
        )
        .order_by(IntakeDraft.order_id)
        .limit(MOST_FOUND)
    )
    return {order: lender for order, lender in rows if order is not None and lender is not None}


async def _may_open(ctx: RequestContext, message_id: UUID) -> bool:
    if covers(ctx, "intake.view", own=False):
        return True
    seen = select(IntakeDraft.id).where(
        IntakeDraft.message_id == message_id,
        IntakeDraft.order_id.in_(await visible_order_ids(ctx)),
    )
    return bool(await ctx.db.scalar(select(seen.exists())))


async def attachment(ctx: RequestContext, attachment_id: UUID) -> StoredFile:
    ctx.require_member()
    if not covers(ctx, "intake.view", own=False):
        ctx.require("orders.view")
    found = await ctx.db.get(IntakeAttachment, attachment_id)
    if found is None or not await _may_open(ctx, found.message_id):
        raise NotFound("intake.attachment_not_found", "There is no such attachment.")
    kind = found.content_type if found.content_type in INLINE_SAFE else "application/octet-stream"
    return StoredFile(found.storage_key, found.filename, kind, found.size)


async def page_image(ctx: RequestContext, page_id: UUID, size: Literal["full", "thumb"]) -> str:
    ctx.require_member()
    if not covers(ctx, "intake.view", own=False):
        ctx.require("orders.view")
    found = (
        await ctx.db.execute(
            select(IntakePage.image_key, IntakePage.thumb_key, IntakeAttachment.message_id)
            .join(IntakeAttachment, IntakeAttachment.id == IntakePage.attachment_id)
            .where(IntakePage.id == page_id)
        )
    ).one_or_none()
    if found is None or not await _may_open(ctx, found.message_id):
        raise NotFound("intake.page_not_found", "There is no such page.")
    return found.image_key if size == "full" else found.thumb_key


async def _documents(ctx: RequestContext, ids: list[UUID]) -> list[DocumentsOut]:
    messages = {
        found.id: found
        for found in await ctx.db.scalars(select(IntakeMessage).where(IntakeMessage.id.in_(ids)))
    }
    files = list(
        await ctx.db.scalars(
            select(IntakeAttachment)
            .where(IntakeAttachment.message_id.in_(ids))
            .order_by(IntakeAttachment.position)
        )
    )
    pages: dict[UUID, list[PageOut]] = defaultdict(list)
    for row in await ctx.db.execute(
        select(
            IntakePage.id,
            IntakePage.attachment_id,
            IntakePage.number,
            IntakePage.width,
            IntakePage.height,
            IntakePage.scanned,
        )
        .where(IntakePage.attachment_id.in_([found.id for found in files]))
        .order_by(IntakePage.number)
    ):
        pages[row.attachment_id].append(
            PageOut(
                id=row.id,
                number=row.number,
                ratio=row.width / row.height if row.height > 0 else 1.0,
                scanned=row.scanned,
            )
        )
    held: dict[UUID, list[FileOut]] = defaultdict(list)
    for found in files:
        held[found.message_id].append(
            FileOut(
                id=found.id,
                filename=found.filename,
                content_type=found.content_type,
                size=found.size,
                role=cast(Role | None, found.role),
                read_state=found.read_state,
                page_count=found.page_count,
                pages_kept=found.pages_kept,
                pages=pages[found.id],
            )
        )
    return [
        DocumentsOut(
            message_id=id,
            email=EmailOut(
                from_address=messages[id].from_address,
                from_name=messages[id].from_name,
                subject=messages[id].subject,
                received_at=messages[id].received_at,
                lines=messages[id].text_body.split("\n"),
            ),
            files=held[id],
        )
        for id in ids
    ]


async def draft_documents(ctx: RequestContext, draft_id: UUID) -> DocumentsOut:
    ctx.require("intake.view")
    (shown,) = await _documents(ctx, [(await find_draft(ctx, draft_id)).message_id])
    return shown


async def order_documents(ctx: RequestContext, order_id: UUID) -> OrderDocumentsOut:
    ctx.require("orders.view")
    if not await ctx.db.scalar(select(literal(order_id).in_(await visible_order_ids(ctx)))):
        raise NotFound("orders.not_found", "There is no such order.")
    drafts = list(
        await ctx.db.scalars(
            select(IntakeDraft)
            .join(IntakeMessage, IntakeMessage.id == IntakeDraft.message_id)
            .where(IntakeDraft.order_id == order_id)
            .order_by(IntakeMessage.received_at.desc(), IntakeMessage.id.desc())
        )
    )
    if not drafts:
        return OrderDocumentsOut(
            messages=[],
            readings={},
            instructions=[],
            legal_description=None,
            lender=None,
            former_names=[],
            applied_at=None,
            history=[],
        )
    newest = drafts[0]
    return OrderDocumentsOut(
        messages=await _documents(ctx, [found.message_id for found in drafts]),
        readings={
            name: ReadingOut.model_validate(found) for name, found in newest.readings.items()
        },
        instructions=[InstructionOut.model_validate(found) for found in newest.instructions],
        legal_description=newest.legal_description,
        lender=newest.lender,
        former_names=list(newest.former_names),
        applied_at=newest.decided_at if newest.applied else None,
        history=await events_of(ctx, newest.message_id, newest.id),
    )


async def aliases(ctx: RequestContext, wanted: AliasFilter) -> list[AliasOut]:
    ctx.require("clients.view")
    rows = list(
        await ctx.db.scalars(
            select(IntakeAlias)
            .where(
                (IntakeAlias.client_id == wanted.client_id)
                | (
                    (IntakeAlias.kind == AliasKind.CLIENT_ADDRESS)
                    & (IntakeAlias.target_id == wanted.client_id)
                )
            )
            .order_by(IntakeAlias.kind, IntakeAlias.text, IntakeAlias.id)
        )
    )
    active = {p.id for p in await active_products(ctx)}
    products = {
        i: label.name if i in active else f"{label.name} (inactive)"
        for i, label in (
            await product_labels(
                ctx, {row.target_id for row in rows if row.kind is AliasKind.PRODUCT}
            )
        ).items()
    }
    counties = {c.id: f"{c.name}, {c.state}" for c in await county_names(ctx)}
    by = {row.by_id for row in rows if row.by_id is not None}
    people = await names_of_accounts(ctx, by) if by else {}
    names = {AliasKind.PRODUCT: products, AliasKind.COUNTY: counties}
    return [
        AliasOut(
            id=row.id,
            kind=row.kind,
            text=row.text,
            target_id=row.target_id,
            target_name=names.get(row.kind, {}).get(row.target_id),
            learned_at=row.updated_at,
            by=people.get(row.by_id) if row.by_id else None,
        )
        for row in rows
    ]


async def shadow(ctx: RequestContext, client_id: UUID) -> ShadowOut:
    ctx.require("clients.view")
    rows = (
        await ctx.db.execute(
            select(IntakeDraft.reasons, IntakeDraft.agreed)
            .where(
                IntakeDraft.read_values["client_id"].astext == str(client_id),
                IntakeDraft.decided_by_id.is_not(None),
                IntakeDraft.reasons.is_not(None),
            )
            .order_by(IntakeDraft.created_at.desc(), IntakeDraft.id.desc())
            .limit(SHADOW_WINDOW)
        )
    ).all()
    would = [row for row in rows if not row.reasons]
    return ShadowOut(
        decided=len(rows),
        would_create=len(would),
        right=sum(1 for row in would if row.agreed),
        automatic=client_id in await automatic_clients(ctx),
        paused=await intake_paused(ctx),
    )
