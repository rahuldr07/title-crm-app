from dataclasses import dataclass
from datetime import datetime, timedelta

IDLE = timedelta(minutes=15)
ABSOLUTE = timedelta(hours=12)
TOUCH_EVERY = timedelta(minutes=1)
CHALLENGE_LIFETIME = timedelta(minutes=10)
MOST_SESSIONS = 5
FACTOR_FAILURES = 5
RECOVERY_CODES = 10


@dataclass(frozen=True, slots=True)
class SessionState:
    last_seen_at: datetime
    expires_at: datetime


def expired(state: SessionState, now: datetime) -> bool:
    return now >= state.expires_at or now - state.last_seen_at >= IDLE


def due_for_touch(state: SessionState, now: datetime) -> bool:
    return now - state.last_seen_at >= TOUCH_EVERY


@dataclass(frozen=True, slots=True)
class ChallengeState:
    expires_at: datetime
    used_at: datetime | None
    failures: int


def usable(state: ChallengeState, now: datetime) -> bool:
    return state.used_at is None and now < state.expires_at and state.failures < FACTOR_FAILURES
