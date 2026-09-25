import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum

IDLE = timedelta(minutes=15)
ABSOLUTE = timedelta(hours=12)
TOUCH_EVERY = timedelta(minutes=1)
CHALLENGE_LIFETIME = timedelta(minutes=10)
MOST_SESSIONS = 5
FACTOR_FAILURES = 5
RECOVERY_CODES = 10
FREE_FAILURES = 5
FIRST_WAIT = timedelta(seconds=30)
LONGEST_WAIT = timedelta(minutes=60)
DOUBLINGS = 7
DISABLE_AT = 50
DEVICE_FAILURES = 5
MOST_DEVICES = 10
DEVICE_LIFETIME = timedelta(days=365)
INVITE_WINDOW = timedelta(days=14)
RESEND_GAP = timedelta(minutes=1)
LINKS_PER_HOUR = 5
LINKS_PER_DAY = 10


class LinkPurpose(StrEnum):
    INVITE = "invite"
    RESET = "reset"
    EMAIL_CHANGE = "email_change"
    RECOVERY = "recovery"


LIFETIMES = {
    LinkPurpose.INVITE: timedelta(hours=24),
    LinkPurpose.RESET: timedelta(minutes=30),
    LinkPurpose.EMAIL_CHANGE: timedelta(hours=24),
    LinkPurpose.RECOVERY: timedelta(hours=24),
}


@dataclass(frozen=True, slots=True)
class SessionState:
    last_seen_at: datetime
    expires_at: datetime


def ended(state: SessionState, now: datetime) -> bool:
    return now >= state.expires_at


def idle(state: SessionState, now: datetime) -> bool:
    return now - state.last_seen_at >= IDLE


def due_for_touch(state: SessionState, now: datetime) -> bool:
    return now - state.last_seen_at >= TOUCH_EVERY


@dataclass(frozen=True, slots=True)
class ChallengeState:
    expires_at: datetime
    used_at: datetime | None
    failures: int


def usable(state: ChallengeState, now: datetime) -> bool:
    return state.used_at is None and now < state.expires_at and state.failures < FACTOR_FAILURES


def wait_for(failures: int) -> timedelta:
    if failures < FREE_FAILURES:
        return timedelta(0)
    return min(FIRST_WAIT * 2 ** min(failures - FREE_FAILURES, DOUBLINGS), LONGEST_WAIT)


def password_disabled(failures: int) -> bool:
    return failures >= DISABLE_AT


def may_renew_invite(invited_at: datetime | None, now: datetime) -> bool:
    return invited_at is not None and now < invited_at + INVITE_WINDOW


def may_send(sent: Sequence[datetime], now: datetime) -> bool:
    hour = [at for at in sent if now - at < timedelta(hours=1)]
    return (
        len(sent) < LINKS_PER_DAY
        and len(hour) < LINKS_PER_HOUR
        and all(now - at >= RESEND_GAP for at in hour)
    )


def normal_email(raw: str) -> str:
    return unicodedata.normalize("NFC", raw).strip().casefold()
