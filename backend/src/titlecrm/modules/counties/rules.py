import ipaddress
import re
from dataclasses import dataclass
from enum import StrEnum
from urllib.parse import urlsplit

SLOW_MS = 5000
UNAUTHORIZED = 401
FORBIDDEN = 403
ERROR_FROM = 400
MAX_PORT = 65535
MAX_HOST = 253
MAX_LABEL = 63
SCHEME = re.compile(r"^[A-Za-z][A-Za-z0-9+.\-]*:")
HOST_AND_PORT = re.compile(r"^[^:/?#]+:[0-9]+(?:[/?#]|$)")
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


def clean_name(name: str) -> str:
    return " ".join(name.split())


def _host_is_valid(host: str) -> bool:
    try:
        ipaddress.ip_address(host.split("%", maxsplit=1)[0])
    except ValueError:
        pass
    else:
        return True
    if not host.isprintable():
        return False
    try:
        encoded = host.rstrip(".").encode("idna")
    except UnicodeError:
        return False
    labels = encoded.split(b".")
    return 0 < len(encoded) <= MAX_HOST and all(0 < len(label) <= MAX_LABEL for label in labels)


def valid_address(url: str) -> bool:
    stripped = url.strip()
    if not stripped or any(
        character.isspace() or not character.isprintable() for character in stripped
    ):
        return False
    if "://" not in stripped and SCHEME.match(stripped) and not HOST_AND_PORT.match(stripped):
        return False
    try:
        parts = urlsplit(target(stripped))
        port = parts.port
        host = parts.hostname
    except ValueError:
        return False
    if parts.scheme not in ("http", "https") or not host:
        return False
    if port is not None and not 1 <= port <= MAX_PORT:
        return False
    return _host_is_valid(host)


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
