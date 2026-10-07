import asyncio
import time
from collections.abc import Sequence
from dataclasses import dataclass
from urllib.parse import urlsplit

import httpx2
import stamina

from titlecrm.core.database import outside_transaction

TIMEOUT = 15.0
BODY_LIMIT = 65536
PER_HOST = 2
OVERALL = 10
ATTEMPTS = 2
AGENT = "titlecrm-link-monitor"
TRANSPORT: httpx2.AsyncBaseTransport | None = None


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
    async with client.stream("GET", url) as response:
        received = bytearray()
        async for chunk in response.aiter_bytes():
            received.extend(chunk)
            if len(received) >= BODY_LIMIT:
                break
    return response, bytes(received[:BODY_LIMIT]).decode(errors="replace")


async def fetch_one(client: httpx2.AsyncClient, url: str) -> Fetched:
    started = time.monotonic()
    try:
        response, body = await get(client, address(url))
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
        follow_redirects=True,
        max_redirects=5,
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
