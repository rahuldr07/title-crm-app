import hashlib
import re
from dataclasses import dataclass
from datetime import datetime
from email import message_from_bytes, policy
from email.errors import MessageError
from email.message import EmailMessage
from email.parser import BytesHeaderParser
from email.utils import getaddresses, parseaddr, parsedate_to_datetime
from html.parser import HTMLParser
from typing import override

MAX_MESSAGE_BYTES = 10 << 20
MAX_ATTACHMENTS = 20
MAX_ATTACHMENT_BYTES = 8 << 20
MAX_TEXT = 200_000
MAX_HEADER = 500
MAX_FILENAME = 120
MAX_PARTS = 200
MAX_EXTENSION = 10
HEADER_BYTES = 64 << 10
SAFE_TYPE = re.compile(r"[a-z0-9][a-z0-9.+-]{0,60}/[a-z0-9][a-z0-9.+-]{0,60}")
UNSAFE_NAME = re.compile(r"[^A-Za-z0-9 ._()\[\]+,&@-]")
BLOCKS = frozenset(
    {"p", "div", "br", "tr", "li", "h1", "h2", "h3", "h4", "h5", "h6", "table", "blockquote"}
)
HIDDEN = frozenset({"script", "style", "head", "title", "template", "noscript"})
POLICY = policy.default.clone(raise_on_defect=False, max_line_length=None)


@dataclass(frozen=True, slots=True)
class Attachment:
    filename: str
    content_type: str
    data: bytes
    sha256: str


@dataclass(frozen=True, slots=True)
class Parsed:
    from_address: str
    from_name: str | None
    to_address: str
    subject: str
    text: str
    rfc_message_id: str | None
    sent_at: datetime | None
    content_hash: str
    attachments: tuple[Attachment, ...]
    dropped: int
    too_large: bool
    unreadable: bool = False


class _Text(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.parts: list[str] = []
        self.hidden = 0

    @override
    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag in HIDDEN:
            self.hidden += 1
        elif tag in BLOCKS or tag == "td":
            self.parts.append("\n" if tag in BLOCKS else " ")

    @override
    def handle_endtag(self, tag: str) -> None:
        if tag in HIDDEN:
            self.hidden = max(0, self.hidden - 1)
        elif tag in BLOCKS:
            self.parts.append("\n")

    @override
    def handle_data(self, data: str) -> None:
        if not self.hidden:
            self.parts.append(data)


def html_to_text(html: str) -> str:
    reader = _Text()
    try:
        reader.feed(html)
        reader.close()
    except ValueError, AssertionError:
        return ""
    return "".join(reader.parts)


def clean(text: str, limit: int) -> str:
    kept = "".join(
        character
        for character in text.replace("\r\n", "\n").replace("\r", "\n").replace("\xa0", " ")
        if character in "\n\t" or (character.isprintable() and character != "\x00")
    )
    lines = [re.sub(r"[ \t]+", " ", line).strip() for line in kept.split("\n")]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip()[:limit]


def safe_filename(name: str | None, position: int) -> str:
    base = (name or "").replace("\\", "/").rsplit("/", maxsplit=1)[-1]
    base = UNSAFE_NAME.sub("_", clean(base, 400).replace("\n", " ")).strip(" .")
    if not base or not any(character.isalnum() for character in base):
        return f"attachment-{position + 1}"
    if len(base) <= MAX_FILENAME:
        return base
    stem, dot, extension = base.rpartition(".")
    tail = f".{extension}" if dot and 0 < len(extension) <= MAX_EXTENSION else ""
    return (stem if tail else base)[: MAX_FILENAME - len(tail)].rstrip(" .") + tail


def safe_type(value: str) -> str:
    lowered = value.lower().strip()
    return lowered if SAFE_TYPE.fullmatch(lowered) else "application/octet-stream"


def _header(message: EmailMessage, name: str) -> str:
    try:
        return clean(str(message.get(name, "")), MAX_HEADER).replace("\n", " ")
    except MessageError, ValueError, IndexError, UnicodeError:
        return ""


def _sent(message: EmailMessage) -> datetime | None:
    try:
        found = parsedate_to_datetime(_header(message, "Date"))
    except TypeError, ValueError:
        return None
    return found if found.utcoffset() is not None else None


def _content(part: EmailMessage) -> str:
    try:
        found = part.get_content()
    except LookupError, ValueError, MessageError:
        raw = part.get_payload(decode=True)
        return raw.decode("utf-8", "replace") if isinstance(raw, bytes) else ""
    return found if isinstance(found, str) else ""


def _body(message: EmailMessage) -> str:
    plain: list[str] = []
    rich: list[str] = []
    for index, part in enumerate(message.walk()):
        if index >= MAX_PARTS:
            break
        if part.is_multipart() or part.get_content_disposition() == "attachment":
            continue
        if part.get_filename():
            continue
        kind = part.get_content_type()
        if kind == "text/plain":
            plain.append(_content(part))
        elif kind == "text/html":
            rich.append(html_to_text(_content(part)))
    return clean("\n\n".join(plain if any(p.strip() for p in plain) else rich), MAX_TEXT)


def _attachments(message: EmailMessage) -> tuple[tuple[Attachment, ...], int]:
    found: list[Attachment] = []
    dropped = 0
    for index, part in enumerate(message.walk()):
        if index >= MAX_PARTS:
            break
        if part.is_multipart():
            continue
        named = part.get_filename()
        if part.get_content_disposition() != "attachment" and not named:
            continue
        raw = part.get_payload(decode=True)
        data = raw if isinstance(raw, bytes) else b""
        if len(found) >= MAX_ATTACHMENTS or not data or len(data) > MAX_ATTACHMENT_BYTES:
            dropped += 1
            continue
        found.append(
            Attachment(
                filename=safe_filename(named, len(found)),
                content_type=safe_type(part.get_content_type()),
                data=data,
                sha256=hashlib.sha256(data).hexdigest(),
            )
        )
    return tuple(found), dropped


def _first_address(value: str) -> str:
    for _, address in getaddresses([value]):
        if "@" in address:
            return address.lower()[:320]
    return ""


def parse(raw: bytes) -> Parsed:
    try:
        return _parse(raw)
    except RecursionError, ValueError, LookupError, TypeError, AttributeError, IndexError:
        return _headers_only(raw)


def _headers_only(raw: bytes) -> Parsed:
    message = BytesHeaderParser(policy=POLICY).parsebytes(raw[:HEADER_BYTES])
    if not isinstance(message, EmailMessage):
        raise TypeError("the default policy parses into EmailMessage")
    name, address = parseaddr(_header(message, "From"))
    identifier = _header(message, "Message-ID").strip("<> ")
    return Parsed(
        from_address=address.lower()[:320] if "@" in address else "",
        from_name=clean(name, 200) or None,
        to_address=_first_address(_header(message, "To")),
        subject=_header(message, "Subject"),
        text="",
        rfc_message_id=identifier[:MAX_HEADER] or None,
        sent_at=None,
        content_hash=hashlib.sha256(raw).hexdigest(),
        attachments=(),
        dropped=0,
        too_large=False,
        unreadable=True,
    )


def _parse(raw: bytes) -> Parsed:
    too_large = len(raw) > MAX_MESSAGE_BYTES
    digest = hashlib.sha256(raw).hexdigest()
    if too_large:
        message = BytesHeaderParser(policy=POLICY).parsebytes(raw[:HEADER_BYTES])
    else:
        message = message_from_bytes(raw, policy=POLICY)
    if not isinstance(message, EmailMessage):
        raise TypeError("the default policy parses into EmailMessage")
    name, address = parseaddr(_header(message, "From"))
    attachments, dropped = ((), 0) if too_large else _attachments(message)
    identifier = _header(message, "Message-ID").strip("<> ")
    return Parsed(
        from_address=address.lower()[:320] if "@" in address else "",
        from_name=clean(name, 200) or None,
        to_address=_first_address(_header(message, "To")),
        subject=_header(message, "Subject"),
        text="" if too_large else _body(message),
        rfc_message_id=identifier[:MAX_HEADER] or None,
        sent_at=_sent(message),
        content_hash=digest,
        attachments=attachments,
        dropped=dropped,
        too_large=too_large,
    )
