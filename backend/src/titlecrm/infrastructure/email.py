import asyncio
import logging
import smtplib
from collections import deque
from dataclasses import dataclass
from email.message import EmailMessage
from urllib.parse import quote, urlsplit

import httpx2

from titlecrm.core.config import settings
from titlecrm.core.database import outside_transaction

RESEND = "https://api.resend.com/emails"
RECEIVING = "https://api.resend.com/emails/receiving/"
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


@dataclass(frozen=True, slots=True)
class Received:
    raw: bytes
    dmarc: str


OUTBOX: deque[Message] = deque(maxlen=100)
DEV_SENDER = "Title CRM <no-reply@titlecrm.localhost>"


def deliver_smtp(url: str, sender: str, message: Message) -> None:
    parts = urlsplit(url)
    if parts.scheme != "smtp" or not parts.hostname:
        raise RuntimeError("TITLECRM_SMTP_URL must look like smtp://host:port")
    mail = EmailMessage()
    mail["From"] = sender
    mail["To"] = message.to
    mail["Subject"] = message.subject
    mail["X-Idempotency-Key"] = message.key
    mail.set_content(message.text)
    with smtplib.SMTP(parts.hostname, parts.port or 25, timeout=TIMEOUT) as client:
        client.send_message(mail)


async def send(message: Message) -> str:
    outside_transaction("email")
    found = settings()
    if found.resend_api_key is None or found.email_from is None:
        if found.environment not in CONSOLE:
            raise RuntimeError(
                "TITLECRM_RESEND_API_KEY and TITLECRM_EMAIL_FROM are required outside development"
            )
        if found.smtp_url and found.environment == "development":
            await asyncio.to_thread(
                deliver_smtp, found.smtp_url, found.email_from or DEV_SENDER, message
            )
            log.info("email %s sent through SMTP", message.key)
            return f"smtp:{message.key}"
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


async def received(email_id: str, limit: int) -> Received:
    outside_transaction("email")
    found = settings()
    if found.resend_api_key is None:
        raise RuntimeError("TITLECRM_RESEND_API_KEY is not set")
    async with httpx2.AsyncClient(transport=TRANSPORT, timeout=TIMEOUT) as client:
        response = await client.get(
            RECEIVING + quote(email_id, safe=""),
            headers={"Authorization": f"Bearer {found.resend_api_key.get_secret_value()}"},
        )
        response.raise_for_status()
        body = response.json()
        url = (body.get("raw") or {}).get("download_url")
        if not isinstance(url, str) or not url.startswith("https://"):
            raise RuntimeError("Resend gave no https download link for the raw message")
    raw = bytearray()
    async with (
        httpx2.AsyncClient(transport=TRANSPORT, timeout=TIMEOUT) as downloader,
        downloader.stream("GET", url) as download,
    ):
        download.raise_for_status()
        async for chunk in download.aiter_bytes():
            raw += chunk
            if len(raw) > limit:
                del raw[limit + 1 :]
                break
    authentication = body.get("authentication") or {}
    dmarc = authentication.get("dmarc")
    if isinstance(dmarc, dict):
        dmarc = dmarc.get("result")
    return Received(bytes(raw), dmarc if dmarc in ("pass", "fail") else "unknown")
