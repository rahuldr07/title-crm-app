import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta
from enum import StrEnum
from uuid import UUID

from titlecrm.core.floors import own_request
from titlecrm.core.refusal import Refusal, RefusalKind

IDLE = timedelta(minutes=30)
ABSOLUTE = timedelta(hours=24)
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
EMAIL_CODE_CHALLENGES_PER_HOUR = 10
LINKS_PER_HOUR = 5
LINKS_PER_DAY = 10
PASSKEY_METHOD = "password+passkey"
ONE_FACTOR_METHOD = "password"
EMAIL_CODE_METHOD = "email_code"
EMAIL_CODE_DIGITS = 6
EMAIL_CODE_LIFETIME = timedelta(minutes=10)
HISTORY_DAYS = 90
MOST_PASSKEYS = 10
RESET_WINDOW = timedelta(hours=24)
BREACH_RECHECK = timedelta(days=90)


class LinkPurpose(StrEnum):
    INVITE = "invite"
    RESET = "reset"
    EMAIL_CHANGE = "email_change"
    RECOVERY = "recovery"
    SECOND_FACTOR_RESET = "second_factor_reset"


LIFETIMES = {
    LinkPurpose.INVITE: timedelta(hours=24),
    LinkPurpose.RESET: timedelta(minutes=30),
    LinkPurpose.EMAIL_CHANGE: timedelta(hours=24),
    LinkPurpose.RECOVERY: timedelta(hours=24),
    LinkPurpose.SECOND_FACTOR_RESET: RESET_WINDOW,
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


class ChallengeKind(StrEnum):
    EMAIL_CODE = "email_code"
    SECOND_FACTOR = "second_factor"
    ENROL = "enrol"


def challenge_kind(needs_code: bool, has_factor: bool) -> ChallengeKind:
    if needs_code:
        return ChallengeKind.EMAIL_CODE
    return ChallengeKind.SECOND_FACTOR if has_factor else ChallengeKind.ENROL


def email_code_retry(opened: Sequence[datetime], now: datetime) -> timedelta | None:
    hour = sorted(at for at in opened if now - at < timedelta(hours=1))
    if len(hour) < EMAIL_CODE_CHALLENGES_PER_HOUR:
        return None
    return hour[-EMAIL_CODE_CHALLENGES_PER_HOUR] + timedelta(hours=1) - now


class RevokedBecause(StrEnum):
    SIGNED_OUT = "signed_out"
    SIGNED_OUT_EVERYWHERE = "signed_out_everywhere"
    SIGNED_OUT_OTHERS = "signed_out_others"
    REVOKED = "revoked"
    ADMIN_REVOKED = "admin_revoked"
    CREDENTIALS_CHANGED = "credentials_changed"
    REPLACED = "replaced"
    EXPIRED = "expired"
    TOO_MANY_TRIES = "too_many_tries"


def email_code_needed(known_device: bool, has_factor: bool, codes_on: bool) -> bool:
    return codes_on and not known_device and not has_factor


def enrolment_follows_code(has_factor: bool, factor_required: bool) -> bool:
    return factor_required and not has_factor


def breach_check_due(checked_at: datetime | None, now: datetime) -> bool:
    return checked_at is None or now - checked_at >= BREACH_RECHECK


def email_code_valid(sent_at: datetime | None, now: datetime) -> bool:
    return sent_at is not None and now < sent_at + EMAIL_CODE_LIFETIME


def normal_email_code(raw: str) -> str | None:
    digits = "".join(ch for ch in raw if not ch.isspace() and ch != "-")
    return (
        digits
        if len(digits) == EMAIL_CODE_DIGITS and digits.isascii() and digits.isdigit()
        else None
    )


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


@dataclass(frozen=True, slots=True)
class ResetState:
    account_id: UUID
    requested_by: UUID
    needs_approval: bool
    approved_at: datetime | None
    expires_at: datetime
    closed: bool


def may_request_reset(requester: UUID | None, target: UUID) -> Refusal | None:
    if requester == target:
        return Refusal(
            RefusalKind.FORBIDDEN,
            "auth.own_reset",
            "Change your own second factors in your settings; an admin reset is for someone else.",
        )
    return None


def may_replace(
    current: ResetState | None, requester: UUID | None, now: datetime
) -> Refusal | None:
    if (
        current is None
        or current.closed
        or now >= current.expires_at
        or current.requested_by == requester
    ):
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "auth.reset_open",
        "Another administrator's reset of this account is still open; it must finish or expire"
        " first.",
    )


def may_approve(reset: ResetState, approver: UUID, now: datetime) -> Refusal | None:
    if reset.closed or now >= reset.expires_at:
        return Refusal(
            RefusalKind.CONFLICT,
            "auth.reset_closed",
            "This reset was finished, replaced or has expired; start a new one.",
        )
    if not reset.needs_approval or reset.approved_at is not None:
        return Refusal(
            RefusalKind.CONFLICT,
            "auth.approval_not_needed",
            "This reset needs no further approval.",
        )
    return own_request(approver, (reset.requested_by, reset.account_id))


def may_change_passkeys(withheld: bool, passkeys: int) -> Refusal | None:
    if withheld and passkeys:
        return Refusal(
            RefusalKind.FORBIDDEN,
            "auth.passkey_required",
            "Sign in with one of your passkeys to change passkeys; if you lost them all, ask"
            " another administrator to reset your second factors.",
        )
    return None


def keeps_a_factor(passkeys: int, authenticator: bool) -> bool:
    return passkeys > 0 or authenticator


def seat_refusal(in_use: int, seats: int) -> Refusal | None:
    if in_use < seats:
        return None
    return Refusal(
        RefusalKind.CONFLICT,
        "auth.seats_full",
        f"All {seats} seats are taken; disable someone or ask for more seats.",
    )


FAILED_SIGN_INS = 5
FAILED_SIGN_IN_ADDRESSES = 3
REFUSALS = 10
REVOKED_SESSIONS = 10
ALERT_WINDOW = timedelta(hours=1)
NETWORK_HISTORY = timedelta(days=90)
SHOWN_NAMES = 3


class Alert(StrEnum):
    FAILED_SIGN_INS = "failed_sign_ins"
    REFUSALS = "permission_refusals"
    REVOCATIONS = "mass_revocation"
    NEW_NETWORK = "new_network"
    SUPPORT_SESSION = "support_session"
    LOCKED_OUT = "password_disabled"


@dataclass(frozen=True, slots=True)
class Mark:
    at: datetime
    address: str | None = None
    weight: int = 1


@dataclass(frozen=True, slots=True)
class Finding:
    title: str
    body: str
    key: str


def burst(marks: Sequence[Mark], window: timedelta, weight: int, addresses: int = 0) -> int:
    ordered = sorted(marks, key=lambda mark: mark.at)
    inside: dict[str | None, int] = {}
    total = busiest = start = 0
    for mark in ordered:
        total += mark.weight
        inside[mark.address] = inside.get(mark.address, 0) + 1
        while mark.at - ordered[start].at >= window:
            gone = ordered[start]
            total -= gone.weight
            inside[gone.address] -= 1
            if not inside[gone.address]:
                del inside[gone.address]
            start += 1
        distinct = len(inside.keys() - {None})
        if total >= weight and distinct >= addresses:
            busiest = max(busiest, total)
    return busiest


def new_networks(recent: frozenset[str], earlier: frozenset[str]) -> frozenset[str]:
    return recent - earlier if earlier else frozenset()


def count_of(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def failed_sign_ins(who: str, ref: str, marks: Sequence[Mark], day: str) -> Finding | None:
    found = burst(marks, ALERT_WINDOW, FAILED_SIGN_INS, FAILED_SIGN_IN_ADDRESSES)
    if not found:
        return None
    return Finding(
        f"Repeated failed sign-ins for {who}",
        f"{count_of(found, 'failed sign-in')} from at least {FAILED_SIGN_IN_ADDRESSES} networks"
        " within an hour. Someone may be guessing the password.",
        f"{Alert.FAILED_SIGN_INS.value}:{day}:{ref}",
    )


def refusals(who: str, ref: str, marks: Sequence[Mark], day: str) -> Finding | None:
    found = burst(marks, ALERT_WINDOW, REFUSALS)
    if not found:
        return None
    return Finding(
        f"Many refused actions by {who}",
        f"{count_of(found, 'request')} within an hour were refused for lack of permission.",
        f"{Alert.REFUSALS.value}:{day}:{ref}",
    )


def revocations(marks: Sequence[Mark], day: str) -> Finding | None:
    found = burst(marks, ALERT_WINDOW, REVOKED_SESSIONS)
    if not found:
        return None
    return Finding(
        "Many sessions were ended at once",
        f"{count_of(found, 'session')} were signed out within an hour.",
        f"{Alert.REVOCATIONS.value}:{day}",
    )


def new_network(who: str, ref: str, blocks: frozenset[str]) -> Finding | None:
    if not blocks:
        return None
    shown = sorted(blocks)
    return Finding(
        f"{who} signed in from a new network",
        f"A sign-in came from {', '.join(shown[:SHOWN_NAMES])}, not seen in the last 90 days.",
        f"{Alert.NEW_NETWORK.value}:{ref}:{'|'.join(shown)}",
    )


def support_session(by: str, who: str, reason: str, ref: str) -> Finding:
    return Finding(
        "A support session was started",
        f"{by} from platform support signed in as {who}. Reason given: {reason}",
        f"{Alert.SUPPORT_SESSION.value}:{ref}",
    )


def password_disabled_alert(who: str, ref: str, at: datetime) -> Finding:
    return Finding(
        f"The password of {who} was switched off",
        f"Too many wrong passwords were tried for {who}; the password was switched off and the"
        " person was emailed. Someone may be guessing it.",
        f"{Alert.LOCKED_OUT.value}:{ref}:{at.date().isoformat()}",
    )
