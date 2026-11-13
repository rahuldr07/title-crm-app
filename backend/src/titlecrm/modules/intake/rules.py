import re
from dataclasses import dataclass, field
from enum import StrEnum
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
LABELLED = re.compile(r"^([A-Za-z][A-Za-z ()/]{1,30}?)\s*[:#]\s*(.+)$")
BUYER_LABELS = frozenset(
    {
        "borrower",
        "borrowers",
        "borrower(s)",
        "borrower name",
        "borrower names",
        "buyer",
        "buyers",
        "buyer(s)",
        "buyer name",
        "purchaser",
        "purchasers",
        "purchaser(s)",
    }
)
SELLER_LABELS = frozenset(
    {
        "seller",
        "sellers",
        "seller(s)",
        "seller name",
        "owner",
        "owners",
        "owner(s)",
        "current owner",
        "current owners",
        "record owner",
        "record owners",
        "vested owner",
    }
)
SPLIT_NAMES = re.compile(r"\s+and\s+|\s*&\s*|\s*;\s*|\s+/\s+", re.IGNORECASE)
MAX_NAMES = 6
MAX_NAME = 200
MAX_LINE = 300
QUOTED = re.compile(r"^(?:>|On .{0,80} wrote:$|-{2,}\s*Original Message)", re.IGNORECASE)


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
class Mail:
    from_address: str
    from_name: str | None
    subject: str
    text: str


@dataclass(frozen=True, slots=True)
class Extraction:
    client_id: UUID | None = None
    client_file_number: str | None = None
    product_id: UUID | None = None
    tier: str = "standard"
    property_street: str | None = None
    property_city: str | None = None
    property_state: str | None = None
    property_zip: str | None = None
    county_id: UUID | None = None
    buyers: tuple[str, ...] = ()
    sellers: tuple[str, ...] = ()
    evidence: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class Address:
    street: str
    city: str | None
    state: str | None
    zip: str | None
    line: str


def lines_of(mail: Mail) -> list[str]:
    found = [f"Subject: {mail.subject}"] if mail.subject.strip() else []
    for raw in mail.text.split("\n"):
        line = raw.strip()
        if QUOTED.match(line):
            break
        if line:
            found.append(line[:MAX_LINE])
    return found


def _domain(address: str) -> str:
    return address.rsplit("@", maxsplit=1)[-1].lower() if "@" in address else ""


def match_client(mail: Mail, clients: list[ClientFact]) -> tuple[UUID, str] | None:
    sender = mail.from_address.lower()
    if not sender:
        return None
    shown = f"From: {mail.from_name} <{sender}>" if mail.from_name else f"From: {sender}"
    exact = [c for c in clients if c.email and c.email.lower() == sender]
    if len(exact) == 1:
        return exact[0].id, shown
    domain = _domain(sender)
    if not domain or domain in PUBLIC_DOMAINS:
        return None
    same = {c.id for c in clients if c.email and _domain(c.email) == domain}
    return (next(iter(same)), shown) if len(same) == 1 else None


def find_file_number(lines: list[str]) -> tuple[str, str] | None:
    for line in lines:
        for found in FILE_NUMBER.finditer(line):
            value = found.group(1).strip(".-_/")
            if any(character.isdigit() for character in value):
                return value[:60], line
    return None


def find_tier(lines: list[str]) -> tuple[str, str] | None:
    for pattern, tier in ((RUSH, "rush"), (PRIORITY, "priority")):
        for line in lines:
            if pattern.search(line):
                return tier, line
    return None


def _mentions(line: str, product: ProductFact) -> bool:
    name = re.escape(product.name.strip())
    if name and re.search(rf"(?<!\w){name}(?!\w)", line, re.IGNORECASE):
        return True
    return re.search(rf"(?<![\w-]){re.escape(product.code)}(?![\w-])", line) is not None


def find_product(lines: list[str], products: list[ProductFact]) -> tuple[UUID, str] | None:
    ordered = sorted(products, key=lambda p: (-len(p.name), p.code))
    labelled = [line for line in lines if PRODUCT_LABEL.match(line)]
    subject = [line for line in lines[:1] if line.startswith("Subject:")]
    for group in (labelled, subject, lines):
        for line in group:
            scanned = STREET.sub(" ", line)
            scanned = re.sub(r",?\s+[A-Z]{2}\s+\d{5}(?:-\d{4})?\b", " ", scanned)
            for product in ordered:
                if _mentions(scanned, product):
                    return product.id, line
    return None


def _place(text: str) -> tuple[str, str, str | None] | None:
    found = PLACE.match(text)
    if found is None or found.group(2) not in STATES:
        return None
    city = found.group(1).strip(" ,.-")
    return (city, found.group(2), found.group(3)) if city else None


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
        return Address(street, None, None, None, shown)
    return Address(street, place[0], place[1], place[2], shown)


def find_address(lines: list[str]) -> Address | None:
    found = [a for i in range(len(lines)) if (a := _address_at(lines, i)) is not None]
    if not found:
        return None
    labelled = [a for a in found if ADDRESS_LABEL.match(a.line) or a.line.startswith("Subject:")]
    whole = [a for a in labelled if a.state] or [a for a in found if a.state]
    return (whole or labelled or found)[0]


def _labelled(lines: list[str], labels: frozenset[str]) -> tuple[tuple[str, ...], str] | None:
    for line in lines:
        found = LABELLED.match(line)
        if found is None or found.group(1).strip().lower() not in labels:
            continue
        names = [
            re.sub(r"\s+", " ", name).strip(" ,.")[:MAX_NAME]
            for name in SPLIT_NAMES.split(found.group(2))
        ]
        kept = tuple(name for name in names if any(c.isalpha() for c in name))[:MAX_NAMES]
        if kept:
            return kept, line
    return None


def _labelled_value(lines: list[str], label: str) -> tuple[str, str] | None:
    for line in lines:
        found = LABELLED.match(line)
        if found is not None and found.group(1).strip().lower() == label:
            return found.group(2).strip(), line
    return None


def find_county(
    lines: list[str], counties: list[CountyFact], state: str | None
) -> tuple[UUID, str] | None:
    for line in lines:
        names = [m.group(1) for m in COUNTY_BEFORE.finditer(line)]
        names += [m.group(1) for m in COUNTY_AFTER.finditer(line)]
        for name in names:
            words = name.lower().split()
            for start in range(len(words)):
                wanted = " ".join(words[start:])
                matching = [c for c in counties if c.name.lower().removesuffix(" county") == wanted]
                in_state = [c for c in matching if c.state == state]
                chosen = in_state if state else matching
                if len(chosen) == 1:
                    return chosen[0].id, line
    return None


PLACE_LABELS = {"city": ("city",), "state": ("state",), "zip": ("zip", "zip code", "zipcode")}
MAX_CITY = 60


def _stated(name: str, value: str) -> str | None:
    if name == "state":
        return value.upper() if value.upper() in STATES else None
    if name == "zip":
        return value if re.fullmatch(r"\d{5}(-\d{4})?", value) else None
    return value if value and len(value) <= MAX_CITY else None


def find_place(lines: list[str], address: Address | None) -> dict[str, tuple[str, str]]:
    found: dict[str, tuple[str, str]] = {}
    if address is not None:
        found["street"] = (address.street[:200], address.line)
        for name, value in (("city", address.city), ("state", address.state), ("zip", address.zip)):
            if value:
                found[name] = (value, address.line)
    for name, labels in PLACE_LABELS.items():
        if name in found:
            continue
        for label in labels:
            given = _labelled_value(lines, label)
            value = _stated(name, given[0].strip(" ,.")) if given else None
            if given and value:
                found[name] = (value, given[1])
                break
    return found


def extract(
    mail: Mail,
    clients: list[ClientFact],
    products: list[ProductFact],
    counties: list[CountyFact],
) -> Extraction:
    lines = lines_of(mail)
    place = find_place(lines, find_address(lines))
    state = place["state"][0] if "state" in place else None
    client = match_client(mail, clients)
    number = find_file_number(lines)
    product = find_product(lines, products)
    tier = find_tier(lines)
    county = find_county(lines, counties, state)
    buyers = _labelled(lines, BUYER_LABELS)
    sellers = _labelled(lines, SELLER_LABELS)
    read = {
        "client_id": client,
        "client_file_number": number,
        "product_id": product,
        "tier": tier,
        "county_id": county,
        "buyers": buyers,
        "sellers": sellers,
        **{f"property_{name}": held for name, held in place.items()},
    }
    return Extraction(
        client_id=client[0] if client else None,
        client_file_number=number[0] if number else None,
        product_id=product[0] if product else None,
        tier=tier[0] if tier else "standard",
        property_street=place["street"][0] if "street" in place else None,
        property_city=place["city"][0] if "city" in place else None,
        property_state=state,
        property_zip=place["zip"][0] if "zip" in place else None,
        county_id=county[0] if county else None,
        buyers=buyers[0] if buyers else (),
        sellers=sellers[0] if sellers else (),
        evidence={name: held[1] for name, held in read.items() if held},
    )


REQUIRED = ("client_id", "product_id", "property_street", "property_city", "property_state")


def missing(held: dict[str, object]) -> list[str]:
    return [name for name in REQUIRED if not held.get(name)]


def same_text(left: str | None, right: str | None) -> bool:
    def flat(value: str | None) -> str:
        return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()

    return bool(flat(left)) and flat(left) == flat(right)
