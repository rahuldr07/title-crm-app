import re
import zlib
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from enum import StrEnum

MAX_FILES = 10
MAX_BYTES = 100 << 20
MAX_PAGES = 250
RATE_LIMIT = 60
RATE_WINDOW = timedelta(minutes=10)
MIN_TEXT = 40
TEXT_SCAN_LIMIT = 20 << 20
TENANT_SLOTS = 2
CAP_FLOOR = 2
CAP_CEILING = 16
FIRST_TOKENS = 12_000
SECOND_TOKENS = 20_000
STREAM_TIMEOUT = 240
NAME_LIMIT = 200
DECOMPRESS_LIMIT = 1_000_000
OPEN_PAREN = 0x28
ESCAPE = 0x5C
CLOSE_PAREN = 0x29

PDF = "application/pdf"
JPEG = "image/jpeg"
PNG = "image/png"
TIFF = "image/tiff"
PAGE = re.compile(rb"/Type\s*/Page(?!s)")
COUNT = re.compile(rb"/Count\s+(\d+)")
REFS = re.compile(rb"(\d+)\s+0\s+R")


class ScanStatus(StrEnum):
    QUEUED = "queued"
    RUNNING = "running"
    READY = "ready"
    PARTIAL = "partial"
    FAILED = "failed"


class PageSource(StrEnum):
    TEXT = "text"
    QIANFAN = "qianfan"


class ScanEventKind(StrEnum):
    ACCEPTED = "accepted"
    STORED = "stored"
    QUEUED = "queued"
    REUSED = "reused"
    TEXT = "text"
    WAITING = "waiting"
    STARTED = "started"
    PAGE = "page"
    LIMITED = "limited"
    RATE_LIMITED = "rate_limited"
    DROPPED = "dropped"
    BUDGET = "budget"
    DISABLED = "disabled"
    READY = "ready"
    PARTIAL = "partial"
    FAILED = "failed"


class RejectedFile(Exception):
    def __init__(self, code: str, detail: str) -> None:
        super().__init__(detail)
        self.code = code
        self.detail = detail


@dataclass(frozen=True, slots=True)
class Prepared:
    content_type: str
    pages: int
    texts: tuple[str, ...] | None


@dataclass(frozen=True, slots=True)
class LogLine:
    at: datetime
    kind: str
    page: int | None = None
    elapsed_ms: int | None = None
    tokens: int | None = None
    note: str | None = None


def brief(*parts: str) -> str:
    text = " ".join(part.strip() for part in parts if part.strip())
    return " ".join(text.split())[:200]


def line(entry: LogLine) -> str:
    stamp = entry.at.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    bits = [stamp, entry.kind]
    if entry.page is not None:
        bits.append(f"page={entry.page}")
    if entry.elapsed_ms is not None:
        bits.append(f"{entry.elapsed_ms}ms")
    if entry.tokens is not None:
        bits.append(f"tokens={entry.tokens}")
    if entry.note:
        bits.append(entry.note)
    return " ".join(bits)


def render(entries: tuple[LogLine, ...] | list[LogLine]) -> str:
    body = "\n".join(line(entry) for entry in entries)
    return f"{body}\n" if body else ""


def filename(name: str) -> str:
    leaf = name.replace("\\", "/").rsplit("/", maxsplit=1)[-1].strip()
    return (leaf or "document")[:NAME_LIMIT]


def room(running: int, tenant_running: int, cap: int) -> bool:
    return running < cap and tenant_running < TENANT_SLOTS


def digital(texts: tuple[str, ...] | None) -> bool:
    return texts is not None and bool(texts) and all(_letters(text) >= MIN_TEXT for text in texts)


def next_day(now: datetime) -> datetime:
    return datetime.combine(
        now.date() + timedelta(days=1), datetime.min.time(), tzinfo=now.tzinfo
    )


def _letters(text: str) -> int:
    return sum(character.isalnum() for character in text)


def _kind(content_type: str) -> str:
    return content_type.split(";", maxsplit=1)[0].strip().lower()


def _sized(data: bytes) -> None:
    if len(data) > MAX_BYTES:
        raise RejectedFile("documents.too_large", "A file can be at most 100 MB.")
    if not data:
        raise RejectedFile("documents.empty", "The file is empty.")


def prepare(content_type: str, data: bytes) -> Prepared:
    kind = _kind(content_type)
    _sized(data)
    if kind in {"image/jpg", "image/jpeg"}:
        if not data.startswith(b"\xff\xd8"):
            raise RejectedFile("documents.type", "That file is not a JPEG.")
        return Prepared(JPEG, 1, None)
    if kind == "image/png":
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            raise RejectedFile("documents.type", "That file is not a PNG.")
        return Prepared(PNG, 1, None)
    if kind == "image/tiff":
        if not data.startswith((b"II*\x00", b"MM\x00*")):
            raise RejectedFile("documents.type", "That file is not a TIFF.")
        return Prepared(TIFF, 1, None)
    if kind != "application/pdf":
        raise RejectedFile("documents.type", "Upload a PDF, JPEG, PNG or TIFF.")
    if not data.startswith(b"%PDF"):
        raise RejectedFile("documents.type", "That file is not a PDF.")
    if b"/Encrypt" in data:
        raise RejectedFile("documents.encrypted", "This PDF is password protected.")
    pages = _page_count(data)
    if pages < 1:
        raise RejectedFile("documents.unreadable", "This PDF has no pages.")
    if pages > MAX_PAGES:
        raise RejectedFile("documents.too_many_pages", "A file can have at most 250 pages.")
    texts = _page_texts(data, pages) if len(data) <= TEXT_SCAN_LIMIT else None
    return Prepared(PDF, pages, texts)


def _page_count(data: bytes) -> int:
    markers = 0
    start = 0
    while True:
        at = data.find(b"/Type", start)
        if at < 0:
            break
        if PAGE.match(data[at : at + 24]):
            markers += 1
        start = at + 5
    counts = [int(number) for number in COUNT.findall(data)]
    return max([markers, *counts], default=0)


def _objects(data: bytes) -> dict[int, bytes]:
    found: dict[int, bytes] = {}
    start = 0
    while True:
        at = data.find(b" obj", start)
        if at < 0:
            return found
        line = data.rfind(b"\n", 0, at)
        head = data[line + 1 : at].split()
        end = data.find(b"endobj", at)
        if not head or not head[0].isdigit() or end < 0:
            start = at + 4
            continue
        found[int(head[0])] = data[at + 4 : end]
        start = end + 6


def _is_page(body: bytes) -> bool:
    return PAGE.search(body[:800]) is not None


def _contents(body: bytes) -> list[int]:
    at = body.find(b"/Contents")
    if at < 0:
        return []
    return [int(number) for number in REFS.findall(body[at : at + 300])]


def _stream_text(body: bytes) -> str:
    at = body.find(b"stream")
    end = body.find(b"endstream", at + 6)
    if at < 0 or end < 0:
        return ""
    raw = body[at + 6 : end].removeprefix(b"\r\n").removeprefix(b"\n")
    if b"FlateDecode" in body[:at]:
        try:
            raw = zlib.decompress(raw, bufsize=DECOMPRESS_LIMIT)
        except zlib.error:
            try:
                raw = zlib.decompress(raw, wbits=-15, bufsize=DECOMPRESS_LIMIT)
            except zlib.error:
                return ""
        if len(raw) > DECOMPRESS_LIMIT:
            return ""
    return _literals(raw)


def _literals(raw: bytes) -> str:
    parts: list[str] = []
    index = 0
    size = len(raw)
    while index < size:
        if raw[index] != OPEN_PAREN:
            index += 1
            continue
        index += 1
        chars = bytearray()
        while index < size:
            current = raw[index]
            index += 1
            if current == ESCAPE and index < size:
                chars.append(raw[index])
                index += 1
                continue
            if current == CLOSE_PAREN:
                break
            chars.append(current)
        parts.append(chars.decode("latin-1", "replace"))
    return "".join(parts)


def _page_texts(data: bytes, pages: int) -> tuple[str, ...] | None:
    objects = _objects(data)
    bodies = [body for body in objects.values() if _is_page(body)]
    if len(bodies) != pages:
        return None
    texts: list[str] = []
    for body in bodies:
        refs = _contents(body)
        if not refs:
            return None
        chunks: list[str] = []
        for ref in refs:
            other = objects.get(ref)
            if other is None:
                return None
            chunks.append(_stream_text(other))
        texts.append("".join(chunks))
    return tuple(texts)
