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
