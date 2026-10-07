from dataclasses import dataclass
from enum import StrEnum
from urllib.parse import urlsplit

SLOW_MS = 5000
UNAUTHORIZED = 401
FORBIDDEN = 403
ERROR_FROM = 400
LOGIN_MARKERS = (
    'type="password"',
    "type='password'",
    "type=password",
    'name="password"',
    "sign in to continue",
    "please log in",
    "please sign in",
    "login required",
)


class LinkHealth(StrEnum):
    UNCHECKED = "unchecked"
    OK = "ok"
    BROKEN = "broken"
    MOVED = "moved"
    LOGIN_REQUIRED = "login_required"
    SLOW = "slow"


FAILING = (LinkHealth.BROKEN, LinkHealth.MOVED, LinkHealth.LOGIN_REQUIRED, LinkHealth.SLOW)


@dataclass(frozen=True, slots=True)
class Reply:
    url: str
    final_url: str
    status: int | None
    elapsed_ms: int
    body: str
    error: str | None


@dataclass(frozen=True, slots=True)
class Verdict:
    health: LinkHealth
    detail: str | None


def target(url: str) -> str:
    stripped = url.strip()
    return stripped if "://" in stripped else f"https://{stripped}"


def host_of(url: str) -> str:
    host = (urlsplit(target(url)).hostname or "").lower()
    return host.removeprefix("www.")


def asks_for_login(body: str) -> bool:
    lowered = body.lower()
    return any(marker in lowered for marker in LOGIN_MARKERS)


def refused_page(status: int) -> Verdict:
    if status in (UNAUTHORIZED, FORBIDDEN):
        return Verdict(LinkHealth.LOGIN_REQUIRED, f"{status} - the site asks for a login")
    return Verdict(LinkHealth.BROKEN, f"{status} - the page does not load")


def classify(reply: Reply, slow_ms: int = SLOW_MS) -> Verdict:
    if reply.error is not None or reply.status is None:
        return Verdict(LinkHealth.BROKEN, reply.error or "no answer")
    if reply.status >= ERROR_FROM:
        return refused_page(reply.status)
    if host_of(reply.final_url) != host_of(reply.url):
        return Verdict(LinkHealth.MOVED, f"moved to {host_of(reply.final_url)}")
    if asks_for_login(reply.body):
        return Verdict(LinkHealth.LOGIN_REQUIRED, "the page shows a login form")
    if reply.elapsed_ms > slow_ms:
        return Verdict(LinkHealth.SLOW, f"answered in {reply.elapsed_ms} ms")
    return Verdict(LinkHealth.OK, None)
