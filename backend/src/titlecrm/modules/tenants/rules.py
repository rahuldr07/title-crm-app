import unicodedata
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum

from titlecrm.core.dates import start_of_day, zone
from titlecrm.core.refusal import Refusal, RefusalKind

IDLE = timedelta(minutes=30)
ABSOLUTE = timedelta(hours=12)
TOUCH_EVERY = timedelta(minutes=1)
CHALLENGE_LIFETIME = timedelta(minutes=5)
ENROL_WINDOW = timedelta(days=2)
USAGE_ZONE = "UTC"
LAST_MONTH = 12
DEFAULT_RETENTION_DAYS = 90
MIN_RETENTION_DAYS = 30
MAX_RETENTION_DAYS = 3650
ERASE_BATCH = 1000
ERASE_ROUNDS = 200

EXPORT_KEPT = timedelta(days=7)
EXPORT_BYTES = 50 * 1024 * 1024
PENDING_MOST = 2
NOT_READY = "This export has no file yet. Download it once its status is done."
SKIPPED_TABLES = frozenset(
    {
        "account_links",
        "account_sessions",
        "chat_conversations",
        "chat_counters",
        "chat_member_state",
        "chat_members",
        "chat_mentions",
        "chat_message_orders",
        "chat_message_revisions",
        "chat_messages",
        "chat_reactions",
        "chat_settings",
        "company_exports",
        "company_keysets",
        "data_request_attachments",
        "known_devices",
        "login_challenges",
        "passkeys",
        "recovery_codes",
        "report_exports",
        "totp_credentials",
    }
)
CHAT_TABLES = frozenset(name for name in SKIPPED_TABLES if name.startswith("chat_"))
HIDDEN_TEXT_COLUMNS = frozenset({"password_hash", "code_hash", "email_code_hash"})
SEALED_SUFFIXES = ("_encrypted", "_lookup")


class ExportStatus(StrEnum):
    QUEUED = "queued"
    DONE = "done"
    FAILED = "failed"


def omitted(column: str, binary: bool) -> bool:
    return binary or column in HIDDEN_TEXT_COLUMNS


@dataclass(frozen=True, slots=True)
class TableReport:
    name: str
    rows: int
    omitted: tuple[str, ...]


def readme(company: str, slug: str, at: datetime, tables: list[TableReport]) -> str:
    sealed = sorted(
        f"{report.name}.{name}"
        for report in tables
        for name in report.omitted
        if name.endswith(SEALED_SUFFIXES)
    )
    lines = [
        f"Full export of {company} ({slug})",
        f"Made on {at.isoformat()}",
        "",
        "Each file holds the company's rows of one table as a JSON list of objects. Only this",
        "company's rows are included. Money is a decimal string, moments are ISO 8601 in UTC,",
        "and ids are UUIDs.",
        "",
        "Sealed pay fields",
        "-----------------",
        "The sealed pay fields (PAN, Aadhaar, UAN, ESIC number and bank account number) are",
        "OMITTED. They are never decrypted for this export and their encrypted values and",
        "lookup fingerprints are left out too. Pay columns that are not sealed (bank IFSC,",
        "account holder name, tax regime, CTC) are included. Omitted sealed columns:",
        *[f"  {name}" for name in sealed],
        "",
        "Other columns left out",
        "----------------------",
        "Password hashes, one-time code hashes and every binary column are left out. Tables",
        "that hold only sign-in secrets or the company's encryption keys are not exported:",
        *[f"  {name}" for name in sorted(SKIPPED_TABLES)],
        "",
        "Files",
        "-----",
        *[f"  data/{report.name}.json  {report.rows} rows" for report in tables],
    ]
    return "\n".join(lines) + "\n"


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


DELETION_REFUSALS = {
    "missing": (RefusalKind.NOT_FOUND, "tenants.not_found", "There is no such company."),
    "platform": (
        RefusalKind.CONFLICT,
        "tenants.platform_company",
        "The platform's own company cannot be deleted.",
    ),
    "not_suspended": (
        RefusalKind.CONFLICT,
        "tenants.not_suspended",
        "Suspend the company before marking it for deletion.",
    ),
    "already": (
        RefusalKind.CONFLICT,
        "tenants.deletion_already_marked",
        "This company is already marked for deletion.",
    ),
    "too_soon": (
        RefusalKind.CONFLICT,
        "tenants.retention_running",
        "The company's retention period has not ended yet.",
    ),
    "not_marked": (
        RefusalKind.CONFLICT,
        "tenants.deletion_not_marked",
        "Mark the company for deletion first.",
    ),
    "locked": (
        RefusalKind.CONFLICT,
        "tenants.deletion_confirmed",
        "Deletion is already confirmed and cannot be cancelled.",
    ),
    "not_downloaded": (
        RefusalKind.CONFLICT,
        "tenants.deletion_needs_download",
        "Download the export before confirming: deletion removes the stored copy too.",
    ),
    "no_export": (
        RefusalKind.CONFLICT,
        "tenants.deletion_needs_export",
        "Deletion needs a finished export made after the suspension and not yet expired.",
    ),
}
DELETION_GOOD = frozenset({"marked", "unmarked", "confirmed"})


def deletion_refusal(outcome: str) -> Refusal | None:
    if outcome in DELETION_GOOD:
        return None
    kind, code, detail = DELETION_REFUSALS[outcome]
    return Refusal(kind, code, detail)


def slug_refusal(given: str, actual: str) -> Refusal | None:
    if given == actual:
        return None
    return Refusal(
        RefusalKind.INVALID,
        "tenants.slug_mismatch",
        "Type the company's short name exactly to confirm.",
    )
