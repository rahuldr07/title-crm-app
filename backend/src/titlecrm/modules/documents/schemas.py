from datetime import datetime
from uuid import UUID

from pydantic import BaseModel

from titlecrm.modules.documents.rules import ScanEventKind, ScanStatus


class ScanOut(BaseModel):
    id: UUID
    status: ScanStatus
    filename: str
    page_count: int
    pages_done: int
    error: str | None


class ScanEventOut(BaseModel):
    at: datetime
    seq: int
    kind: ScanEventKind
    page: int | None
    elapsed_ms: int | None
    tokens: int | None
    note: str | None
