from uuid import UUID, uuid7

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.infrastructure.pdf_reading import FileReading
from titlecrm.modules.intake.loading import OPEN, recheck
from titlecrm.modules.intake.models import IntakeAttachment, IntakeDraft, IntakePage

READ = "intake.read_documents"


async def record_pages(
    ctx: RequestContext,
    message_id: UUID,
    found: dict[UUID, tuple[FileReading, tuple[tuple[str, str], ...]]],
) -> None:
    await ctx.set_command(READ)
    pages = [
        {
            "id": uuid7(),
            "tenant_id": ctx.tenant_id,
            "attachment_id": attachment_id,
            "number": page.number,
            "width": page.width,
            "height": page.height,
            "image_key": image_key,
            "thumb_key": thumb_key,
            "scanned": page.scanned,
            "lines": [{"t": line.text, "b": list(line.box)} for line in page.lines],
        }
        for attachment_id, (reading, keys) in found.items()
        for page, (image_key, thumb_key) in zip(reading.pages, keys, strict=True)
    ]
    if pages:
        await ctx.db.execute(
            insert(IntakePage)
            .values(pages)
            .on_conflict_do_nothing(index_elements=["tenant_id", "attachment_id", "number"])
        )
    for attachment_id, (reading, _) in found.items():
        await ctx.db.execute(
            update(IntakeAttachment)
            .where(IntakeAttachment.id == attachment_id)
            .values(
                read_state=reading.state.value,
                page_count=reading.page_count,
                pages_kept=len(reading.pages),
            )
        )
    draft = await ctx.db.scalar(
        select(IntakeDraft).where(IntakeDraft.message_id == message_id).with_for_update()
    )
    if draft is not None:
        draft.reading = "done"
        if draft.status in OPEN:
            await recheck(ctx, draft)
