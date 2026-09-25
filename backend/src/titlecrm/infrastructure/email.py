import logging
from collections import deque
from dataclasses import dataclass

import httpx2

from titlecrm.core.config import settings
from titlecrm.core.database import outside_transaction

RESEND = "https://api.resend.com/emails"
CONSOLE = {"development", "test"}
TIMEOUT = 10.0
TRANSPORT: httpx2.AsyncBaseTransport | None = None
log = logging.getLogger("titlecrm.email")


@dataclass(frozen=True, slots=True)
class Message:
    to: str
    subject: str
    text: str
    key: str


OUTBOX: deque[Message] = deque(maxlen=100)


async def send(message: Message) -> str:
    outside_transaction("email")
    found = settings()
    if found.resend_api_key is None or found.email_from is None:
        if found.environment not in CONSOLE:
            raise RuntimeError(
                "TITLECRM_RESEND_API_KEY and TITLECRM_EMAIL_FROM are required outside development"
            )
        OUTBOX.append(message)
        log.info("email %s kept by the console backend", message.key)
        if found.environment == "development":
            log.info("%s", message.text)
        return f"console:{message.key}"
    async with httpx2.AsyncClient(transport=TRANSPORT, timeout=TIMEOUT) as client:
        response = await client.post(
            RESEND,
            headers={
                "Authorization": f"Bearer {found.resend_api_key.get_secret_value()}",
                "Idempotency-Key": message.key,
            },
            json={
                "from": found.email_from,
                "to": [message.to],
                "subject": message.subject,
                "text": message.text,
            },
        )
        response.raise_for_status()
    return str(response.json()["id"])
