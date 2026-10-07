import asyncio
import ipaddress
import socket
import time
from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass
from urllib.parse import urljoin, urlsplit

import httpx2
import stamina

from titlecrm.core.database import outside_transaction

TIMEOUT = 15.0
BODY_LIMIT = 65536
PER_HOST = 2
OVERALL = 10
ATTEMPTS = 2
AGENT = "titlecrm-link-monitor"
REDIRECTS = 5
TRANSPORT: httpx2.AsyncBaseTransport | None = None


class Refused(Exception):
    pass


async def resolve(host: str, port: int) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [str(info[4][0]) for info in infos]


RESOLVER: Callable[[str, int], Awaitable[list[str]]] = resolve


def public(ip: str) -> bool:
    found = ipaddress.ip_address(ip.split("%", maxsplit=1)[0])
    if isinstance(found, ipaddress.IPv6Address) and found.ipv4_mapped:
        found = found.ipv4_mapped
    return found.is_global and not found.is_multicast


async def guard(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise Refused("only http and https addresses are checked")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        ips = await RESOLVER(parts.hostname, port)
    except OSError as error:
        raise httpx2.ConnectError(f"cannot resolve {parts.hostname}") from error
    if not ips or not all(public(ip) for ip in ips):
        raise Refused("the address is not on the public internet")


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
    return (urlsplit(address(url)).hostname or "").lower()


@stamina.retry(on=httpx2.TransportError, attempts=ATTEMPTS)
async def get(client: httpx2.AsyncClient, url: str) -> tuple[httpx2.Response, str]:
    for _ in range(REDIRECTS + 1):
        await guard(url)
        async with client.stream("GET", url) as response:
            if response.is_redirect and "location" in response.headers:
                url = urljoin(url, response.headers["location"])
                continue
            received = bytearray()
            async for chunk in response.aiter_bytes():
                received.extend(chunk)
                if len(received) >= BODY_LIMIT:
                    break
        return response, bytes(received[:BODY_LIMIT]).decode(errors="replace")
    raise httpx2.TooManyRedirects("too many redirects")


async def fetch_one(client: httpx2.AsyncClient, url: str) -> Fetched:
    started = time.monotonic()
    try:
        response, body = await get(client, address(url))
    except Refused as refused:
        return Fetched(address(url), None, 0, "", str(refused))
    except httpx2.TimeoutException:
        return Fetched(
            address(url), None, int((time.monotonic() - started) * 1000), "", "timed out"
        )
    except httpx2.HTTPError as error:
        name = type(error).__name__
        return Fetched(
            address(url),
            None,
            int((time.monotonic() - started) * 1000),
            "",
            f"{name}: {error}"[:200],
        )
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
        transport=TRANSPORT,
        timeout=TIMEOUT,
        follow_redirects=False,
        headers={"User-Agent": AGENT},
    ) as client:

        async def one(url: str) -> None:
            limit = hosts.setdefault(host_key(url), asyncio.Semaphore(per_host))
            async with everything, limit:
                answers[url] = await fetch_one(client, url)

        async with asyncio.TaskGroup() as group:
            for url in dict.fromkeys(urls):
                group.create_task(one(url))
    return answers
