import hashlib
import unicodedata

import httpx2

from titlecrm.core.database import outside_transaction

RANGE = "https://api.pwnedpasswords.com/range/"
TIMEOUT = 3.0
TRANSPORT: httpx2.AsyncBaseTransport | None = None


def in_range(body: str, suffix: str) -> bool:
    for line in body.splitlines():
        found, _, count = line.strip().partition(":")
        if found == suffix and count.isdigit() and int(count) > 0:
            return True
    return False


async def breached(password: str) -> bool | None:
    outside_transaction("the breached-password check")
    normal = unicodedata.normalize("NFC", password).encode()
    digest = hashlib.sha1(normal, usedforsecurity=False).hexdigest().upper()
    try:
        async with httpx2.AsyncClient(transport=TRANSPORT, timeout=TIMEOUT) as client:
            response = await client.get(
                RANGE + digest[:5], headers={"Add-Padding": "true", "User-Agent": "titlecrm"}
            )
            response.raise_for_status()
    except httpx2.HTTPError:
        return None
    return in_range(response.text, digest[5:])
