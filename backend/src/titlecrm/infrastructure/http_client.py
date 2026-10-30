import asyncio
import ipaddress
import socket
import time
import zlib
from collections.abc import Awaitable, Callable, Iterable, Sequence
from dataclasses import dataclass
from typing import cast, override
from urllib.parse import urljoin, urlsplit

import httpcore2
import httpx2
import stamina
import structlog

from titlecrm.core.database import outside_transaction

log = structlog.get_logger()

TIMEOUT = 15.0
DEADLINE = 30.0
DNS_TIMEOUT = 5.0
BODY_LIMIT = 65536
RAW_LIMIT = 4 * BODY_LIMIT
PER_HOST = 2
OVERALL = 10
ATTEMPTS = 2
AGENT = "titlecrm-link-monitor"
REDIRECTS = 5
MAX_PORT = 65535
MAX_HOST = 253
MAX_LABEL = 63
TRANSPORT: httpx2.AsyncBaseTransport | None = None


class Refused(Exception):
    pass


async def resolve(host: str, port: int) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [str(info[4][0]) for info in infos]


RESOLVER: Callable[[str, int], Awaitable[list[str]]] = resolve


NAT64 = ipaddress.IPv6Network("64:ff9b::/96")
IPV4_COMPATIBLE = ipaddress.IPv6Network("::/96")


def _embedded(found: ipaddress.IPv6Address) -> ipaddress.IPv4Address | None:
    if found.ipv4_mapped:
        return found.ipv4_mapped
    if found.sixtofour:
        return found.sixtofour
    if found in NAT64:
        return ipaddress.IPv4Address(found.packed[12:])
    return None


def _global(found: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    if isinstance(found, ipaddress.IPv6Address):
        if found in IPV4_COMPATIBLE or found.is_site_local or found.teredo:
            return False
        embedded = _embedded(found)
        if embedded is not None:
            return _global(embedded)
    return found.is_global and not found.is_multicast


def public(ip: str) -> bool:
    return _global(ipaddress.ip_address(ip.split("%", maxsplit=1)[0]))


def valid_host(host: str) -> bool:
    try:
        ipaddress.ip_address(host.split("%", maxsplit=1)[0])
    except ValueError:
        pass
    else:
        return True
    if not host.isprintable() or any(character.isspace() for character in host):
        return False
    try:
        encoded = host.rstrip(".").encode("idna")
    except UnicodeError:
        return False
    return 0 < len(encoded) <= MAX_HOST and all(
        0 < len(label) <= MAX_LABEL for label in encoded.split(b".")
    )


async def guard(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise Refused("only http and https addresses are checked")
    if not valid_host(parts.hostname):
        raise Refused("the address is not valid")
    port = parts.port if parts.port is not None else (443 if parts.scheme == "https" else 80)
    if not 1 <= port <= MAX_PORT:
        raise Refused("the port is not valid")
    await approved(parts.hostname, port)


async def approved(host: str, port: int) -> str:
    try:
        async with asyncio.timeout(DNS_TIMEOUT):
            ips = await RESOLVER(host, port)
    except OSError as error:
        raise httpx2.ConnectError(f"cannot resolve {host}") from error
    if not ips or not all(public(ip) for ip in ips):
        raise Refused("the address is not on the public internet")
    return ips[0]


NETWORK = cast("httpcore2.AsyncNetworkBackend", httpcore2.AnyIOBackend())


class Pinned(httpcore2.AsyncNetworkBackend):
    @override
    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Iterable[httpcore2.SOCKET_OPTION] | None = None,
    ) -> httpcore2.AsyncNetworkStream:
        ip = await approved(host, port)
        return await NETWORK.connect_tcp(ip, port, timeout, local_address, socket_options)

    @override
    async def sleep(self, seconds: float) -> None:
        await NETWORK.sleep(seconds)


class PinnedTransport(httpx2.AsyncHTTPTransport):
    def __init__(self) -> None:
        super().__init__()
        self._pool = httpcore2.AsyncConnectionPool(
            ssl_context=httpx2.create_ssl_context(), network_backend=Pinned()
        )


@dataclass(frozen=True, slots=True)
class Fetched:
    final_url: str
    status: int | None
    elapsed_ms: int
    body: str
    error: str | None


def address(url: str) -> str:
    stripped = url.strip()
    return stripped if "://" in stripped else f"https://{stripped}"


def host_key(url: str) -> str:
    try:
        return (urlsplit(address(url)).hostname or "").lower()
    except ValueError:
        return ""


async def read_body(response: httpx2.Response) -> bytes:
    encoding = response.headers.get("content-encoding", "identity").strip().lower()
    if encoding in ("", "identity"):
        decoder = None
    elif encoding in ("gzip", "x-gzip", "deflate"):
        decoder = zlib.decompressobj(zlib.MAX_WBITS | 32)
    else:
        return b""
    received = bytearray()
    taken = 0
    try:
        async for chunk in response.aiter_raw():
            taken += len(chunk)
            room = BODY_LIMIT - len(received)
            received.extend(chunk[:room] if decoder is None else decoder.decompress(chunk, room))
            if len(received) >= BODY_LIMIT or taken >= RAW_LIMIT:
                break
    except httpx2.StreamConsumed:
        return response.content[:BODY_LIMIT]
    except zlib.error:
        return bytes(received)
    return bytes(received[:BODY_LIMIT])


@stamina.retry(on=httpx2.TransportError, attempts=ATTEMPTS)
async def get(client: httpx2.AsyncClient, url: str) -> tuple[httpx2.Response, str]:
    for _ in range(REDIRECTS + 1):
        await guard(url)
        async with client.stream("GET", url) as response:
            if response.is_redirect and "location" in response.headers:
                url = urljoin(url, response.headers["location"])
                continue
            received = await read_body(response)
        return response, received.decode(errors="replace")
    raise httpx2.TooManyRedirects("too many redirects")


def _failed(url: str, started: float, error: str) -> Fetched:
    return Fetched(address(url), None, int((time.monotonic() - started) * 1000), "", error)


async def fetch_one(client: httpx2.AsyncClient, url: str) -> Fetched:
    started = time.monotonic()
    try:
        async with asyncio.timeout(DEADLINE):
            response, body = await get(client, address(url))
    except Refused as refused:
        return Fetched(address(url), None, 0, "", str(refused))
    except httpx2.TimeoutException, TimeoutError:
        return _failed(url, started, "timed out")
    except httpx2.InvalidURL, ValueError:
        return _failed(url, started, "the address is not valid")
    except (httpx2.HTTPError, httpx2.StreamError, httpx2.CookieConflict) as error:
        return _failed(url, started, f"{type(error).__name__}: {error}"[:200])
    except Exception as error:
        log.error("link check failed unexpectedly", host=host_key(url), error=type(error).__name__)
        return _failed(url, started, f"{type(error).__name__}"[:200])
    elapsed = int((time.monotonic() - started) * 1000)
    return Fetched(str(response.url), response.status_code, elapsed, body, None)


async def check(
    urls: Sequence[str], *, per_host: int = PER_HOST, overall: int = OVERALL
) -> dict[str, Fetched]:
    outside_transaction("the link checker")
    hosts: dict[str, asyncio.Semaphore] = {}
    everything = asyncio.Semaphore(overall)
    answers: dict[str, Fetched] = {}
    async with httpx2.AsyncClient(
        transport=PinnedTransport() if TRANSPORT is None else TRANSPORT,
        timeout=TIMEOUT,
        follow_redirects=False,
        headers={"User-Agent": AGENT, "Accept-Encoding": "gzip, deflate"},
    ) as client:

        async def one(url: str) -> None:
            limit = hosts.setdefault(host_key(url), asyncio.Semaphore(per_host))
            async with limit, everything:
                answers[url] = await fetch_one(client, url)

        async with asyncio.TaskGroup() as group:
            for url in dict.fromkeys(urls):
                group.create_task(one(url))
    return answers
