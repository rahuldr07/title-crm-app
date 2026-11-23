from uuid import UUID, uuid7

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.infrastructure.pdf_reading import FileReading
from titlecrm.modules.clients import active_products, client_contacts
from titlecrm.modules.counties import county_names
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.loading import OPEN, READ, recheck
from titlecrm.modules.intake.models import (
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    IntakePage,
)

SCANNED = ("scanned", "partly_scanned")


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
    await ctx.db.execute(
        update(IntakeDraft).where(IntakeDraft.message_id == message_id).values(reading="done")
    )
    await reread(ctx, message_id)


async def _sources(ctx: RequestContext, files: list[IntakeAttachment]) -> list[rules.Source]:
    lines: dict[UUID, list[tuple[str, rules.Where]]] = {file.id: [] for file in files}
    for page in await ctx.db.execute(
        select(IntakePage.attachment_id, IntakePage.number, IntakePage.lines)
        .where(IntakePage.attachment_id.in_(list(lines)))
        .order_by(IntakePage.attachment_id, IntakePage.number)
    ):
        for line in page.lines:
            x0, y0, x1, y1 = (float(edge) for edge in line["b"])
            where = rules.Where(str(page.attachment_id), page.number, (x0, y0, x1, y1), None)
            lines[page.attachment_id].append((str(line["t"]), where))
    return [
        rules.Source(
            str(file.id),
            "file",
            tuple(text for text, _ in lines[file.id]),
            tuple(where for _, where in lines[file.id]),
            file.read_state in SCANNED,
        )
        for file in files
        if lines[file.id] or file.read_state in SCANNED
    ]


async def reread(ctx: RequestContext, message_id: UUID, claude: rules.Read | None = None) -> None:
    draft = await ctx.db.scalar(
        select(IntakeDraft)
        .where(IntakeDraft.message_id == message_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if draft is None or draft.status not in OPEN:
        return
    message = await ctx.db.get_one(IntakeMessage, message_id)
    mail = rules.Mail(message.from_address, message.from_name, message.subject, message.text_body)
    clients = [
        rules.ClientFact(c.id, c.code, c.name, c.billing_email) for c in await client_contacts(ctx)
    ]
    products = [rules.ProductFact(p.id, p.code, p.name) for p in await active_products(ctx)]
    counties = [rules.CountyFact(c.id, c.state, c.name) for c in await county_names(ctx)]
    files = list(
        await ctx.db.scalars(
            select(IntakeAttachment)
            .where(IntakeAttachment.message_id == message_id)
            .order_by(IntakeAttachment.position)
        )
    )
    email = rules.read_source(rules.email_source(mail), mail, clients, products, counties)
    found = {
        source.document: rules.read_source(source, mail, clients, products, counties)
        for source in await _sources(ctx, files)
    }
    corrected = frozenset(draft.corrected)
    merged = rules.merge(email, found, corrected, draft.readings, claude)
    for name, value in merged.values.items():
        setattr(draft, name, list(value) if isinstance(value, tuple) else value)
    draft.readings = merged.readings
    draft.instructions = merged.instructions
    draft.former_names = merged.former_names
    draft.evidence = {
        **{name: quote for name, quote in draft.evidence.items() if name in corrected},
        **{
            name: source["quote"]
            for name, reading in merged.readings.items()
            if name not in corrected
            and reading["state"] in {"read", "unsure"}
            and isinstance(source := reading["source"], dict)
        },
    }
    for file in files:
        if file.read_state is not None:
            role = "file" if file.read_state == "not_a_document" else "other"
            file.role = "form" if str(file.id) == merged.form else role
    await recheck(ctx, draft)
