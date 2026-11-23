from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.database import get_or_404
from titlecrm.core.errors import NotFound
from titlecrm.core.orm import paged
from titlecrm.modules.intake.loading import OPEN, find_draft, present, present_one, shown_status
from titlecrm.modules.intake.models import IntakeAttachment, IntakeDraft
from titlecrm.modules.intake.schemas import (
    DraftCount,
    DraftDetail,
    DraftFilter,
    DraftOut,
)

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


async def attachment(ctx: RequestContext, attachment_id: UUID) -> StoredFile:
    ctx.require("intake.view")
    found = await get_or_404(
        ctx,
        IntakeAttachment,
        attachment_id,
        NotFound("intake.attachment_not_found", "There is no such attachment."),
    )
    kind = found.content_type if found.content_type in INLINE_SAFE else "application/octet-stream"
    return StoredFile(found.storage_key, found.filename, kind, found.size)
