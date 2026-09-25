from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

WEEK = 0b1111111


def zone(name: str) -> ZoneInfo:
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise ValueError(f"unknown time zone {name!r}") from error


def local_date(at: datetime, tz: ZoneInfo) -> date:
    return _aware(at).astimezone(tz).date()


def start_of_day(on: date, tz: ZoneInfo) -> datetime:
    return datetime.combine(on, time(), tz).astimezone(UTC)


def add_days(at: datetime, days: int, tz: ZoneInfo) -> datetime:
    local = _aware(at).astimezone(tz)
    return datetime.combine(local.date() + timedelta(days=days), local.timetz()).astimezone(UTC)


def month_key(on: date) -> str:
    return f"{on.year:04d}-{on.month:02d}"


def _aware(at: datetime) -> datetime:
    if at.utcoffset() is None:
        raise ValueError(f"expected an aware datetime, got {at!r}")
    return at


def next_occurrence(after: datetime, at: time, days: int, tz: ZoneInfo) -> datetime:
    if not 0 < days <= WEEK:
        raise ValueError(f"days is a weekday mask from 1 to 127, got {days}")
    day = local_date(after, tz)
    while True:
        moment = datetime.combine(day, at, tz).astimezone(UTC)
        if days >> day.weekday() & 1 and moment > after:
            return moment
        day += timedelta(days=1)
