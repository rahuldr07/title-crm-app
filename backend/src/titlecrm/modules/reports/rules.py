from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum

from titlecrm.core.refusal import Refusal, RefusalKind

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


class ReportKind(StrEnum):
    RECEIVED_DELIVERED = "received_delivered"
    TURNAROUND = "turnaround"
    PRODUCTIVITY = "productivity"
    QUALITY = "quality"
    REVENUE = "revenue"
    AGING = "aging"
    SLA_BREACHES = "sla_breaches"


class Grouping(StrEnum):
    CLIENT = "client"
    PRODUCT = "product"
    STAGE = "stage"
    STAFF = "staff"
    MONTH = "month"
    DAY = "day"
    BUCKET = "bucket"


class ExportFormat(StrEnum):
    CSV = "csv"
    XLSX = "xlsx"


class ExportStatus(StrEnum):
    QUEUED = "queued"
    DONE = "done"
    FAILED = "failed"


GROUPS: dict[ReportKind, tuple[Grouping, ...]] = {
    ReportKind.RECEIVED_DELIVERED: (Grouping.DAY,),
    ReportKind.TURNAROUND: (Grouping.CLIENT, Grouping.PRODUCT, Grouping.STAGE),
    ReportKind.PRODUCTIVITY: (Grouping.STAFF,),
    ReportKind.QUALITY: (Grouping.STAFF, Grouping.STAGE),
    ReportKind.REVENUE: (Grouping.CLIENT, Grouping.MONTH),
    ReportKind.AGING: (Grouping.BUCKET,),
    ReportKind.SLA_BREACHES: (Grouping.DAY,),
}
CAPABILITIES: dict[ReportKind, tuple[str, ...]] = {
    ReportKind.RECEIVED_DELIVERED: ("reports.view", "orders.view"),
    ReportKind.TURNAROUND: ("reports.view", "orders.view"),
    ReportKind.PRODUCTIVITY: ("reports.view", "orders.view"),
    ReportKind.QUALITY: ("reports.view", "orders.view", "quality.view"),
    ReportKind.REVENUE: ("reports.view", "orders.view", "pricing"),
    ReportKind.AGING: ("reports.view", "orders.view"),
    ReportKind.SLA_BREACHES: ("reports.view", "orders.view"),
}
STAGE_ORDER = ("search", "search_qc", "typing", "typing_qc", "rts")
MEDIA = {
    ExportFormat.CSV: "text/csv; charset=utf-8",
    ExportFormat.XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
}
PENDING_MOST = 5
REPORT_DAYS = 90
MAX_REPORT_DAYS = 366
EXPORT_BYTES = 5 * 1024 * 1024
EXPORT_KEPT = timedelta(days=7)
QUEUED_STALE = timedelta(minutes=15)
DOWNLOAD_NEEDS = frozenset({"pricing", "orders.view.all", "quality.view"})
BUCKETS: tuple[tuple[str, int | None], ...] = (
    ("under_1_day", 1),
    ("1_to_2_days", 2),
    ("2_to_3_days", 3),
    ("3_to_7_days", 7),
    ("over_7_days", None),
)
HOUR = Decimal(3600)
HOURS_STEP = Decimal("0.01")


def group_for(kind: ReportKind, wanted: Grouping | None) -> Grouping | Refusal:
    allowed = GROUPS[kind]
    if wanted is None:
        return allowed[0]
    if wanted not in allowed:
        names = ", ".join(group.value for group in allowed)
        return Refusal(RefusalKind.INVALID, "reports.bad_group", f"This report groups by {names}.")
    return wanted


def window_days(since: date | None, until: date | None, today: date) -> tuple[date, date] | Refusal:
    last = until if until is not None else today
    first = since if since is not None else last - timedelta(days=REPORT_DAYS - 1)
    if first > last:
        return Refusal(
            RefusalKind.INVALID, "reports.bad_window", "The window ends before it starts."
        )
    if (last - first).days + 1 > MAX_REPORT_DAYS:
        return Refusal(
            RefusalKind.INVALID,
            "reports.window_too_long",
            f"A report covers at most {MAX_REPORT_DAYS} days.",
        )
    return first, last


def bucket_of(age_days: int) -> str:
    for name, below in BUCKETS:
        if below is None or age_days < below:
            return name
    return BUCKETS[-1][0]


def hours(seconds: Decimal | int | float | None) -> str | None:
    if seconds is None:
        return None
    return str((Decimal(str(seconds)) / HOUR).quantize(HOURS_STEP, rounding=ROUND_HALF_UP))


def average(total: Decimal | int, count: int) -> str | None:
    if count <= 0:
        return None
    return str((Decimal(total) / Decimal(count)).quantize(HOURS_STEP, rounding=ROUND_HALF_UP))


def share_bps(part: int, whole: int) -> int | None:
    if whole <= 0:
        return None
    return int((Decimal(part * FULL) / Decimal(whole)).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def safe_cell(value: str) -> str:
    return f"'{value}" if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value
