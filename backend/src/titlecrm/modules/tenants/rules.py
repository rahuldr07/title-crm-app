import unicodedata
from dataclasses import dataclass
from datetime import date, datetime, timedelta

from titlecrm.core.dates import start_of_day, zone
from titlecrm.core.refusal import Refusal, RefusalKind

IDLE = timedelta(minutes=30)
ABSOLUTE = timedelta(hours=12)
TOUCH_EVERY = timedelta(minutes=1)
CHALLENGE_LIFETIME = timedelta(minutes=5)
ENROL_WINDOW = timedelta(days=2)
USAGE_ZONE = "UTC"
LAST_MONTH = 12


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


def seats_below_used(used: int, wanted: int) -> Refusal | None:
    if wanted >= used:
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "tenants.seats_below_used",
        f"{used} seats are in use; free some before lowering the limit to {wanted}.",
    )


def month_bounds(today: date, month: str | None) -> tuple[datetime, datetime, str]:
    if month is None:
        year, number = today.year, today.month
    else:
        year, number = int(month[:4]), int(month[5:])
    following = date(year + number // LAST_MONTH, number % LAST_MONTH + 1, 1)
    tz = zone(USAGE_ZONE)
    return (
        start_of_day(date(year, number, 1), tz),
        start_of_day(following, tz),
        f"{year:04d}-{number:02d}",
    )


def normal_email(raw: str) -> str:
    return unicodedata.normalize("NFC", raw).strip().casefold()
