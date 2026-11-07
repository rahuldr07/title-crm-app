import re
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum

CLOSED = ("won", "lost")
RESTING = ("won", "lost", "not_now")
EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


class Staleness(StrEnum):
    OK = "ok"
    WARN = "warn"
    BAD = "bad"


@dataclass(frozen=True, slots=True)
class Thresholds:
    warn_days: int = 14
    bad_days: int = 30


@dataclass(frozen=True, slots=True)
class Touch:
    status: str
    flagged: bool
    next_follow_up_on: date | None
    last_activity_at: datetime


def days_idle(last_activity_at: datetime, now: datetime) -> int:
    return max(0, (now - last_activity_at) // timedelta(days=1))


def staleness(status: str, idle: int, limits: Thresholds) -> Staleness:
    if status in RESTING:
        return Staleness.OK
    if idle >= limits.bad_days:
        return Staleness.BAD
    if idle >= limits.warn_days:
        return Staleness.WARN
    return Staleness.OK


def needs_follow_up(touch: Touch, today: date, now: datetime, limits: Thresholds) -> bool:
    if touch.status in CLOSED:
        return False
    stale = staleness(touch.status, days_idle(touch.last_activity_at, now), limits)
    due = touch.next_follow_up_on is not None and touch.next_follow_up_on <= today
    return touch.flagged or due or stale is not Staleness.OK


def valid_email(value: str) -> bool:
    return EMAIL.fullmatch(value) is not None


SHARED_WORDS = frozenset(
    {
        "the",
        "of",
        "and",
        "title",
        "titles",
        "abstract",
        "abstracting",
        "co",
        "company",
        "corp",
        "corporation",
        "inc",
        "llc",
        "llp",
        "ltd",
        "services",
        "service",
        "group",
        "agency",
    }
)
WORD_BREAK = re.compile(r"[^a-z0-9]+")
SHORTEST_NAME = 3
SHORTEST_PREFIX_WORD = 4


def all_words(text: str) -> list[str]:
    return [word for word in WORD_BREAK.split(text.lower()) if word]


def name_words(text: str) -> list[str]:
    return [word for word in all_words(text) if word not in SHARED_WORDS]


def same_company(typed: str, name: str) -> bool:
    if len(typed.strip()) < SHORTEST_NAME:
        return False
    mine, theirs = name_words(typed), name_words(name)
    if not mine or not theirs:
        return False
    if min(len("".join(mine)), len("".join(theirs))) < SHORTEST_NAME:
        return all_words(typed) == all_words(name)
    if mine == theirs:
        return True
    return len(mine) < len(theirs) and all(
        len(word) >= SHORTEST_PREFIX_WORD and word == theirs[index]
        for index, word in enumerate(mine)
    )
