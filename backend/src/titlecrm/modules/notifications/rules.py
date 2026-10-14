from collections.abc import Sequence
from dataclasses import dataclass
from enum import StrEnum


class Kind(StrEnum):
    LINK_CHECK_FAILED = "link_check_failed"
    ORDER_BREACHED = "order_breached"
    LEAD_FOLLOW_UP = "lead_follow_up"
    SECURITY_ALERT = "security_alert"


@dataclass(frozen=True, slots=True)
class Channels:
    in_app: bool
    email: bool


DEFAULTS = {
    Kind.LINK_CHECK_FAILED: Channels(in_app=True, email=False),
    Kind.ORDER_BREACHED: Channels(in_app=True, email=False),
    Kind.LEAD_FOLLOW_UP: Channels(in_app=True, email=True),
    Kind.SECURITY_ALERT: Channels(in_app=True, email=True),
}
LABELS = {
    Kind.LINK_CHECK_FAILED: "County links found not working",
    Kind.ORDER_BREACHED: "An order passed its due time",
    Kind.LEAD_FOLLOW_UP: "Leads that need following up",
    Kind.SECURITY_ALERT: "Unusual sign-in or access activity",
}
SHOWN = 3


def channels(kind: Kind, saved: Channels | None) -> Channels:
    return saved if saved is not None else DEFAULTS[kind]


def plural(count: int, word: str) -> str:
    return f"{count} {word}" if count == 1 else f"{count} {word}s"


def names_line(names: Sequence[str]) -> str:
    unique = list(dict.fromkeys(names))
    shown = ", ".join(unique[:SHOWN])
    return f"{shown} and others" if len(unique) > SHOWN else shown


def email_text(body: str, base_url: str, link: str | None) -> str:
    return body if link is None else f"{body}\n\n{base_url}{link}\n"
