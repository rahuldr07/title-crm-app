from dataclasses import dataclass
from datetime import date, datetime, timedelta
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request
from titlecrm.core.refusal import Refusal, RefusalKind

LOG_FLOOR_DAYS = 397
MOST_DAYS = 3650
BATCH = 1000
MOST_BATCHES = 100
STATUTORY_YEARS = 8
ERASED_NAME = "Erased person"
STILL_EMPLOYED = (
    "The person is still employed, so their record is needed to run the job and pay them."
)
STILL_ACTIVE = "The sign-in account is still active; disable it first, then ask again."
WORK_HISTORY_REASON = (
    "Work history and quality ratings stay on the orders they belong to; once the person's record"
    " is anonymised they no longer name anyone."
)
LOG_REASON = (
    f"Change and security logs are kept for at least {LOG_FLOOR_DAYS} days for the company's own"
    " protection."
)

CONTACT_DETAILS = "contact_details"
EMPLOYMENT_RECORD = "employment_record"
PAY_RECORDS = "pay_records"
SIGN_IN_ACCOUNT = "sign_in_account"
CHAT_MESSAGES = "chat_messages"
ATTENDANCE_RECORDS = "attendance_records"
WORK_HISTORY = "work_history_and_ratings"
CHANGE_AND_SECURITY_LOGS = "change_and_security_logs"


class Kind(StrEnum):
    SECURITY_EVENTS = "security_events"
    AUDIT_LOG = "audit_log"
    AUTH_EMAILS = "auth_emails"
    LOGIN_CHALLENGES = "login_challenges"
    ACCOUNT_LINKS = "account_links"
    NOTIFICATIONS = "notifications"
    INBOUND_EMAIL = "inbound_email"


class RequestKind(StrEnum):
    ACCESS = "access"
    CORRECTION = "correction"
    ERASURE = "erasure"


class RequestStatus(StrEnum):
    OPEN = "open"
    COMPLETED = "completed"
    REFUSED = "refused"
    CANCELLED = "cancelled"


class Decision(StrEnum):
    COMPLETE = "complete"
    REFUSE = "refuse"


@dataclass(frozen=True, slots=True)
class Policy:
    minimum_days: int
    default_days: int


ENFORCED = (
    Kind.LOGIN_CHALLENGES,
    Kind.ACCOUNT_LINKS,
    Kind.AUTH_EMAILS,
    Kind.SECURITY_EVENTS,
    Kind.AUDIT_LOG,
)

POLICIES: dict[Kind, Policy] = {
    Kind.SECURITY_EVENTS: Policy(LOG_FLOOR_DAYS, LOG_FLOOR_DAYS),
    Kind.AUDIT_LOG: Policy(LOG_FLOOR_DAYS, LOG_FLOOR_DAYS),
    Kind.AUTH_EMAILS: Policy(30, 90),
    Kind.LOGIN_CHALLENGES: Policy(1, 7),
    Kind.ACCOUNT_LINKS: Policy(7, 30),
    Kind.NOTIFICATIONS: Policy(30, 180),
    Kind.INBOUND_EMAIL: Policy(30, 365),
}


def keep_days(kind: Kind, chosen: int | None) -> int:
    return POLICIES[kind].default_days if chosen is None else chosen


def keep_refusal(kind: Kind, days: int) -> Refusal | None:
    floor = POLICIES[kind].minimum_days
    if days < floor:
        return Refusal(
            RefusalKind.INVALID,
            "privacy.below_minimum",
            f"This kind of record is kept for at least {floor} days.",
        )
    if days > MOST_DAYS:
        return Refusal(
            RefusalKind.INVALID,
            "privacy.above_maximum",
            f"Records are not kept for more than {MOST_DAYS} days.",
        )
    return None


def cutoff(now: datetime, days: int) -> datetime:
    return now - timedelta(days=days)


@dataclass(frozen=True, slots=True)
class ErasureFacts:
    has_staff: bool
    employment_status: str | None
    left_on: date | None
    has_pay: bool
    has_account: bool
    account_active: bool = False


@dataclass(frozen=True, slots=True)
class Kept:
    part: str
    reason: str
    until: date | None


@dataclass(frozen=True, slots=True)
class ErasurePlan:
    anonymise: tuple[str, ...]
    kept: tuple[Kept, ...]


def duty_ends(left_on: date | None) -> date | None:
    if left_on is None:
        return None
    try:
        return left_on.replace(year=left_on.year + STATUTORY_YEARS)
    except ValueError:
        return left_on.replace(year=left_on.year + STATUTORY_YEARS, day=28)


def statutory_reason(until: date | None) -> str:
    if until is None:
        return (
            "Payroll and statutory records are kept while the person is employed and for"
            f" {STATUTORY_YEARS} years after they leave."
        )
    return (
        f"Payroll and statutory records must be kept for {STATUTORY_YEARS} years after the person"
        f" left, so they are kept until {until.isoformat()}."
    )


def plan_erasure(facts: ErasureFacts, today: date) -> ErasurePlan:
    anonymise: list[str] = []
    kept: list[Kept] = []
    if facts.has_staff and facts.employment_status != "left":
        kept.append(Kept(CONTACT_DETAILS, STILL_EMPLOYED, None))
        kept.append(Kept(EMPLOYMENT_RECORD, STILL_EMPLOYED, None))
        if facts.has_pay:
            kept.append(Kept(PAY_RECORDS, statutory_reason(None), None))
        if facts.has_account:
            kept.append(Kept(SIGN_IN_ACCOUNT, STILL_EMPLOYED, None))
            kept.append(Kept(CHAT_MESSAGES, STILL_EMPLOYED, None))
    else:
        if facts.has_staff:
            anonymise.append(CONTACT_DETAILS)
            until = duty_ends(facts.left_on)
            if until is None or today <= until:
                reason = statutory_reason(until)
                kept.append(Kept(EMPLOYMENT_RECORD, reason, until))
                if facts.has_pay:
                    kept.append(Kept(PAY_RECORDS, reason, until))
                kept.append(Kept(ATTENDANCE_RECORDS, reason, until))
            else:
                anonymise.append(EMPLOYMENT_RECORD)
                if facts.has_pay:
                    anonymise.append(PAY_RECORDS)
        if facts.has_account and facts.account_active:
            kept.append(Kept(SIGN_IN_ACCOUNT, STILL_ACTIVE, None))
            kept.append(Kept(CHAT_MESSAGES, STILL_ACTIVE, None))
        elif facts.has_account:
            anonymise.append(SIGN_IN_ACCOUNT)
            anonymise.append(CHAT_MESSAGES)
    kept.append(Kept(WORK_HISTORY, WORK_HISTORY_REASON, None))
    kept.append(Kept(CHANGE_AND_SECURITY_LOGS, LOG_REASON, None))
    return ErasurePlan(tuple(anonymise), tuple(kept))


def processor_refusal(kind: RequestKind, decider: UUID, subject: UUID | None) -> Refusal | None:
    if kind is RequestKind.ACCESS or subject is None:
        return None
    return own_request(decider, (subject,))


class CorrectionField(StrEnum):
    FULL_NAME = "full_name"
    PHONE = "phone_e164"
    PERSONAL_EMAIL = "personal_email"
    ADDRESS = "address_note"
    EMERGENCY_NAME = "emergency_contact_name"
    EMERGENCY_RELATION = "emergency_contact_relation"
    EMERGENCY_PHONE = "emergency_contact_phone_e164"
    BORN_ON = "born_on"


def request_refusal(kind: RequestKind, changes: dict[str, str | None] | None) -> Refusal | None:
    if kind is RequestKind.CORRECTION and changes and changes.get("full_name", "x") is None:
        return Refusal(
            RefusalKind.INVALID, "privacy.name_required", "A person's name cannot be cleared."
        )
    if kind is RequestKind.CORRECTION and not changes:
        return Refusal(
            RefusalKind.INVALID,
            "privacy.nothing_to_correct",
            "Say which details are wrong and what they should be.",
        )
    if kind is not RequestKind.CORRECTION and changes:
        return Refusal(
            RefusalKind.INVALID,
            "privacy.changes_only_for_corrections",
            "Only a correction request carries new values.",
        )
    return None
