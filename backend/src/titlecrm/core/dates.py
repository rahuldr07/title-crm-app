from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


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
