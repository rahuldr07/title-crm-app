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
from titlecrm.modules.clients import active_products, automatic_clients, client_contacts
from titlecrm.modules.company import intake_paused
from titlecrm.modules.counties import county_names
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.history import Result, Step, note
from titlecrm.modules.intake.learning import known
from titlecrm.modules.intake.loading import (
    AUTOMATIC,
    CLAUDE,
    OPEN,
    READ,
    facts,
    lock_message,
    recheck,
    shadow_values,
)
from titlecrm.modules.intake.models import (
    DraftKind,
    DraftStatus,
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    IntakePage,
    MessageStatus,
)
from titlecrm.modules.intake.schemas import (
    ClaudeField,
    ClaudeInstruction,
    ClaudeMail,
    ClaudeNames,
    ClaudeReading,
)

MAX_ORDERS = 20
FEWER = "A new reading of this mail found fewer orders."
FOUND_AGAIN = "Found again on a new reading of this mail."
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
MAX_SAID = 3
CROSSCHECKED = ("product_id", "county_id", "property_street")
SAID = 200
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
    await lock_message(ctx, message_id)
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
    await lock_message(ctx, message_id)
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
    *,
    position: int = 0,
    kind: DraftKind | None = None,
    several: bool = False,
) -> None:
    draft = await ctx.db.scalar(
        select(IntakeDraft)
        .where(IntakeDraft.message_id == message_id, IntakeDraft.position == position)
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
    aliases = rules.aliases(
        await known(ctx),
        mail,
        clients,
        products,
        counties,
        draft.client_id if "client_id" in draft.corrected else None,
    )
    email = rules.read_source(rules.email_source(mail), mail, clients, products, counties, aliases)
    found = {
        source.document: rules.read_source(source, mail, clients, products, counties, aliases)
        for source in await _sources(ctx, files)
    }
    if several:
        email = rules.Read({k: v for k, v in email.fields.items() if k == "client_id"}, (), ())
        found.clear()
    draft.ordered_by_address, draft.ordered_by_name = (*rules.senders(mail), (None, None))[0]
    corrected = frozenset(draft.corrected)
    merged = rules.merge(email, found, corrected, draft.readings, claude)
    said = _said(claude, found.get(merged.form or ""), email)
    draft.said = said
    await _matched(ctx, draft, merged, mail, aliases)
    for name, value in merged.values.items():
        setattr(draft, name, list(value) if isinstance(value, tuple) else value)
    draft.kind = (
        kind
        if kind is not None
        else DraftKind.NEW_ORDER
        if merged.form is not None or draft.property_street
        else DraftKind.QUESTION
    )
    matched = rules.match_client(mail, clients, aliases)
    found = (
        matched
        if matched and draft.client_id == matched.id and "client_id" not in corrected
        else None
    )
    draft.client_via = found.via if found else None
    draft.client_alias_id = found.alias if found else None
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
        if file.read_state is None:
            continue
        if str(file.id) == merged.form:
            file.role = "form"
        elif not several:
            file.role = "file" if file.read_state == "not_a_document" else "other"
    if after is not None:
        await after(draft)
    draft.claude_check = (
        None
        if claude is None
        else "several"
        if several
        else "disagreed"
        if merged.disagreed
        or _differs(claude, merged)
        or _contradicted(claude, merged, said, aliases)
        else "agreed"
        if any(name in claude.fields for name in CROSSCHECKED)
        else None
    )
    reasons = await recheck(ctx, draft)
    if not draft.corrected:
        draft.reasons = reasons
        draft.read_values = shadow_values(draft)
    if (
        not reasons
        and draft.client_id in await automatic_clients(ctx)
        and not await intake_paused(ctx)
    ):
        await defer(ctx, AUTOMATIC, queueing_lock=f"intake.auto:{draft.id}", draft=draft.id)


def _differs(claude: rules.Read, merged: rules.Merged) -> bool:
    for name in CROSSCHECKED:
        found, mine = claude.fields.get(name), merged.values.get(name)
        if found is None or name not in merged.values:
            continue
        if isinstance(found.value, str) and isinstance(mine, str):
            if not rules.same_text(found.value, mine):
                return True
        elif found.value != mine:
            return True
    return False


def _contradicted(
    claude: rules.Read,
    merged: rules.Merged,
    said: dict[str, list[str]],
    aliases: rules.Aliases,
) -> bool:
    return any(
        any(found == kind for found, _ in claude.said)
        and name not in claude.fields
        and merged.values.get(name) is not None
        and any(
            (alias := table.get(rules.normal(text))) and alias.target == merged.values.get(name)
            for text in said[kind]
        )
        for name, kind, table in (
            ("product_id", "product", aliases.products),
            ("county_id", "county", aliases.counties),
        )
    )


def _said(*reads: rules.Read | None) -> dict[str, list[str]]:
    said: dict[str, list[str]] = {}
    for kind in ("product", "county"):
        texts: dict[str, str] = {}
        for read in reads:
            for said_kind, text in read.said if read else ():
                if said_kind == kind and rules.normal(text):
                    texts.setdefault(rules.normal(text), text)
        said[kind] = list(texts.values())[:MAX_SAID]
    return said


async def _matched(
    ctx: RequestContext,
    draft: IntakeDraft,
    merged: rules.Merged,
    mail: rules.Mail,
    aliases: rules.Aliases,
) -> None:
    for name, texts, table in (
        ("client_id", [address for address, _ in rules.senders(mail)], aliases.addresses),
        ("product_id", draft.said["product"], aliases.products),
        ("county_id", draft.said["county"], aliases.counties),
    ):
        value = merged.values.get(name)
        if name in draft.corrected or value is None or value == getattr(draft, name):
            continue
        for text in texts:
            alias = table.get(rules.normal(text))
            if alias and alias.target == value:
                detail: dict[str, object] = {
                    "field": name,
                    "text": text,
                    "learned_from": str(alias.learned_from) if alias.learned_from else None,
                }
                await note(ctx, draft.message_id, Step.MATCHED, Result.DONE, detail, draft.id)
                break


type Text = tuple[tuple[str, ...] | None, tuple[rules.Where, ...] | None]


def _spaced(text: str) -> str:
    return " ".join(text.split()).casefold()


def _value(
    name: str,
    text: str,
    state: str | None,
    products: list[rules.ProductFact],
    counties: list[rules.CountyFact],
    aliases: rules.Aliases,
) -> object:
    if name == "product":
        alias = aliases.products.get(rules.normal(text))
        return alias.target if alias else (rules.find_product([text], products) or (None,))[0]
    if name == "county":
        alias = aliases.counties.get(rules.normal(text))
        if alias and any(
            c.id == alias.target and (state is None or c.state == state) for c in counties
        ):
            return alias.target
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
    clients = [
        rules.ClientFact(c.id, c.code, c.name, c.billing_email) for c in await client_contacts(ctx)
    ]
    aliases = rules.aliases(await known(ctx), mail, clients, products, counties)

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
        value = _value(name, text, state, products, counties, aliases) if text else None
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
    said = tuple(
        (kind, text[:SAID])
        for kind, item in (("product", reading.product), ("county", reading.county))
        if (text := (item.value or "").strip())
    )
    return rules.Read(fields, instructions, former, said=said)


async def _add_drafts(ctx: RequestContext, message_id: UUID, count: int) -> None:
    if count <= 1:
        return
    await ctx.db.execute(
        insert(IntakeDraft)
        .values(
            [
                {
                    "tenant_id": ctx.tenant_id,
                    "message_id": message_id,
                    "position": position,
                    "status": DraftStatus.NEEDS_REVIEW,
                    "evidence": {},
                    "corrected": [],
                    "readings": {},
                    "reading": "done",
                }
                for position in range(1, count)
            ]
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "message_id", "position"])
    )


async def _drop_extra(ctx: RequestContext, message_id: UUID, kept: int) -> None:
    if await ctx.db.scalar(
        select(
            exists().where(
                IntakeDraft.message_id == message_id,
                IntakeDraft.position < kept,
                IntakeDraft.status.not_in(OPEN),
            )
        )
    ):
        return
    extra = await ctx.db.scalars(
        select(IntakeDraft)
        .where(
            IntakeDraft.message_id == message_id,
            IntakeDraft.position >= kept,
            IntakeDraft.status.in_(OPEN),
        )
        .with_for_update()
    )
    for draft in extra:
        draft.status = DraftStatus.DISMISSED
        draft.dismiss_reason = FEWER
        draft.decided_at = ctx.now
        draft.decided_by_id = None
        await note(ctx, message_id, Step.DISMISSED, Result.DONE, {"reason": FEWER}, draft.id)


async def _bring_back(ctx: RequestContext, message_id: UUID, kept: int) -> None:
    back = list(
        await ctx.db.scalars(
            select(IntakeDraft)
            .where(
                IntakeDraft.message_id == message_id,
                IntakeDraft.position < kept,
                IntakeDraft.status == DraftStatus.DISMISSED,
                IntakeDraft.dismiss_reason == FEWER,
                IntakeDraft.decided_by_id.is_(None),
            )
            .with_for_update()
        )
    )
    for draft in back:
        draft.status = DraftStatus.NEEDS_REVIEW
        draft.dismiss_reason = None
        draft.decided_at = None
        await note(ctx, message_id, Step.REOPENED, Result.DONE, {"reason": FOUND_AGAIN}, draft.id)
    if back:
        message = await ctx.db.get_one(IntakeMessage, message_id)
        message.status = MessageStatus.DRAFTED


async def record_claude(
    ctx: RequestContext,
    message_id: UUID,
    reading: ClaudeMail | None,
    documents: list[UUID],
    unread: tuple[Result, dict[str, object]] | None = None,
) -> None:
    await ctx.set_command(CLAUDE)
    await lock_message(ctx, message_id)
    await ctx.db.execute(
        update(IntakeDraft).where(IntakeDraft.message_id == message_id).values(reading="done")
    )
    if reading is None:
        result, detail = unread or (Result.FAILED, {"error": "no answer"})
        await note(ctx, message_id, Step.READ_WITH_CLAUDE, result, detail)
        return
    reads = [
        await _claude(ctx, message_id, order, documents) for order in reading.orders[:MAX_ORDERS]
    ]
    found: dict[str, object] = {
        "fields": sum(len(read.fields) for read in reads),
        "orders": len(reading.orders),
        "kind": reading.kind.value,
    }
    if len(reading.orders) > MAX_ORDERS:
        found["kept"] = MAX_ORDERS
    await note(ctx, message_id, Step.READ_WITH_CLAUDE, Result.DONE, found)
    await _add_drafts(ctx, message_id, len(reads))
    await _bring_back(ctx, message_id, len(reads))
    for position, read in enumerate(reads or [None]):
        await reread(
            ctx, message_id, read, position=position, kind=reading.kind, several=len(reads) > 1
        )
    await _drop_extra(ctx, message_id, max(len(reads), 1))
