from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

FULL = 10000
LINK_CHECK_EVERY = timedelta(days=1)
WINDOW_DAYS = 30
LINK_CHECK_GRACE = timedelta(hours=2)


def on_time_bps(delivered: int, late: int) -> int | None:
    if delivered <= 0:
        return None
    on_time = Decimal(max(delivered - late, 0) * FULL)
    return int((on_time / Decimal(delivered)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def meets_target(rate_bps: int | None, target_bps: int) -> bool | None:
    return None if rate_bps is None else rate_bps >= target_bps


def week_start(today: date) -> date:
    return today - timedelta(days=today.weekday())


def link_check_due(links: int, last_checked_at: datetime | None, now: datetime) -> bool:
    if links <= 0:
        return False
    if last_checked_at is None:
        return True
    return now >= last_checked_at + LINK_CHECK_EVERY + LINK_CHECK_GRACE
