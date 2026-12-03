import re
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from enum import StrEnum
from typing import Literal
from uuid import UUID

STATES = frozenset(
    {
        "AL",
        "AK",
        "AZ",
        "AR",
        "CA",
        "CO",
        "CT",
        "DE",
        "DC",
        "FL",
        "GA",
        "HI",
        "ID",
        "IL",
        "IN",
        "IA",
        "KS",
        "KY",
        "LA",
        "ME",
        "MD",
        "MA",
        "MI",
        "MN",
        "MS",
        "MO",
        "MT",
        "NE",
        "NV",
        "NH",
        "NJ",
        "NM",
        "NY",
        "NC",
        "ND",
        "OH",
        "OK",
        "OR",
        "PA",
        "RI",
        "SC",
        "SD",
        "TN",
        "TX",
        "UT",
        "VT",
        "VA",
        "WA",
        "WV",
        "WI",
        "WY",
    }
)
PUBLIC_DOMAINS = frozenset(
    {
        "gmail.com",
        "googlemail.com",
        "outlook.com",
        "hotmail.com",
        "live.com",
        "msn.com",
        "yahoo.com",
        "aol.com",
        "icloud.com",
        "me.com",
        "proton.me",
        "protonmail.com",
        "comcast.net",
        "verizon.net",
        "att.net",
    }
)
SUFFIXES = (
    "Street|St|Avenue|Ave|Road|Rd|Drive|Dr|Lane|Ln|Boulevard|Blvd|Court|Ct|Place|Pl|Way|Terrace"
    "|Ter|Circle|Cir|Parkway|Pkwy|Highway|Hwy|Trail|Trl|Square|Sq|Pike|Run|Loop|Row|Alley|Crossing"
)
STREET = re.compile(
    r"(?<![\w#-])(\d{1,6}[A-Za-z]?(?:-\d{1,4})?\s+(?:[A-Z0-9][A-Za-z0-9.'-]*\s+){0,5}?"
    rf"(?i:{SUFFIXES})\b\.?(?:\s+(?:N|S|E|W|NE|NW|SE|SW)\b)?"
    r"(?:,?\s+(?i:Apt|Apartment|Unit|Suite|Ste|Lot|#)\.?\s*[A-Za-z0-9-]{1,8})?)"
)
PLACE = re.compile(
    r"^[\s,]*([A-Za-z][A-Za-z .'-]{1,58}?),?\s+([A-Z]{2})\b\.?,?(?:\s+(\d{5}(?:-\d{4})?))?(?!\d)"
)
ADDRESS_LABEL = re.compile(
    r"^(?:re|subject property|property address|property|premises|address|location)\s*[:#-]",
    re.IGNORECASE,
)
FILE_NUMBER = re.compile(
    r"\b(?:client\s+)?(?:file|order|loan|escrow|ref(?:erence)?|case)\s*"
    r"(?:(?:no|num|number|id)\b\.?\s*[:#-]?|#\s*:?|:)\s*#?\s*"
    r"([A-Za-z0-9][A-Za-z0-9/_.-]{1,38}[A-Za-z0-9])",
    re.IGNORECASE,
)
RUSH = re.compile(r"(?<!no )(?<!not a )(?<!non-)\brush(?:ed)?\b", re.IGNORECASE)
PRIORITY = re.compile(
    r"(?<!no )(?<!not )\b(?:priority|expedited?|urgent|asap)\b(?! mail)", re.IGNORECASE
)
PRODUCT_LABEL = re.compile(
    r"^(?:product|search type|order type|report type|type of search|type|service)\s*[:#-]",
    re.IGNORECASE,
)
COUNTY_BEFORE = re.compile(r"\b([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2})\s+County\b")
COUNTY_AFTER = re.compile(
    r"\bCounty\s*(?:of\s+|[:#-]\s*)([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,2})"
)
LABELS = {
    "buyers": r"(?:borrower|buyer|purchaser)(?:s|\(s\))?(?:\s+names?)?",
    "sellers": r"(?:(?:current|record|vested)\s+)?(?:seller|owner)(?:s|\(s\))?(?:\s+names?)?",
    "former": r"also\s+known\s+as|formerly\s+known\s+as|[af]/k/a|aka",
    "lender": r"(?:lender|mortgagee)(?:\s+name)?",
    "parcel": r"(?:parcel\s*/\s*tax\s+id|tax\s+parcel|parcel|tax\s+id|apn|(?-i:PIN)|pin(?=\s*[:#]))"
    r"(?:\s*(?:no\b\.?|number|id|#))?",
    "legal": r"legal\s+description",
    "city": r"city",
    "state": r"state",
    "zip": r"zip(?:\s*code)?",
    "county": r"county",
    "other": r"phone|fax|e-?mail|(?:closing\s+|order\s+)?date|contact|attn|attention"
    r"|loan\s+amount|(?:sales|purchase)\s+price|property\s+address|address|property"
    r"|product|search\s+type|order\s+type",
}
LABEL = re.compile(
    r"(?<![\w/])(?:"
    + "|".join(f"(?P<{key}>{pattern})" for key, pattern in LABELS.items())
    + r")(?![\w/])(?P<colon>\s*[:#])?",
    re.IGNORECASE,
)
STRONG = frozenset({"buyers", "sellers", "former", "lender", "parcel", "legal"})
FORMER = re.compile(
    r"\s*,?\s*\b(?:formerly\s+known\s+as|[af]/k/a|aka|formerly)\b\.?\s*", re.IGNORECASE
)
WORD = r"(?:[A-Z]\.|(?:Jr|Sr|St|Ste|Mt|Ft|Dr|Mr|Mrs|Ms|Esq)\.|[A-Z][A-Za-z'-]*)"
NAME = rf"{WORD}(?:\s+{WORD}){{0,4}}"
ALSO = re.compile(
    rf"({NAME})\s*,?\s+(?i:formerly\s+known\s+as|[af]/k/a|aka|formerly)\.?\s+({NAME})"
)
INSTRUCTIONS = re.compile(
    r"^(?:special\s+)?(?:instructions|notes)\s*(?:[:#-]\s*(.*))?$", re.IGNORECASE
)
EMAIL_INSTRUCTION = re.compile(r"^(?:special\s+)?instructions\s*:\s*(.+)$", re.IGNORECASE)
BULLET = re.compile(r"^(?:\(?\d{1,2}[.)]|[-*•·▪◦])\s+(.+)$")
POINTER = re.compile(
    r"^(?:please\s+)?(?:see|refer\s+to|per|as\s+per|check)\s+(?:the\s+|our\s+|my\s+)?"
    r"(?:e-?mail|message)\W*$",
    re.IGNORECASE,
)
BOX = re.compile(
    r"\u2612|\u2611|\u2713|\u2714|\[\s*[xX\u2713\u2714]\s*\]|\(\s*[xX]\s*\)"
    r"|\u2610|\[\s*\]|\(\s*\)|(?<!\S)X(?=\s+\w)"
)
EMPTY_BOX = re.compile(r"\u2610|\[\s*\]|\(\s*\)")
BLANK = frozenset({"", "(left blank)", "left blank", "n/a"})
SPLIT_NAMES = re.compile(r"\s+and\s+|\s*&\s*|\s*;\s*|\s+/\s+", re.IGNORECASE)
MAX_NAMES = 6
MAX_NAME = 200
MAX_LINE = 300
MAX_VALUE = 200
MAX_PARCEL = 100
MAX_LEGAL = 2000
MAX_ITEMS = 20
MAX_ITEM = 500
MAX_HEADING = 40
MAX_CITY = 60
PLACES = ("city", "state", "zip")
QUOTED = re.compile(r"^(?:>|On .{0,80} wrote:$)", re.IGNORECASE)
FORWARD = re.compile(
    r"^(?:-{2,}\s*(?:Forwarded message|Original Message)\s*-{2,}|_{10,}|Begin forwarded message:)$",
    re.IGNORECASE,
)
GMAIL = re.compile(r"^-{2,}\s*Forwarded message\s*-{2,}$", re.IGNORECASE)
HEADER = re.compile(r"^\*{0,2}(From|Date|Sent|Subject|To|Cc)\*{0,2}:\*{0,2}\s*(.*)$", re.IGNORECASE)
LABEL_LIKE = re.compile(r"^[A-Za-z][\w /#.-]{0,30}:\s")
REPLY = re.compile(r"^\s*(?:re|aw|sv)\s*:", re.IGNORECASE)
MAX_HEADERS = 12
SENDER = re.compile(r"[\w.+'-]+@[\w-]+(?:\.[\w-]+)+")
NAME_TAIL = re.compile(r"(?:\s|<|\[mailto:|[\"'*])+$", re.IGNORECASE)
MAX_ADDRESS = 320


class Tier(StrEnum):
    STANDARD = "standard"
    PRIORITY = "priority"
    RUSH = "rush"


@dataclass(frozen=True, slots=True)
class ClientFact:
    id: UUID
    code: str
    name: str
    email: str | None


@dataclass(frozen=True, slots=True)
class ProductFact:
    id: UUID
    code: str
    name: str


@dataclass(frozen=True, slots=True)
class CountyFact:
    id: UUID
    state: str
    name: str


@dataclass(frozen=True, slots=True)
class Alias:
    id: UUID
    target: UUID
    learned_from: UUID | None


@dataclass(frozen=True, slots=True)
class Aliases:
    addresses: Mapping[str, Alias]
    products: Mapping[str, Alias]
    counties: Mapping[str, Alias]


NO_ALIASES = Aliases({}, {}, {})


@dataclass(frozen=True, slots=True)
class Learned:
    id: UUID
    kind: str
    client_id: UUID | None
    text: str
    target: UUID
    learned_from: UUID | None


@dataclass(frozen=True, slots=True)
class Mail:
    from_address: str
    from_name: str | None
    subject: str
    text: str
    reply: bool = field(init=False)
    chain: tuple[Forward, ...] = field(init=False)

    def __post_init__(self) -> None:
        reply = REPLY.match(self.subject) is not None
        object.__setattr__(self, "reply", reply)
        object.__setattr__(self, "chain", forwards(self.text.split("\n"), reply=reply))


@dataclass(frozen=True, slots=True)
class Where:
    document: str
    page: int | None
    box: tuple[float, float, float, float] | None
    line: int | None


@dataclass(frozen=True, slots=True)
class Source:
    document: str
    kind: Literal["email", "file"]
    lines: tuple[str, ...]
    wheres: tuple[Where, ...]
    scanned: bool


@dataclass(frozen=True, slots=True)
class Found:
    value: object
    where: Where
    quote: str
    sure: bool = True


@dataclass(frozen=True, slots=True)
class Instruction:
    text: str
    where: Where | None
    stages: tuple[str, ...] = ()
    quote: str = ""


@dataclass(frozen=True, slots=True)
class Read:
    fields: dict[str, Found]
    instructions: tuple[Instruction, ...]
    former_names: tuple[str, ...]
    scanned: bool = False
    said: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True, slots=True)
class Address:
    street: str
    city: str | None
    state: str | None
    zip: str | None
    line: str
    index: int


@dataclass(frozen=True, slots=True)
class Pair:
    key: str
    value: str
    index: int
    last: bool


@dataclass(frozen=True, slots=True)
class Forward:
    start: int
    end: int
    address: str
    name: str | None
    subject: str
    date: str


def _folded(lines: Sequence[str], at: int, previous: str) -> bool:
    if LABEL_LIKE.match(lines[at].strip()):
        return False
    following = lines[at + 1].strip() if at + 1 < len(lines) else ""
    return HEADER.match(following) is not None or previous.rstrip().endswith((",", "<"))


def _block(lines: Sequence[str], start: int, first: int, *, unmarked: bool) -> Forward | None:
    fields: dict[str, str] = {}
    last = ""
    end = first
    while end < len(lines) and lines[end].strip():
        if end - first >= MAX_HEADERS:
            return None
        line = lines[end].strip()
        header = HEADER.match(line)
        if header:
            last = header.group(1).lower()
            fields.setdefault(last, header.group(2).strip()[:MAX_LINE])
        elif not last:
            return None
        elif _folded(lines, end, fields[last]):
            fields[last] = f"{fields[last]} {line}"[:MAX_LINE]
        else:
            break
        end += 1
    found = SENDER.search(fields.get("from", ""))
    if not found:
        return None
    if unmarked and not ("subject" in fields and ("sent" in fields or "date" in fields)):
        return None
    name = NAME_TAIL.sub("", fields["from"][: found.start()]).strip(" \"'*")[:MAX_NAME]
    return Forward(
        start,
        end + 1 if end < len(lines) and not lines[end].strip() else end,
        found.group().lower()[:MAX_ADDRESS],
        name or None,
        fields.get("subject", ""),
        fields.get("date") or fields.get("sent", ""),
    )


def _marked(lines: Sequence[str], start: int) -> Forward | None:
    first = start + 1
    while first < min(start + 3, len(lines)) and not lines[first].strip():
        first += 1
    return _block(lines, start, first, unmarked=False)


def _unmarked(lines: Sequence[str], at: int) -> Forward | None:
    header = HEADER.match(lines[at].strip())
    if not header or header.group(1).lower() != "from" or (at and lines[at - 1].strip()):
        return None
    return _block(lines, at, at, unmarked=True)


def forwards(lines: Sequence[str], *, reply: bool = False) -> tuple[Forward, ...]:
    found: list[Forward] = []
    index = 0
    while index < len(lines):
        line = lines[index].strip()
        block = None
        if FORWARD.match(line):
            block = None if reply and not GMAIL.match(line) else _marked(lines, index)
        elif not reply:
            block = _unmarked(lines, index)
        if block:
            found.append(block)
        index = block.end if block else index + 1
    return tuple(found)


def senders(mail: Mail) -> tuple[tuple[str, str | None], ...]:
    found = [(f.address, f.name) for f in reversed(mail.chain)]
    if mail.from_address:
        found.append((mail.from_address, mail.from_name))
    return tuple(found)


def _quote(lines: Sequence[str], at: int, reply: bool) -> bool:
    line = lines[at].strip()
    if QUOTED.match(line):
        return True
    if not reply:
        return False
    return (FORWARD.match(line) is not None and not GMAIL.match(line)) or (
        _unmarked(lines, at) is not None
    )


def email_source(mail: Mail) -> Source:
    lines: list[str] = [f"Subject: {mail.subject}"] if mail.subject.strip() else []
    wheres: list[Where] = [Where("email", None, None, None)] if lines else []
    text = mail.text.split("\n")
    blocks = mail.chain
    inside = {n for b in blocks for n in range(b.start, b.end)}
    body = blocks[-1].end if blocks else 0
    for run in (range(body, len(text)), range(body)):
        for number in run:
            if number in inside:
                continue
            if _quote(text, number, mail.reply):
                break
            line = text[number].strip()
            if line:
                lines.append(line[:MAX_LINE])
                wheres.append(Where("email", None, None, number))
    return Source("email", "email", tuple(lines), tuple(wheres), scanned=False)


def _given(text: str) -> bool:
    return text.strip(" .:-").lower() not in BLANK


def _key(match: re.Match[str]) -> str:
    return next(key for key in LABELS if match.group(key))


def _bare(match: re.Match[str], line: str, before: str, after: str) -> bool:
    if match.start() == 0:
        return True
    if not (before and after and line[match.start()].isupper()):
        return False
    key = _key(match)
    if key == "state":
        return after[:2] in STATES and not after[2:3].isalnum()
    if key == "zip":
        return re.match(r"\d{5}\b", after) is not None
    return key in STRONG and not match.group(0).lower().startswith("owner")


def pairs(lines: list[str], loose: bool) -> list[Pair]:
    found: list[Pair] = []
    for index, line in enumerate(lines):
        kept: list[re.Match[str]] = []
        for match in LABEL.finditer(line):
            before = line[kept[-1].end() if kept else 0 : match.start()].strip(" ,;")
            after = line[match.end() :].strip()
            if match.group("colon") or (loose and _bare(match, line, before, after)):
                kept.append(match)
        for at, match in enumerate(kept):
            end = kept[at + 1].start() if at + 1 < len(kept) else len(line)
            value = line[match.end() : end].strip(" ,;")
            found.append(Pair(_key(match), value, index, end == len(line)))
    return found


def _starts_label(line: str) -> bool:
    found = LABEL.match(line)
    return found is not None and (bool(found.group("colon")) or _key(found) in STRONG)


def _heading(line: str) -> bool:
    return (
        len(line) <= MAX_HEADING
        and not any(c.isdigit() for c in line)
        and (line.isupper() or line.endswith(":"))
    )


def _domain(address: str) -> str:
    return address.rsplit("@", maxsplit=1)[-1].lower() if "@" in address else ""


@dataclass(frozen=True, slots=True)
class ClientMatch:
    id: UUID
    shown: str
    via: str
    alias: UUID | None = None


def client_of(sender: str, clients: list[ClientFact]) -> UUID | None:
    exact = [c for c in clients if c.email and c.email.lower() == sender]
    if len(exact) == 1:
        return exact[0].id
    domain = _domain(sender)
    if not domain or domain in PUBLIC_DOMAINS:
        return None
    same = {c.id for c in clients if c.email and _domain(c.email) == domain}
    return next(iter(same)) if len(same) == 1 else None


def sender_is_client(mail: Mail, clients: list[ClientFact]) -> bool:
    return bool(mail.from_address) and client_of(mail.from_address.lower(), clients) is not None


def normal(text: str) -> str:
    return " ".join(text.split()).casefold()


def match_client(
    mail: Mail, clients: list[ClientFact], aliases: Aliases = NO_ALIASES
) -> ClientMatch | None:
    found_senders = senders(mail)
    for position, (address, name) in enumerate(found_senders):
        sender = address.lower()
        outer = bool(mail.from_address) and position == len(found_senders) - 1
        found = client_of(sender, clients)
        alias = None if found else aliases.addresses.get(normal(sender))
        if alias:
            found = alias.target
        if found is not None:
            who = f"{name} <{sender}>" if name else sender
            via = alias.id if alias else None
            if outer:
                return ClientMatch(found, f"From: {who}", "sender", via)
            return ClientMatch(found, f"Forwarded from: {who}", "forward", via)
    return None


def find_file_number(lines: list[str]) -> tuple[str, int] | None:
    for index, line in enumerate(lines):
        for found in FILE_NUMBER.finditer(line):
            value = found.group(1).strip(".-_/")
            if any(character.isdigit() for character in value):
                return value[:60], index
    return None


def find_tier(lines: list[str]) -> tuple[str, int] | None:
    for pattern, tier in ((RUSH, "rush"), (PRIORITY, "priority")):
        for index, line in enumerate(lines):
            if pattern.search(line):
                return tier, index
    return None


def _mentions(line: str, product: ProductFact) -> bool:
    name = re.escape(product.name.strip())
    if name and re.search(rf"(?<!\w){name}(?!\w)", line, re.IGNORECASE):
        return True
    return re.search(rf"(?<![\w-]){re.escape(product.code)}(?![\w-])", line) is not None


def said_product(lines: list[str], ticked: Sequence[int] = ()) -> list[tuple[str, int]]:
    labels = [PRODUCT_LABEL.match(line) for line in lines]
    found = [
        (line[m.end() :], at) for at, (line, m) in enumerate(zip(lines, labels, strict=True)) if m
    ]
    found += [(lines[at], at) for at in ticked if not labels[at]]
    cut = [(text.strip(" ,.;:")[:MAX_VALUE], index) for text, index in found]
    return [(text, index) for text, index in cut if text]


def find_product(
    lines: list[str],
    products: list[ProductFact],
    ticked: Sequence[int] = (),
    aliases: Aliases = NO_ALIASES,
) -> tuple[UUID, int] | None:
    for text, index in said_product(lines, ticked):
        if alias := aliases.products.get(normal(text)):
            return alias.target, index
    ordered = sorted(products, key=lambda p: (-len(p.name), p.code))
    labelled = [index for index, line in enumerate(lines) if PRODUCT_LABEL.match(line)]
    subject: list[int] = [0] if lines and lines[0].startswith("Subject:") else []
    for group in (labelled, ticked, subject, range(len(lines))):
        for index in group:
            scanned = STREET.sub(" ", lines[index])
            scanned = re.sub(r",?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?\b", " ", scanned)
            for product in ordered:
                if _mentions(scanned, product):
                    return product.id, index
    return None


def _place(text: str) -> tuple[str, str, str | None] | None:
    found = PLACE.match(text)
    if found is None or found.group(2) not in STATES:
        return None
    city = found.group(1).strip(" ,.-")
    if not city or re.match(r"city\b", city, re.IGNORECASE):
        return None
    return city, found.group(2), found.group(3)


def _tidy(street: str) -> str:
    return re.sub(r"\s+", " ", street).strip(" ,.")


def _address_at(lines: list[str], index: int) -> Address | None:
    line = lines[index]
    found = STREET.search(line)
    if found is None:
        return None
    place = _place(line[found.end() :])
    shown = line
    if place is None and index + 1 < len(lines):
        place = _place(lines[index + 1])
        if place is not None:
            shown = f"{line} / {lines[index + 1]}"
    street = _tidy(found.group(1))
    if place is None:
        return Address(street, None, None, None, shown, index)
    return Address(street, place[0], place[1], place[2], shown, index)


def find_address(lines: list[str]) -> Address | None:
    found = [a for i in range(len(lines)) if (a := _address_at(lines, i)) is not None]
    if not found:
        return None
    labelled = [a for a in found if ADDRESS_LABEL.match(a.line) or a.line.startswith("Subject:")]
    whole = [a for a in labelled if a.state] or [a for a in found if a.state]
    return (whole or labelled or found)[0]


def _one_line(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def _name(text: str) -> str:
    return _one_line(text).strip(" ,.")[:MAX_NAME]


def find_names(held: list[Pair], key: str) -> tuple[tuple[str, ...], int] | None:
    for pair in held:
        if pair.key != key:
            continue
        names = [_name(FORMER.split(name, maxsplit=1)[0]) for name in SPLIT_NAMES.split(pair.value)]
        kept = tuple(n for n in names if _given(n) and any(c.isalpha() for c in n))[:MAX_NAMES]
        if kept:
            return kept, pair.index
    return None


def _before_label(text: str) -> str:
    found = LABEL.search(text)
    return text[: found.start()] if found else text


def find_former(lines: list[str], held: list[Pair]) -> tuple[str, ...]:
    found = [m.group(2) for line in lines for m in ALSO.finditer(line)]
    found += [
        name for pair in held if pair.key == "former" for name in SPLIT_NAMES.split(pair.value)
    ]
    kept: list[str] = []
    for raw in found:
        name = _name(_before_label(raw))
        if (
            _given(name)
            and any(c.isalpha() for c in name)
            and name.lower() not in map(str.lower, kept)
        ):
            kept.append(name)
    return tuple(kept[:MAX_NAMES])


def find_value(held: list[Pair], key: str) -> tuple[str, int] | None:
    for pair in held:
        if pair.key == key and _given(pair.value):
            return pair.value[:MAX_VALUE], pair.index
    return None


def find_parcel(held: list[Pair]) -> tuple[str, int] | None:
    for pair in held:
        value = (
            re.split(r"[,(]", _before_label(pair.value))[0].strip(" ;")
            if pair.key == "parcel"
            else ""
        )
        if any(c.isdigit() for c in value):
            return value[:MAX_PARCEL], pair.index
    return None


def find_legal(lines: list[str], held: list[Pair]) -> tuple[str, int] | None:
    for pair in held:
        if pair.key != "legal" or (pair.value and not _given(pair.value)):
            continue
        parts = [pair.value] if pair.value else []
        if pair.last:
            for line in lines[pair.index + 1 :]:
                if _heading(line) or _starts_label(line) or INSTRUCTIONS.match(line):
                    break
                parts.append(line)
        text = " ".join(parts)[:MAX_LEGAL].strip()
        if _given(text):
            return text, pair.index if pair.value else pair.index + 1
    return None


def _item(text: str) -> str:
    found = BULLET.match(text.strip())
    return (found.group(1) if found else text).strip()


def find_instructions(lines: list[str], loose: bool) -> list[tuple[str, int]]:
    if not loose:
        found = [
            (_item(m.group(1)), index)
            for index, line in enumerate(lines)
            if (m := EMAIL_INSTRUCTION.match(line))
        ]
        return [
            (text[:MAX_ITEM], index)
            for text, index in found
            if _given(text) and not POINTER.match(text)
        ][:MAX_ITEMS]
    items: list[tuple[str, int]] = []
    under = False
    for index, line in enumerate(lines):
        header = INSTRUCTIONS.match(line)
        if header:
            under = True
            if header.group(1) and _given(_item(header.group(1))):
                items.append((_item(header.group(1)), index))
            continue
        bullet = BULLET.match(line)
        if not under or not _given(line) or _starts_label(line) or (_heading(line) and not bullet):
            under = False
        elif bullet or not items:
            items.append((_one_line(bullet.group(1) if bullet else line), index))
        elif line.strip()[0].islower():
            items[-1] = (_one_line(f"{items[-1][0]} {line}"), items[-1][1])
        else:
            under = False
    return [
        (text[:MAX_ITEM], index)
        for text, index in items
        if _given(text) and not POINTER.match(text)
    ][:MAX_ITEMS]


def _ticked(line: str) -> str:
    marks = list(BOX.finditer(line))
    if not any(m.group(0) != "X" for m in marks):
        return line
    after = not line[marks[-1].end() :].strip()
    chosen = [
        line[marks[at - 1].end() if at else 0 : m.start()]
        if after
        else line[m.end() : marks[at + 1].start() if at + 1 < len(marks) else len(line)]
        for at, m in enumerate(marks)
        if not EMPTY_BOX.fullmatch(m.group(0))
    ]
    return " ".join(chosen)


def said_county(lines: list[str], held: list[Pair]) -> list[tuple[str, int]]:
    named = [(pair.value, pair.index) for pair in held if pair.key == "county"]
    named += [
        (found.group(1), index)
        for index, line in enumerate(lines)
        for pattern in (COUNTY_BEFORE, COUNTY_AFTER)
        for found in pattern.finditer(line)
    ]
    return named


def find_county(
    lines: list[str],
    counties: list[CountyFact],
    state: str | None,
    held: list[Pair],
    aliases: Aliases = NO_ALIASES,
) -> tuple[UUID, int] | None:
    named = said_county(lines, held)
    for name, index in named:
        alias = aliases.counties.get(normal(name))
        if alias and any(
            c.id == alias.target and (state is None or c.state == state) for c in counties
        ):
            return alias.target, index
    for name, index in named:
        if found := county_named(name, counties, state):
            return found, index
    return None


def county_named(name: str, counties: list[CountyFact], state: str | None) -> UUID | None:
    words = name.lower().split()[:4]
    for start in range(len(words)):
        for end in range(len(words), start, -1):
            wanted = " ".join(words[start:end])
            matching = [c for c in counties if c.name.lower().removesuffix(" county") == wanted]
            chosen = [c for c in matching if c.state == state] if state else matching
            if len(chosen) == 1:
                return chosen[0].id
    return None


def _stated(name: str, value: str) -> str | None:
    if name == "state":
        return value.upper() if value.upper() in STATES else None
    if name == "zip":
        return value if re.fullmatch(r"\d{5}(-\d{4})?", value) else None
    return value if value and len(value) <= MAX_CITY else None


def find_place(
    lines: list[str], address: Address | None, held: list[Pair]
) -> dict[str, tuple[str, int]]:
    found: dict[str, tuple[str, int]] = {}
    if address is not None:
        found["street"] = (address.street[:200], address.index)
        for name, value in (("city", address.city), ("state", address.state), ("zip", address.zip)):
            if value:
                found[name] = (value, address.index)
    for pair in held:
        value = _stated(pair.key, pair.value.strip(" ,.")) if pair.key in PLACES else None
        if value and pair.key not in found:
            found[pair.key] = (value, pair.index)
    return found


def read_source(
    source: Source,
    mail: Mail,
    clients: list[ClientFact],
    products: list[ProductFact],
    counties: list[CountyFact],
    aliases: Aliases = NO_ALIASES,
) -> Read:
    lines = list(source.lines)
    loose = source.kind == "file"
    held = pairs(lines, loose)
    chosen = [_ticked(line) for line in lines] if loose else lines
    address = find_address(lines)
    place = find_place(lines, address, held)
    state = place["state"][0] if "state" in place else None
    ticked = [at for at, line in enumerate(lines) if chosen[at] != line]
    hits: dict[str, tuple[object, int] | None] = {
        "client_file_number": find_file_number(lines),
        "product_id": find_product(chosen, products, ticked, aliases),
        "tier": find_tier(chosen),
        **{f"property_{name}": hit for name, hit in place.items()},
        "county_id": find_county(lines, counties, state, held, aliases),
        "buyers": find_names(held, "buyers"),
        "sellers": find_names(held, "sellers"),
        "parcel_number": find_parcel(held),
        "legal_description": find_legal(lines, held),
        "lender": find_value(held, "lender"),
    }
    fields = {
        name: Found(
            hit[0],
            source.wheres[hit[1]],
            address.line if address and hit[1] == address.index else lines[hit[1]],
        )
        for name, hit in hits.items()
        if hit is not None
    }
    client = match_client(mail, clients, aliases) if source.kind == "email" else None
    if client is not None:
        fields["client_id"] = Found(
            client.id, Where(source.document, None, None, None), client.shown
        )
    return Read(
        fields,
        tuple(
            Instruction(text, source.wheres[index], quote=lines[index])
            for text, index in find_instructions(lines, loose)
        ),
        find_former(lines, held),
        source.scanned,
        (
            *(("product", text) for text, _ in said_product(chosen, ticked)),
            *(("county", text) for text, _ in said_county(lines, held)),
        ),
    )


def aliases(
    learned: Sequence[Learned],
    mail: Mail,
    clients: list[ClientFact],
    products: list[ProductFact],
    counties: list[CountyFact],
    client: UUID | None = None,
) -> Aliases:
    targets = {
        "client_address": {c.id for c in clients},
        "product": {p.id for p in products},
        "county": {c.id for c in counties},
    }
    kept = [row for row in learned if row.target in targets.get(row.kind, ())]
    addresses = {
        row.text: Alias(row.id, row.target, row.learned_from)
        for row in kept
        if row.kind == "client_address"
    }
    if client is None:
        found = match_client(mail, clients, Aliases(addresses, {}, {}))
        client = found.id if found else None

    def overlaid(kind: str) -> dict[str, Alias]:
        rows = [row for row in kept if row.kind == kind]
        return {
            row.text: Alias(row.id, row.target, row.learned_from)
            for own in (False, True)
            for row in rows
            if (row.client_id is not None) == own and (not own or row.client_id == client)
        }

    return Aliases(addresses, overlaid("product"), overlaid("county"))
