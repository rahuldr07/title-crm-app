import hashlib
import unicodedata
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx2

from titlecrm.core.database import outside_transaction

RANGE = "https://api.pwnedpasswords.com/range/"
TIMEOUT = 3.0
HEADERS = {"Add-Padding": "true", "User-Agent": "titlecrm"}
TRANSPORT: httpx2.AsyncBaseTransport | None = None
SHARED: list[httpx2.AsyncClient] = []


def in_range(body: str, suffix: str) -> bool:
    for line in body.splitlines():
        found, _, count = line.strip().partition(":")
        if found == suffix and count.isdigit() and int(count) > 0:
            return True
    return False


def opened() -> httpx2.AsyncClient:
    return httpx2.AsyncClient(transport=TRANSPORT, timeout=TIMEOUT, headers=HEADERS)


@asynccontextmanager
async def shared() -> AsyncIterator[None]:
    async with opened() as client:
        SHARED.append(client)
        try:
            yield
        finally:
            SHARED.remove(client)


async def lookup(prefix: str) -> httpx2.Response:
    if SHARED:
        return await SHARED[-1].get(RANGE + prefix)
    async with opened() as client:
        return await client.get(RANGE + prefix)


async def breached(password: str) -> bool | None:
    outside_transaction("the breached-password check")
    normal = unicodedata.normalize("NFC", password).encode()
    digest = hashlib.sha1(normal, usedforsecurity=False).hexdigest().upper()
    try:
        response = await lookup(digest[:5])
        response.raise_for_status()
    except httpx2.HTTPError:
        return None
    return in_range(response.text, digest[5:])
