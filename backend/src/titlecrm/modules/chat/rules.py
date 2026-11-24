import re
from collections.abc import Collection, Mapping
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum
from uuid import UUID

from titlecrm.core.dates import zone as zone_info
from titlecrm.core.refusal import Refusal, RefusalKind

BODY_MAX = 4000
TITLE_MAX = 60
GROUP_MAX = 200
EDIT_WINDOW = timedelta(minutes=15)
RATE = 20
REACTIONS = ("👍", "✅", "👀", "🙏")
PAGE = 50
CATCH_UP_PAGES = 3
ANNOUNCE = "announce"
DIRECT = "direct"
ORDER_NUMBER = re.compile(r"(?:#|\b(?=ORD-))([A-Z0-9][A-Z0-9-]*[A-Z0-9])", re.IGNORECASE | re.ASCII)
DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
HERE = re.compile(r"@here(?![^\W_])")


class Code(StrEnum):
    NOT_MEMBER = "chat.not_member"
    READ_ONLY = "chat.read_only"
    EDIT_WINDOW = "chat.edit_window"
    TOO_LONG = "chat.too_long"
    GROUP_FULL = "chat.group_full"
    ORDER_HIDDEN = "chat.order_hidden"
    ORDER_WORK = "chat.order_work"
    NO_GROUP_PERMISSION = "chat.no_group_permission"
    TOO_FAST = "chat.too_fast"
    DUPLICATE_MISMATCH = "chat.duplicate_mismatch"


WORDS: dict[Code, tuple[RefusalKind, str]] = {
    Code.NOT_MEMBER: (
        RefusalKind.FORBIDDEN,
        "You are not in this conversation. Ask someone in it to add you.",
    ),
    Code.READ_ONLY: (
        RefusalKind.FORBIDDEN,
        "Only people who make announcements can post here. Message them directly instead.",
    ),
    Code.EDIT_WINDOW: (
        RefusalKind.CONFLICT,
        "You can edit your own message for 15 minutes after sending it."
        " Send a new message instead.",
    ),
    Code.TOO_LONG: (
        RefusalKind.INVALID,
        f"A message is 1 to {BODY_MAX:,} characters. Shorten it, or send it in parts.",
    ),
    Code.GROUP_FULL: (
        RefusalKind.CONFLICT,
        f"A group holds at most {GROUP_MAX} people. Remove someone first, or start another group.",
    ),
    Code.ORDER_HIDDEN: (
        RefusalKind.FORBIDDEN,
        "This message names an order you cannot see."
        " Take the order number out, or ask its lead to post it.",
    ),
    Code.ORDER_WORK: (
        RefusalKind.FORBIDDEN,
        "Only people who work this order can post in its thread.",
    ),
    Code.NO_GROUP_PERMISSION: (
        RefusalKind.FORBIDDEN,
        "You need permission to make groups. Ask {lead} to make one for you.",
    ),
    Code.TOO_FAST: (
        RefusalKind.CONFLICT,
        "You are sending messages too fast. Wait a minute, then send again.",
    ),
    Code.DUPLICATE_MISMATCH: (
        RefusalKind.CONFLICT,
        "This message was already sent with different text."
        " Refresh the conversation, then send it again.",
    ),
}


def refusal(code: Code, lead: str = "your lead") -> Refusal:
    kind, detail = WORDS[code]
    return Refusal(kind, code, detail.replace("{lead}", lead))


@dataclass(frozen=True, slots=True)
class Post:
    member: bool
    kind: str
    announcer: bool


@dataclass(frozen=True, slots=True)
class Edit:
    author_id: UUID
    editor_id: UUID
    created_at: datetime
    removed: bool
    body: str
    orders_hidden: bool


@dataclass(frozen=True, slots=True)
class Sent:
    conversation_id: UUID
    body: str


def body_refusal(body: str, orders_hidden: bool) -> Refusal | None:
    text = body.strip()
    if not text or len(text) > BODY_MAX:
        return refusal(Code.TOO_LONG)
    return refusal(Code.ORDER_HIDDEN) if orders_hidden else None


def may_post(post: Post) -> Refusal | None:
    if not post.member:
        return refusal(Code.NOT_MEMBER)
    if post.kind == ANNOUNCE and not post.announcer:
        return refusal(Code.READ_ONLY)
    return None


def may_edit(edit: Edit, now: datetime) -> Refusal | None:
    if edit.author_id != edit.editor_id or edit.removed or now - edit.created_at > EDIT_WINDOW:
        return refusal(Code.EDIT_WINDOW)
    return body_refusal(edit.body, edit.orders_hidden)


def may_remove(author_id: UUID, who: UUID, kind: str) -> Refusal | None:
    return refusal(Code.NOT_MEMBER) if author_id != who and kind == DIRECT else None


def pair(a: UUID, b: UUID) -> tuple[UUID, UUID]:
    return (a, b) if a < b else (b, a)


def mentions(body: str, here: Collection[UUID], names: Mapping[UUID, str]) -> tuple[UUID, ...]:
    found: dict[UUID, None] = {}
    rest = body
    for who, name in sorted(names.items(), key=lambda item: -len(item[1])):
        pattern = re.compile(f"@{re.escape(name)}(?![^\\W_])")
        if pattern.search(rest):
            found[who] = None
            rest = pattern.sub(" ", rest)
    if HERE.search(rest):
        found.update(dict.fromkeys(here))
    return tuple(found)


def order_numbers(body: str) -> tuple[str, ...]:
    return tuple(dict.fromkeys(m.upper() for m in ORDER_NUMBER.findall(body)))


def too_fast(count_last_minute: int) -> bool:
    return count_last_minute >= RATE


def same_retry(existing: Sent, incoming: Sent) -> bool:
    return (
        existing.conversation_id == incoming.conversation_id
        and existing.body.strip() == incoming.body.strip()
    )


class Zone(StrEnum):
    IST = "Asia/Kolkata"
    ET = "America/New_York"


class State(StrEnum):
    IN = "in"
    WORKING = "working"
    BREAK = "break"
    LEAVE = "leave"
    OFF = "off"


@dataclass(frozen=True, slots=True)
class PresenceFacts:
    checked_in: datetime | None
    break_since: datetime | None
    stage: str | None
    order: str | None
    leave_until: date | None
    back: datetime | None


@dataclass(frozen=True, slots=True)
class PresenceView:
    state: State
    sentence: str


def _clock(at: datetime, zone: Zone) -> str:
    local = at.astimezone(zone_info(zone.value))
    return f"{local:%I:%M %p}".lstrip("0") + f" {zone.name}"


def _back(at: datetime, zone: Zone, now: datetime) -> str:
    tz = zone_info(zone.value)
    day = at.astimezone(tz).date()
    if day == now.astimezone(tz).date():
        return f"back at {_clock(at, zone)}"
    return f"back {DAYS[day.weekday()]} {day.day} {MONTHS[day.month - 1]} at {_clock(at, zone)}"


def presence(facts: PresenceFacts, zone: Zone, now: datetime) -> PresenceView:
    if facts.leave_until is not None:
        until = facts.leave_until
        return PresenceView(
            State.LEAVE,
            f"On leave until {DAYS[until.weekday()]} {until.day} {MONTHS[until.month - 1]}",
        )
    if facts.break_since is not None:
        return PresenceView(State.BREAK, f"On break since {_clock(facts.break_since, zone)}")
    if facts.stage is not None:
        sentence = (
            f"Working on {facts.order} · {facts.stage}" if facts.order else "Working on an order"
        )
        return PresenceView(State.WORKING, sentence)
    if facts.checked_in is not None:
        return PresenceView(State.IN, f"Checked in at {_clock(facts.checked_in, zone)}")
    if facts.back is not None:
        return PresenceView(State.OFF, f"Off shift · {_back(facts.back, zone, now)}")
    return PresenceView(State.OFF, "Off shift")
