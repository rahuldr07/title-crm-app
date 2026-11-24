from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Forbidden, NotFound
from titlecrm.modules.documents.models import DocumentScan, DocumentScanEvent
from titlecrm.modules.documents.rules import LogLine, render
from titlecrm.modules.documents.schemas import ScanEventOut, ScanOut
from titlecrm.modules.permissions import covers


def _out(row: DocumentScan) -> ScanOut:
    return ScanOut(
        id=row.id,
        status=row.status,
        filename=row.filename,
        page_count=row.page_count,
        pages_done=row.pages_done,
        error=row.error,
    )


def _permit(ctx: RequestContext) -> None:
    if not covers(ctx, "orders.work", own=True):
        raise Forbidden(
            "permissions.missing", "This needs the orders.work permission."
        ).about("orders.work")


async def _found(ctx: RequestContext, scan_id: UUID) -> DocumentScan:
    row = await ctx.db.get(DocumentScan, scan_id)
    if row is None:
        raise NotFound("documents.missing", "There is no such scan.")
    return row


async def scan(ctx: RequestContext, scan_id: UUID) -> ScanOut:
    ctx.require("orders.view")
    _permit(ctx)
    return _out(await _found(ctx, scan_id))


def _as_text(rows: Sequence[ScanEventOut]) -> str:
    return render(
        [
            LogLine(row.at, row.kind, row.page, row.elapsed_ms, row.tokens, row.note)
            for row in rows
        ]
    )


async def events(ctx: RequestContext, scan_id: UUID) -> list[ScanEventOut]:
    ctx.require("orders.view")
    _permit(ctx)
    await _found(ctx, scan_id)
    rows = (
        await ctx.db.scalars(
            select(DocumentScanEvent)
            .where(DocumentScanEvent.scan_id == scan_id)
            .order_by(DocumentScanEvent.seq)
        )
    ).all()
    return [
        ScanEventOut(
            at=row.created_at,
            seq=row.seq,
            kind=row.kind,
            page=row.page_number,
            elapsed_ms=row.elapsed_ms,
            tokens=row.tokens,
            note=row.note,
        )
        for row in rows
    ]
