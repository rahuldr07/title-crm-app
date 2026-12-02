import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import exists, literal, or_, select, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import defer
from titlecrm.modules.clients import active_products, client_contacts
from titlecrm.modules.counties import county_names
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.history import Result, Step, note
from titlecrm.modules.intake.loading import CLAUDE, OPEN, READ, facts, recheck
from titlecrm.modules.intake.models import (
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    IntakePage,
)
from titlecrm.modules.intake.schemas import (
    ClaudeField,
    ClaudeInstruction,
    ClaudeNames,
    ClaudeReading,
)

SCANNED = ("scanned", "partly_scanned")
FIELDS = {
    "client_file_number": "client_file_number",
    "product": "product_id",
    "tier": "tier",
    "property_street": "property_street",
    "property_city": "property_city",
    "property_state": "property_state",
    "property_zip": "property_zip",
    "county": "county_id",
    "parcel_number": "parcel_number",
    "legal_description": "legal_description",
    "lender": "lender",
}
LIMITS = {
    "client_file_number": 60,
    "property_street": 200,
    "property_city": 60,
    "parcel_number": 100,
    "legal_description": 2000,
    "lender": 200,
}


@dataclass(frozen=True, slots=True)
class StoredPage:
    number: int
    width: float
    height: float
    scanned: bool
    lines: list[dict[str, object]]
    image_key: str
    thumb_key: str


@dataclass(frozen=True, slots=True)
class StoredFile:
    state: str
    page_count: int
    pages: tuple[StoredPage, ...]


async def record_pages(
    ctx: RequestContext, message_id: UUID, found: dict[UUID, StoredFile]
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
            "image_key": page.image_key,
            "thumb_key": page.thumb_key,
            "scanned": page.scanned,
            "lines": page.lines,
        }
        for attachment_id, stored in found.items()
        for page in stored.pages
    ]
    if pages:
        await ctx.db.execute(
            insert(IntakePage)
            .values(pages)
            .on_conflict_do_nothing(index_elements=["tenant_id", "attachment_id", "number"])
        )
    for attachment_id, stored in found.items():
        await ctx.db.execute(
            update(IntakeAttachment)
            .where(IntakeAttachment.id == attachment_id)
            .values(
                read_state=stored.state,
                page_count=stored.page_count,
                pages_kept=len(stored.pages),
            )
        )
    states: dict[str, int] = {}
    for stored in found.values():
        states[stored.state] = states.get(stored.state, 0) + 1
    detail: dict[str, object] = {
        "files": len(found),
        "pages": sum(len(stored.pages) for stored in found.values()),
        "states": states,
    }
    await note(ctx, message_id, Step.READ_FILES, Result.DONE, detail)
    await reread(ctx, message_id)
    await conclude(ctx, message_id)


async def conclude(ctx: RequestContext, message_id: UUID) -> None:
    wanted = await ctx.db.scalar(
        select(
            exists().where(IntakeDraft.message_id == message_id, IntakeDraft.status.in_(OPEN))
            & (
                literal(settings().anthropic_api_key is not None)
                | exists().where(
                    IntakeAttachment.message_id == message_id,
                    or_(IntakeAttachment.role == "form", IntakeAttachment.read_state.in_(SCANNED)),
                )
            )
        )
    )
    if wanted:
        await defer(ctx, CLAUDE, queueing_lock=f"intake.claude:{message_id}", message=message_id)
        return
    await ctx.db.execute(
        update(IntakeDraft).where(IntakeDraft.message_id == message_id).values(reading="done")
    )


def _lines(
    attachment_id: UUID, number: int, lines: list[dict[str, Any]]
) -> list[tuple[str, rules.Where]]:
    found: list[tuple[str, rules.Where]] = []
    for line in lines:
        x0, y0, x1, y1 = (float(edge) for edge in line["b"])
        found.append(
            (str(line["t"]), rules.Where(str(attachment_id), number, (x0, y0, x1, y1), None))
        )
    return found


async def _sources(ctx: RequestContext, files: list[IntakeAttachment]) -> list[rules.Source]:
    lines: dict[UUID, list[tuple[str, rules.Where]]] = {file.id: [] for file in files}
    for page in await ctx.db.execute(
        select(IntakePage.attachment_id, IntakePage.number, IntakePage.lines)
        .where(IntakePage.attachment_id.in_(list(lines)))
        .order_by(IntakePage.attachment_id, IntakePage.number)
    ):
        lines[page.attachment_id] += _lines(page.attachment_id, page.number, page.lines)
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


def read_email_note(
    ctx: RequestContext, message_id: UUID
) -> Callable[[IntakeDraft], Awaitable[None]]:
    async def record(read: IntakeDraft) -> None:
        filled = len(rules.REQUIRED) - len(rules.missing(facts(read)))
        await note(ctx, message_id, Step.READ_EMAIL, Result.DONE, {"fields": filled})

    return record


async def reread(
    ctx: RequestContext,
    message_id: UUID,
    claude: rules.Read | None = None,
    after: Callable[[IntakeDraft], Awaitable[None]] | None = None,
) -> None:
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
    draft.ordered_by_address, draft.ordered_by_name = (*rules.senders(mail), (None, None))[0]
    corrected = frozenset(draft.corrected)
    merged = rules.merge(email, found, corrected, draft.readings, claude)
    for name, value in merged.values.items():
        setattr(draft, name, list(value) if isinstance(value, tuple) else value)
    matched = rules.match_client(mail, clients)
    draft.client_via = (
        matched.via
        if matched and draft.client_id == matched.id and "client_id" not in corrected
        else None
    )
    draft.forwarded_by_client = rules.sender_is_client(mail, clients)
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
    if after is not None:
        await after(draft)
    await recheck(ctx, draft)


type Text = tuple[tuple[str, ...] | None, tuple[rules.Where, ...] | None]


def _spaced(text: str) -> str:
    return " ".join(text.split()).casefold()


def _value(
    name: str,
    text: str,
    state: str | None,
    products: list[rules.ProductFact],
    counties: list[rules.CountyFact],
) -> object:
    if name == "product":
        return (rules.find_product([text], products) or (None,))[0]
    if name == "county":
        return (rules.find_county([f"County: {text}"], counties, state, []) or (None,))[0]
    if name == "tier":
        return (rules.find_tier([text]) or ("standard",))[0]
    if name == "property_state":
        return text.upper() if text.upper() in rules.STATES else None
    if name == "property_zip":
        return text if re.fullmatch(r"\d{5}(-\d{4})?", text) else None
    return text[: LIMITS[name]]


async def _claude(
    ctx: RequestContext, message_id: UUID, reading: ClaudeReading, documents: list[UUID]
) -> rules.Read:
    message = await ctx.db.get_one(IntakeMessage, message_id)
    mail = rules.Mail(message.from_address, message.from_name, message.subject, message.text_body)
    email = rules.email_source(mail)
    pages: dict[tuple[str, int | None], Text] = {}
    for page in await ctx.db.execute(
        select(
            IntakePage.attachment_id, IntakePage.number, IntakePage.scanned, IntakePage.lines
        ).where(IntakePage.attachment_id.in_(documents))
    ):
        held = _lines(page.attachment_id, page.number, page.lines)
        pages[(str(page.attachment_id), page.number)] = (
            (None, None)
            if page.scanned
            else (tuple(text for text, _ in held), tuple(where for _, where in held))
        )
    products = [rules.ProductFact(p.id, p.code, p.name) for p in await active_products(ctx)]
    counties = [rules.CountyFact(c.id, c.state, c.name) for c in await county_names(ctx)]

    def locate(
        item: ClaudeField | ClaudeNames | ClaudeInstruction, value: object, texts: tuple[str, ...]
    ) -> rules.Found | None:
        quote = (item.quote or "")[:2500]
        held = all(
            re.search(rf"(?<![0-9a-z]){re.escape(_spaced(text))}(?![0-9a-z])", _spaced(quote))
            for text in texts
        )
        quote = quote if held else ""
        sure = held and (isinstance(item, ClaudeInstruction) or item.sure)
        if item.document == len(documents) + 1:
            where = rules.Where("email", None, None, None)
            return rules.check(rules.Found(value, where, quote, sure), email.lines, email.wheres)
        if not 1 <= item.document <= len(documents):
            return None
        document = str(documents[item.document - 1])
        if (document, item.page) not in pages:
            return rules.Found(value, rules.Where(document, None, None, None), quote, sure=False)
        where = rules.Where(document, item.page, None, None)
        return rules.check(rules.Found(value, where, quote, sure), *pages[(document, item.page)])

    state = (reading.property_state.value or "").strip().upper()
    state = state if state in rules.STATES else None
    fields: dict[str, rules.Found] = {}
    for name, target in FIELDS.items():
        item: ClaudeField = getattr(reading, name)
        text = (item.value or "").strip()
        value = _value(name, text, state, products, counties) if text else None
        if value is not None and (found := locate(item, value, (text,))):
            fields[target] = found
    for name in ("buyers", "sellers"):
        group: ClaudeNames = getattr(reading, name)
        names = tuple(n.strip()[:200] for n in group.names if n.strip())[:6]
        if names and (found := locate(group, names, names)):
            fields[name] = found
    instructions = tuple(
        rules.Instruction(item.text.strip()[:500], found.where, tuple(item.stages), found.quote)
        for item in reading.instructions[:20]
        if item.text.strip() and (found := locate(item, item.text, (item.text,))) and found.sure
    )
    former = tuple(n.strip()[:200] for n in reading.former_names if n.strip())[:6]
    return rules.Read(fields, instructions, former)


async def record_claude(
    ctx: RequestContext,
    message_id: UUID,
    reading: ClaudeReading | None,
    documents: list[UUID],
    unread: tuple[Result, dict[str, object]] | None = None,
) -> None:
    await ctx.set_command(CLAUDE)
    await ctx.db.execute(
        update(IntakeDraft).where(IntakeDraft.message_id == message_id).values(reading="done")
    )
    if reading is None:
        result, detail = unread or (Result.FAILED, {"error": "no answer"})
        await note(ctx, message_id, Step.READ_WITH_CLAUDE, result, detail)
    else:
        read = await _claude(ctx, message_id, reading, documents)
        await note(
            ctx, message_id, Step.READ_WITH_CLAUDE, Result.DONE, {"fields": len(read.fields)}
        )
        await reread(ctx, message_id, read)
