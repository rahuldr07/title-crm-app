from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, File, Request, UploadFile
from fastapi import Query as Param
from fastapi.responses import PlainTextResponse

from titlecrm.core.dependencies import Identity, Query, _context, identity
from titlecrm.modules.documents.jobs import receive
from titlecrm.modules.documents.queries import _as_text, events, scan
from titlecrm.modules.documents.schemas import ScanEventOut, ScanOut

router = APIRouter(prefix="/api/document-scans", tags=["document-scans"])


@router.post("", status_code=202)
async def create_scans(
    request: Request,
    who: Annotated[Identity, Depends(identity)],
    files: Annotated[list[UploadFile], File()],
) -> list[ScanOut]:
    payloads = [
        (item.filename or "document", item.content_type or "", await item.read()) for item in files
    ]
    return await receive(request.app.state.engine, _context(request, who), payloads)


@router.get("/{scan_id}")
async def get_scan(scan_id: UUID, ctx: Query) -> ScanOut:
    return await scan(ctx, scan_id)


@router.get("/{scan_id}/events", response_model=list[ScanEventOut])
async def get_events(
    scan_id: UUID,
    ctx: Query,
    format: Annotated[Literal["json", "text"], Param()] = "json",
) -> list[ScanEventOut] | PlainTextResponse:
    rows = await events(ctx, scan_id)
    if format == "text":
        return PlainTextResponse(_as_text(rows))
    return rows
