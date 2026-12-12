import re
from bisect import bisect_right
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from itertools import accumulate
from uuid import UUID

from titlecrm.modules.intake.rules.finders import Found, Instruction, Read, Where

REQUIRED = ("client_id", "product_id", "property_street", "property_city", "property_state")
EXPECTED = (*REQUIRED, "parcel_number")
FIELDS = (
    "client_id",
    "client_file_number",
    "product_id",
    "tier",
    "property_street",
    "property_city",
    "property_state",
    "property_zip",
    "county_id",
    "buyers",
    "sellers",
    "parcel_number",
    "legal_description",
    "lender",
)
EMPTY: dict[str, object] = {"tier": "standard", "buyers": (), "sellers": ()}
READING_STATES = (
    "read",
    "unsure",
    "conflict",
    "missing",
    "unreadable",
    "confirmed",
    "chosen",
    "typed",
    "left_for_searcher",
)
PROBLEMS = frozenset({"conflict", "unsure", "missing", "unreadable"})
COMPARED = (
    "client_file_number",
    "product_id",
    "tier",
    "property_street",
    "property_city",
    "property_state",
    "property_zip",
    "county_id",
    "parcel_number",
    "buyers",
    "sellers",
    "instructions",
)
NOTE = 2000
NOTHING = Read({}, (), ())


@dataclass(frozen=True, slots=True)
class Merged:
    values: dict[str, object]
    readings: dict[str, dict[str, object]]
    instructions: list[dict[str, object]]
    former_names: list[str]
    form: str | None
    disagreed: tuple[str, ...] = ()


def missing(held: dict[str, object]) -> list[str]:
    return [name for name in REQUIRED if not held.get(name)]


def _flat(value: str | None) -> str:
    return re.sub(r"[^a-z0-9]+", " ", (value or "").lower()).strip()


def same_text(left: str | None, right: str | None) -> bool:
    return bool(_flat(left)) and _flat(left) == _flat(right)


def to_check(readings: Mapping[str, Mapping[str, object]]) -> list[str]:
    return [name for name, reading in readings.items() if reading.get("state") in PROBLEMS]


def ready(readings: Mapping[str, Mapping[str, object]]) -> bool:
    return not to_check(readings)


def plain(value: object) -> object:
    if isinstance(value, UUID):
        return str(value)
    if isinstance(value, tuple):
        return list(value)
    return value


def _squeezed(text: str) -> str:
    return re.sub(r"\s+", "", text).casefold()


def check(
    found: Found, page_lines: tuple[str, ...] | None, page_wheres: tuple[Where, ...] | None
) -> Found:
    page = replace(found.where, box=None, line=None)
    if page_lines is None or page_wheres is None:
        return replace(found, where=page)
    flat = [_squeezed(line) for line in page_lines]
    wanted = _squeezed(found.quote)
    at = "".join(flat).find(wanted) if wanted else -1
    if at < 0:
        return replace(found, where=page, sure=False)
    return replace(
        found, where=page_wheres[bisect_right(list(accumulate(map(len, flat))), at)], sure=True
    )


def _names(names: tuple[object, ...]) -> list[str]:
    return sorted(" ".join(sorted(_flat(str(name)).split())) for name in names)


def _same(left: object, right: object) -> bool:
    if isinstance(left, tuple) and isinstance(right, tuple):
        return _names(left) == _names(right)
    if isinstance(left, str) and isinstance(right, str):
        return same_text(left, right)
    return left == right


def _source(where: Where, quote: str) -> dict[str, object]:
    return {
        "document": where.document,
        "page": where.page,
        "box": list(where.box) if where.box else None,
        "line": where.line,
        "quote": quote,
    }


def _option(found: Found, origin: str) -> dict[str, object]:
    return {
        "value": plain(found.value),
        "from": origin,
        "source": _source(found.where, found.quote),
    }


def _reading(
    state: str, found: Found | None, options: list[dict[str, object]], by: str
) -> dict[str, object]:
    return {
        "state": state,
        "source": _source(found.where, found.quote) if found else None,
        "options": options,
        "by": by,
    }


def _fold(
    reads: dict[str, Read], claude: Read | None
) -> tuple[dict[str, Read], set[tuple[str, str]], list[str]]:
    folded = dict(reads)
    claimed: set[tuple[str, str]] = set()
    disagreed: list[str] = []
    for name, found in (claude.fields if claude else dict[str, Found]()).items():
        document = found.where.document
        held = folded.get(document, NOTHING)
        ours = held.fields.get(name)
        differs = ours is not None and not _same(ours.value, found.value)
        if differs and name not in disagreed:
            disagreed.append(name)
        if ours is None or (found.sure and differs):
            folded[document] = replace(held, fields={**held.fields, name: found})
            claimed.add((document, name))
    return folded, claimed, disagreed


def _instructions(
    form: Read, email: Read, claude: Read | None, has_form: bool
) -> list[dict[str, object]]:
    def shown(item: Instruction, only: bool) -> dict[str, object]:
        return {
            "text": item.text,
            "source": _source(item.where, item.quote or item.text) if item.where else None,
            "only_in_email": only,
            "stages": list(item.stages),
        }

    ours = [(item, False) for item in form.instructions] + [
        (item, has_form)
        for item in email.instructions
        if not any(same_text(item.text, mine.text) for mine in form.instructions)
    ]
    theirs = [
        (item, has_form and item.where is not None and item.where.document == "email")
        for item in (claude.instructions if claude else ())
    ]
    return [shown(item, only) for item, only in theirs] + [
        shown(item, only)
        for item, only in ours
        if not any(same_text(item.text, mine.text) for mine, _ in theirs)
    ]


def merge(
    email: Read,
    files: dict[str, Read],
    corrected: frozenset[str],
    previous: Mapping[str, dict[str, object]],
    claude: Read | None = None,
) -> Merged:
    reads, claimed, disagreed = _fold({"email": email, **files}, claude)
    email = reads.pop("email")
    form = max(
        (document for document, read in reads.items() if read.fields or read.scanned),
        key=lambda document: len(reads[document].fields),
        default=None,
    )
    first = reads[form] if form else NOTHING
    others = [read for document, read in reads.items() if document != form]

    def by(found: Found, name: str) -> str:
        return "claude" if (found.where.document, name) in claimed else "rules"

    def field(name: str) -> tuple[dict[str, object] | None, object]:
        mine, theirs = first.fields.get(name), email.fields.get(name)
        if mine and theirs and not _same(mine.value, theirs.value):
            options = [_option(mine, "form"), _option(theirs, "email")]
            return _reading("conflict", mine, options, by(mine, name)), EMPTY.get(name)
        chosen = mine or theirs
        if chosen:
            state = "read" if chosen.sure else "unsure"
            return _reading(state, chosen, [], by(chosen, name)), chosen.value
        if name not in (EXPECTED if form else REQUIRED):
            return None, EMPTY.get(name)
        hint = next((read.fields[name] for read in others if name in read.fields), None)
        if hint:
            return _reading("missing", None, [_option(hint, "other")], by(hint, name)), EMPTY.get(
                name
            )
        return _reading("unreadable" if first.scanned else "missing", None, [], "rules"), EMPTY.get(
            name
        )

    values: dict[str, object] = {}
    readings: dict[str, dict[str, object]] = {}
    for name in FIELDS:
        if name in corrected:
            if name in previous:
                readings[name] = dict(previous[name])
            continue
        reading, values[name] = field(name)
        if reading is not None:
            readings[name] = reading
    former: list[str] = []
    for name in (
        *first.former_names,
        *email.former_names,
        *(claude.former_names if claude else ()),
    ):
        if not any(same_text(name, kept) for kept in former):
            former.append(name)
    return Merged(
        values,
        readings,
        _instructions(first, email, claude, form is not None),
        former,
        form,
        tuple(disagreed),
    )


def numbered(instructions: Sequence[str]) -> str | None:
    return "\n".join(f"{at}. {text}" for at, text in enumerate(instructions, 1))[:NOTE] or None


def _shown(value: object) -> str | None:
    if isinstance(value, tuple):
        return "; ".join(map(str, value)) or None
    return None if value is None else str(value)


def changes(
    draft: Mapping[str, object], order: Mapping[str, object]
) -> list[tuple[str, str | None, str | None]]:
    found: list[tuple[str, str | None, str | None]] = []
    for name in COMPARED:
        mine, theirs = draft.get(name), order.get(name)
        if isinstance(mine, list):
            mine = tuple[object, ...](mine)
        if isinstance(theirs, list):
            theirs = tuple[object, ...](theirs)
        if name == "instructions" and isinstance(mine, tuple):
            mine = numbered([str(text) for text in mine])
        if mine in (None, "", ()) or mine == theirs or _same(mine, theirs):
            continue
        found.append((name, _shown(theirs), _shown(mine)))
    return found
