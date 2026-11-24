import hashlib
import time
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID, uuid7

import httpx2
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.database import advisory_lock, transaction
from titlecrm.core.errors import Invalid, TooMany
from titlecrm.core.jobs import Work, defer, task
from titlecrm.infrastructure import qianfan, storage
from titlecrm.modules.documents import slots
from titlecrm.modules.documents.models import DocumentScan, DocumentScanEvent, DocumentScanPage
from titlecrm.modules.documents.queries import _permit
from titlecrm.modules.documents.rules import (
    FIRST_TOKENS,
    MAX_BYTES,
    MAX_FILES,
    RATE_LIMIT,
    RATE_WINDOW,
    SECOND_TOKENS,
    PageSource,
    Prepared,
    RejectedFile,
    ScanEventKind,
    ScanStatus,
    brief,
    digital,
    filename,
    next_day,
    prepare,
    room,
)
from titlecrm.modules.documents.schemas import ScanOut

SCAN = "documents.scan"
GATE = "documents.ocr"
WAIT = timedelta(seconds=5)
DISABLED_WAIT = timedelta(minutes=15)
RATE = TooMany(
    "documents.rate",
    "This company has uploaded too many files. Try again shortly.",
    headers={"retry-after": "600"},
)


@dataclass(frozen=True, slots=True)
class Earlier:
    storage_key: str
    status: ScanStatus
    page_count: int
    pages_done: int
    error: str | None
    pages: tuple[tuple[int, str, PageSource, bool, int], ...]


@dataclass(frozen=True, slots=True)
class Incoming:
    name: str
    found: Prepared
    digest: str
    size: int
    earlier: Earlier | None
    scan_id: UUID
    key: str


def _out(row: DocumentScan) -> ScanOut:
    return ScanOut(
        id=row.id,
        status=row.status,
        filename=row.filename,
        page_count=row.page_count,
        pages_done=row.pages_done,
        error=row.error,
    )


def _lock(scan_id: UUID) -> str:
    return f"{SCAN}:{scan_id}"


def _checked(files: Sequence[tuple[str, str, bytes]]) -> list[tuple[str, Prepared, bytes, str]]:
    if not files:
        raise Invalid("documents.empty", "Choose a file to scan.")
    if len(files) > MAX_FILES:
        raise Invalid("documents.too_many", "At most 10 files can be uploaded at once.")
    prepared: list[tuple[str, Prepared, bytes, str]] = []
    for name, content_type, data in files:
        try:
            found = prepare(content_type, data)
        except RejectedFile as error:
            raise Invalid(error.code, error.detail) from None
        prepared.append((filename(name), found, data, hashlib.sha256(data).hexdigest()))
    return prepared


async def _rate(ctx: RequestContext, adding: int) -> None:
    since = ctx.now - RATE_WINDOW
    count = await ctx.db.scalar(
        select(func.count()).select_from(DocumentScan).where(DocumentScan.created_at >= since)
    )
    if int(count or 0) + adding > RATE_LIMIT:
        raise RATE


async def _earlier(ctx: RequestContext, digests: Sequence[str]) -> dict[str, Earlier]:
    rows = (
        await ctx.db.scalars(
            select(DocumentScan)
            .where(
                DocumentScan.sha256.in_(digests),
                DocumentScan.model == settings().qianfan_model,
                DocumentScan.status.in_((ScanStatus.READY, ScanStatus.PARTIAL)),
            )
            .order_by(DocumentScan.created_at.desc())
        )
    ).all()
    chosen: dict[str, DocumentScan] = {}
    for row in rows:
        chosen.setdefault(row.sha256, row)
    if not chosen:
        return {}
    pages = (
        await ctx.db.scalars(
            select(DocumentScanPage).where(
                DocumentScanPage.scan_id.in_([row.id for row in chosen.values()])
            )
        )
    ).all()
    grouped: dict[UUID, list[DocumentScanPage]] = {}
    for page in pages:
        grouped.setdefault(page.scan_id, []).append(page)
    return {
        digest: Earlier(
            row.storage_key,
            row.status,
            row.page_count,
            row.pages_done,
            row.error,
            tuple(
                (page.page_number, page.text, page.source, page.truncated, page.tokens)
                for page in grouped.get(row.id, [])
            ),
        )
        for digest, row in chosen.items()
    }


@dataclass(frozen=True, slots=True)
class Written:
    number: int
    text: str
    source: PageSource
    truncated: bool
    tokens: int = 0


@dataclass(frozen=True, slots=True)
class Mark:
    kind: ScanEventKind
    page: int | None = None
    elapsed_ms: int | None = None
    tokens: int | None = None
    note: str | None = None


QUIET = {ScanEventKind.WAITING, ScanEventKind.DISABLED, ScanEventKind.BUDGET}


def _file_note(name: str, pages: int, size: int) -> str:
    leaf = "".join(ch if ch.isalnum() or ch in "._-" else "_" for ch in name)[:80]
    return brief(f"file={leaf}", f"pages={pages}", f"bytes={size}")


async def _event(ctx: RequestContext, scan_id: UUID, mark: Mark) -> None:
    last = await ctx.db.scalar(
        select(DocumentScanEvent.kind)
        .where(DocumentScanEvent.scan_id == scan_id)
        .order_by(DocumentScanEvent.seq.desc())
        .limit(1)
    )
    if mark.kind in QUIET and last == mark.kind:
        return
    seq = await ctx.db.scalar(
        select(func.coalesce(func.max(DocumentScanEvent.seq), 0)).where(
            DocumentScanEvent.scan_id == scan_id
        )
    )
    note = brief(mark.note) if mark.note else ""
    ctx.db.add(
        DocumentScanEvent(
            tenant_id=ctx.tenant_id,
            scan_id=scan_id,
            seq=int(seq or 0) + 1,
            kind=mark.kind,
            page_number=mark.page,
            elapsed_ms=mark.elapsed_ms,
            tokens=mark.tokens,
            note=note or None,
        )
    )
    await ctx.db.flush()


def _add_page(ctx: RequestContext, scan_id: UUID, page: Written) -> None:
    ctx.db.add(
        DocumentScanPage(
            tenant_id=ctx.tenant_id,
            scan_id=scan_id,
            page_number=page.number,
            source=page.source,
            text=page.text,
            truncated=page.truncated,
            tokens=page.tokens,
        )
    )


async def _insert(ctx: RequestContext, planned: Sequence[Incoming]) -> list[ScanOut]:
    made: list[DocumentScan] = []
    for item in planned:
        earlier = item.earlier
        texts = item.found.texts
        ready = earlier is None and digital(texts)
        row = DocumentScan(
            id=item.scan_id,
            tenant_id=ctx.tenant_id,
            uploaded_by_id=ctx.user_id,
            storage_key=earlier.storage_key if earlier else item.key,
            sha256=item.digest,
            filename=item.name,
            content_type=item.found.content_type,
            byte_size=item.size,
            page_count=earlier.page_count if earlier else item.found.pages,
            status=(
                earlier.status if earlier else ScanStatus.READY if ready else ScanStatus.QUEUED
            ),
            error=earlier.error if earlier else None,
            model=settings().qianfan_model,
            pages_done=(
                earlier.pages_done if earlier else item.found.pages if ready else 0
            ),
        )
        ctx.db.add(row)
        made.append(row)
        if earlier is not None:
            for number, text, source, truncated, tokens in earlier.pages:
                _add_page(ctx, row.id, Written(number, text, source, truncated, tokens))
        elif ready and texts is not None:
            for number, text in enumerate(texts, start=1):
                _add_page(ctx, row.id, Written(number, text, PageSource.TEXT, not text.strip()))
        else:
            await defer(ctx, "documents.scan", queueing_lock=_lock(row.id), scan_id=row.id)
        await _event(
            ctx,
            row.id,
            Mark(
                ScanEventKind.ACCEPTED,
                note=_file_note(item.name, row.page_count, item.size),
            ),
        )
        if earlier is not None:
            await _event(
                ctx,
                row.id,
                Mark(ScanEventKind.REUSED, note=brief(f"status={earlier.status}")),
            )
        elif ready:
            await _event(ctx, row.id, Mark(ScanEventKind.STORED))
            await _event(
                ctx, row.id, Mark(ScanEventKind.TEXT, note=brief(f"pages={row.page_count}"))
            )
        else:
            await _event(ctx, row.id, Mark(ScanEventKind.STORED))
            await _event(ctx, row.id, Mark(ScanEventKind.QUEUED))
    await ctx.db.flush()
    return [_out(row) for row in made]


async def receive(
    engine: AsyncEngine, ctx: RequestContext, files: Sequence[tuple[str, str, bytes]]
) -> list[ScanOut]:
    ctx.require("orders.view")
    _permit(ctx)
    prepared = _checked(files)
    async with transaction(engine, ctx) as live:
        await _rate(live, len(prepared))
        known = await _earlier(live, [digest for _, _, _, digest in prepared])
    tenant_id = ctx.tenant_id
    if tenant_id is None:
        raise Invalid("documents.tenant", "A company is required.")
    stored: list[tuple[UUID, str]] = []
    planned: list[Incoming] = []
    try:
        for name, found, data, digest in prepared:
            earlier = known.get(digest)
            scan_id = uuid7()
            key = ""
            if earlier is None:
                key = storage.key_for(tenant_id, "scans", str(scan_id), "original")
                await storage.put(key, data, found.content_type, limit=MAX_BYTES)
                stored.append((scan_id, key))
            planned.append(
                Incoming(name, found, digest, len(data), earlier, scan_id, key)
            )
        async with transaction(engine, ctx) as live:
            return await _insert(live, planned)
    except Exception:
        for _, key in stored:
            await storage.delete(key)
        raise


async def _hold(ctx: RequestContext, row: DocumentScan, error: str, when: timedelta | None) -> None:
    if error != "waiting":
        row.error = error
    if error == "page_budget":
        scheduled = next_day(ctx.now)
    elif when is None:
        scheduled = None
    else:
        scheduled = ctx.now + when
    kind = {
        "ocr_disabled": ScanEventKind.DISABLED,
        "page_budget": ScanEventKind.BUDGET,
        "waiting": ScanEventKind.WAITING,
        "rate_limited": ScanEventKind.RATE_LIMITED,
    }.get(error)
    if kind is not None:
        note = ""
        if error == "rate_limited" and when is not None:
            note = f"retry_after={int(when.total_seconds())}"
        elif error == "page_budget":
            note = "next_day"
        elif error == "ocr_disabled":
            note = "retry_in=15m"
        await _event(ctx, row.id, Mark(kind, note=note or None))
    await defer(
        ctx,
        "documents.scan",
        queueing_lock=_lock(row.id),
        scheduled_at=scheduled,
        scan_id=row.id,
    )


async def _over_budget(ctx: RequestContext, pages: int) -> bool:
    start = ctx.now.replace(hour=0, minute=0, second=0, microsecond=0)
    used = await ctx.db.scalar(
        select(func.coalesce(func.sum(DocumentScan.billed_pages), 0)).where(
            DocumentScan.created_at >= start
        )
    )
    return int(used or 0) + pages > settings().qianfan_daily_pages


async def _claim(ctx: RequestContext, row: DocumentScan) -> bool:
    if row.status is ScanStatus.RUNNING:
        return True
    slots.configure(settings().qianfan_concurrency)
    slots.recover(ctx.now)
    await advisory_lock(ctx, GATE)
    running = await ctx.db.scalar(
        select(func.count())
        .select_from(DocumentScan)
        .where(DocumentScan.status == ScanStatus.RUNNING)
    )
    mine = await ctx.db.scalar(
        select(func.count())
        .select_from(DocumentScan)
        .where(
            DocumentScan.status == ScanStatus.RUNNING,
            DocumentScan.tenant_id == ctx.tenant_id,
        )
    )
    if not room(int(running or 0), int(mine or 0), slots.CAP.live):
        return False
    row.status = ScanStatus.RUNNING
    row.billed_pages = row.page_count
    row.error = None
    return True


async def _page_row(
    ctx: RequestContext, scan_id: UUID, number: int
) -> DocumentScanPage | None:
    return await ctx.db.scalar(
        select(DocumentScanPage).where(
            DocumentScanPage.scan_id == scan_id,
            DocumentScanPage.page_number == number,
        )
    )


async def _save_page(
    work: Work, scan_id: UUID, page: qianfan.Page, replace: bool, elapsed_ms: int
) -> None:
    async with work.write() as ctx:
        row = await ctx.db.get(DocumentScan, scan_id)
        existing = await _page_row(ctx, scan_id, page.number)
        again = existing is not None and replace
        if existing is None:
            _add_page(
                ctx,
                scan_id,
                Written(page.number, page.text, PageSource.QIANFAN, not page.text.strip()),
            )
        elif replace:
            existing.text = page.text
            existing.truncated = not page.text.strip()
            existing.source = PageSource.QIANFAN
        await ctx.db.flush()
        await _event(
            ctx,
            scan_id,
            Mark(
                ScanEventKind.PAGE,
                page=page.number,
                elapsed_ms=elapsed_ms,
                note="again" if again else None,
            ),
        )
        if row is not None:
            done = await ctx.db.scalar(
                select(func.count())
                .select_from(DocumentScanPage)
                .where(DocumentScanPage.scan_id == scan_id)
            )
            row.pages_done = int(done or 0)


async def _finish(
    work: Work, scan_id: UUID, usage: qianfan.Usage | None, elapsed_ms: int
) -> None:
    async with work.write() as ctx:
        row = await ctx.db.get(DocumentScan, scan_id)
        if row is None:
            return
        pages = (
            await ctx.db.scalars(
                select(DocumentScanPage)
                .where(DocumentScanPage.scan_id == scan_id)
                .order_by(DocumentScanPage.page_number)
            )
        ).all()
        if usage is not None and usage.limited and pages:
            pages[-1].truncated = True
        if usage is not None:
            row.prompt_tokens = usage.prompt_tokens
            row.completion_tokens = usage.completion_tokens
        row.pages_done = len(pages)
        truncated = any(page.truncated or not page.text.strip() for page in pages)
        short = len(pages) < row.page_count
        row.status = ScanStatus.PARTIAL if truncated or short else ScanStatus.READY
        if row.status is ScanStatus.READY:
            row.error = None
        elif truncated:
            row.error = "truncated"
        else:
            row.error = "incomplete"
        await _event(
            ctx,
            scan_id,
            Mark(
                ScanEventKind.READY if row.status is ScanStatus.READY else ScanEventKind.PARTIAL,
                elapsed_ms=elapsed_ms,
                note=brief(
                    f"pages={len(pages)}",
                    f"prompt={usage.prompt_tokens}" if usage is not None else "",
                    f"completion={usage.completion_tokens}" if usage is not None else "",
                    row.error or "",
                ),
            ),
        )


async def _release(work: Work, scan_id: UUID, error: str, wait: int) -> None:
    async with work.write() as ctx:
        row = await ctx.db.get(DocumentScan, scan_id)
        if row is None:
            return
        row.status = ScanStatus.QUEUED
        row.billed_pages = 0
        await _hold(ctx, row, error, timedelta(seconds=wait))


async def _fail(work: Work, scan_id: UUID, error: str) -> None:
    async with work.write() as ctx:
        row = await ctx.db.get(DocumentScan, scan_id)
        if row is None:
            return
        row.status = ScanStatus.FAILED
        row.error = error
        await _event(ctx, scan_id, Mark(ScanEventKind.FAILED, note=error))


@dataclass(frozen=True, slots=True)
class Attempt:
    scan_id: UUID
    data: bytes
    content_type: str
    model: str
    tokens: int
    replace: bool


async def _mark(work: Work, scan_id: UUID, mark: Mark) -> None:
    async with work.write() as ctx:
        await _event(ctx, scan_id, mark)


async def _read(work: Work, attempt: Attempt) -> qianfan.Usage | None:
    usage: qianfan.Usage | None = None
    marked = time.monotonic()
    async for event in qianfan.events(
        attempt.data,
        attempt.content_type,
        model=attempt.model,
        max_page_tokens=attempt.tokens,
    ):
        if isinstance(event, qianfan.Page):
            now = time.monotonic()
            took = int((now - marked) * 1000)
            marked = now
            await _save_page(work, attempt.scan_id, event, attempt.replace, took)
        else:
            usage = event
    return usage


async def _call(work: Work, row: DocumentScan) -> None:
    data = await storage.get(row.storage_key)
    content_type = row.content_type
    model = row.model
    scan_id = row.id
    started = time.monotonic()

    def elapsed() -> int:
        return int((time.monotonic() - started) * 1000)

    try:
        attempt = Attempt(scan_id, data, content_type, model, FIRST_TOKENS, False)
        usage = await _read(work, attempt)
        if usage is not None and usage.limited:
            await _mark(
                work, scan_id, Mark(ScanEventKind.LIMITED, note=f"tokens={SECOND_TOKENS}")
            )
            again = Attempt(scan_id, data, content_type, model, SECOND_TOKENS, True)
            usage = await _read(work, again)
    except qianfan.RateLimited as error:
        slots.pressure(work.ctx.now)
        await _release(work, scan_id, "rate_limited", error.retry_after)
        return
    except qianfan.Rejected as error:
        await _fail(work, scan_id, f"http_{error.status}")
        return
    except (qianfan.Dropped, httpx2.TimeoutException):
        async with work.read() as ctx:
            saved = await ctx.db.scalar(
                select(func.count())
                .select_from(DocumentScanPage)
                .where(DocumentScanPage.scan_id == scan_id)
            )
        if not int(saved or 0):
            await _mark(
                work,
                scan_id,
                Mark(ScanEventKind.DROPPED, elapsed_ms=elapsed(), note="no_pages"),
            )
            raise
        await _mark(
            work, scan_id, Mark(ScanEventKind.DROPPED, elapsed_ms=elapsed(), note="kept")
        )
        await _finish(work, scan_id, None, elapsed())
        return
    await _finish(work, scan_id, usage, elapsed())


@task(SCAN, queue="ocr", attempts=2)
async def scan(work: Work, scan_id: UUID) -> None:
    async with work.write() as ctx:
        row = await ctx.db.get(DocumentScan, scan_id)
        if row is None or row.status in {ScanStatus.READY, ScanStatus.FAILED}:
            return
        resumed = row.status is ScanStatus.RUNNING
        if settings().qianfan_api_key is None:
            await _hold(ctx, row, "ocr_disabled", DISABLED_WAIT)
            return
        if row.status is not ScanStatus.RUNNING and await _over_budget(ctx, row.page_count):
            await _hold(ctx, row, "page_budget", None)
            return
        if not await _claim(ctx, row):
            await _hold(ctx, row, "waiting", WAIT)
            return
        await _event(
            ctx,
            row.id,
            Mark(
                ScanEventKind.STARTED,
                note="resume" if resumed else brief(f"pages={row.page_count}"),
            ),
        )
        await ctx.db.refresh(row)
    await _call(work, row)
