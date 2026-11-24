import ipaddress
import uuid
from contextvars import ContextVar
from dataclasses import dataclass

import structlog
from limits import RateLimitItem, parse
from limits.storage import MemoryStorage
from limits.strategies import MovingWindowRateLimiter
from starlette.datastructures import Headers, MutableHeaders
from starlette.exceptions import HTTPException
from starlette.requests import Request
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from titlecrm.core.config import settings
from titlecrm.core.errors import Forbidden, TooLarge, TooMany, problem_response
from titlecrm.core.headers import CONTENT_SECURITY_POLICY, INTERACTIVE_DOCS, SECURITY_HEADERS


@dataclass(frozen=True, slots=True)
class Origin:
    request_id: str
    ip_address: str | None
    user_agent: str | None


ORIGIN: ContextVar[Origin | None] = ContextVar("titlecrm_origin", default=None)


def _address(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped is not None:
        return address.ipv4_mapped
    return address


def client_address(scope: Scope) -> str | None:
    host = (scope.get("client") or (None, 0))[0]
    address = _address(host) if host else None
    return None if address is None else str(address).split("%", maxsplit=1)[0]


class RequestIdMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        rid = f"req_{uuid.uuid7().hex}"
        scope.setdefault("state", {})["request_id"] = rid
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(request_id=rid)
        token = ORIGIN.set(
            Origin(rid, client_address(scope), Headers(scope=scope).get("user-agent"))
        )

        async def send_with_id(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["x-request-id"] = rid
                for name, value in SECURITY_HEADERS.items():
                    headers[name] = value
                if not scope["path"].startswith(INTERACTIVE_DOCS):
                    headers["content-security-policy"] = CONTENT_SECURITY_POLICY
            await send(message)

        try:
            await self.app(scope, receive, send_with_id)
        finally:
            ORIGIN.reset(token)


def request_id(request: Request) -> str | None:
    return getattr(request.state, "request_id", None)


HOOKS = "/hooks/v1/"
SCANS = "/api/document-scans"


class BodyLimitMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        limit: int = 1 << 20,
        hooks: int = 14 << 20,
        scans: int = (100 << 20) * 10 + (1 << 20),
    ) -> None:
        self.app = app
        self.limit = limit
        self.hooks = hooks
        self.scans = scans

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope["path"]
        if path.startswith(HOOKS):
            limit = self.hooks
        elif path.startswith(SCANS):
            limit = self.scans
        else:
            limit = self.limit
        declared = Headers(scope=scope).get("content-length")
        if declared is not None and declared.isdigit() and int(declared) > limit:
            refusal = TooLarge("content_too_large", f"A request body may be at most {limit} bytes.")
            await problem_response(Request(scope), refusal.status, refusal)(scope, receive, send)
            return
        seen = 0

        async def counted() -> Message:
            nonlocal seen
            message = await receive()
            seen += len(message.get("body", b""))
            if seen > limit:
                raise HTTPException(413, f"A request body may be at most {limit} bytes.")
            return message

        await self.app(scope, counted, send)


class FloodLimitMiddleware:
    def __init__(self, app: ASGIApp, limit: str = "600/minute") -> None:
        self.app = app
        self.rate: RateLimitItem = parse(limit)
        self.limiter = MovingWindowRateLimiter(MemoryStorage())

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        limited = scope["type"] == "http" and scope["path"] != "/health/live"
        if limited and not self.limiter.hit(self.rate, client_key(scope)):
            refusal = TooMany(
                "too_many_requests", "Too many requests; wait a minute and try again."
            )
            response = problem_response(
                Request(scope), refusal.status, refusal, {"retry-after": "60"}
            )
            await response(scope, receive, send)
            return
        await self.app(scope, receive, send)


def client_key(scope: Scope) -> str:
    host = (scope.get("client") or ("unknown", 0))[0]
    address = _address(host)
    if address is None:
        return host
    if isinstance(address, ipaddress.IPv6Address):
        return str(ipaddress.ip_network(f"{address}/64", strict=False))
    return str(address)


class CrossSiteMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and scope["method"] not in {"GET", "HEAD", "OPTIONS"}:
            headers = Headers(scope=scope)
            fetched = headers.get("sec-fetch-site")
            origin = headers.get("origin")
            foreign = (fetched is not None and fetched not in {"same-origin", "none"}) or (
                origin is not None and origin not in settings().allowed_origins
            )
            if foreign and scope["path"].startswith("/api/"):
                refusal = Forbidden("auth.cross_site", "Requests from other sites are refused.")
                await problem_response(Request(scope), refusal.status, refusal)(
                    scope, receive, send
                )
                return
        await self.app(scope, receive, send)
