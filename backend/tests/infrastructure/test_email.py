import json
from email.message import EmailMessage

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import ORIGIN, RP_ID, master_keyset
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.infrastructure import email, pwned
from titlecrm.main import create_app

MESSAGE = email.Message(to="asha@acme.example", subject="Hello", text="Body", key="auth-email/0192")
SENDER = "Title CRM <no-reply@titlecrm.example>"


def settle(monkeypatch: pytest.MonkeyPatch, environment: str, **values: str) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", environment)
    monkeypatch.setenv("TITLECRM_DATABASE_URL", "postgresql://app@localhost/titlecrm")
    for name in ("TITLECRM_EMAIL_FROM", "TITLECRM_RESEND_API_KEY", "TITLECRM_SMTP_URL"):
        monkeypatch.delenv(name, raising=False)
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    settings.cache_clear()


@pytest.fixture(autouse=True)
def fresh_settings() -> None:
    email.OUTBOX.clear()
    settings.cache_clear()


async def test_outside_calls_refuse_to_run_inside_a_transaction(
    company_engine: AsyncEngine, ctx: RequestContext
) -> None:
    async with transaction(company_engine, ctx):
        with pytest.raises(RuntimeError, match="transaction open"):
            await pwned.breached("correct horse battery staple")
        with pytest.raises(RuntimeError, match="transaction open"):
            await email.send(MESSAGE)


async def test_resend_gets_the_idempotency_key_sender_and_text(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settle(
        monkeypatch,
        "production",
        TITLECRM_EMAIL_FROM=SENDER,
        TITLECRM_RESEND_API_KEY="re_secret",
    )
    seen: list[httpx2.Request] = []

    def answer(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(200, json={"id": "re_0192"})

    monkeypatch.setattr(email, "TRANSPORT", httpx2.MockTransport(answer))
    assert await email.send(MESSAGE) == "re_0192"
    [request] = seen
    assert (str(request.url), request.headers["authorization"]) == (
        email.RESEND,
        "Bearer re_secret",
    )
    assert request.headers["idempotency-key"] == "auth-email/0192"
    assert json.loads(request.content) == {
        "from": SENDER,
        "to": ["asha@acme.example"],
        "subject": "Hello",
        "text": "Body",
    }
    assert list(email.OUTBOX) == []
    settings.cache_clear()


async def test_without_an_api_key_the_console_backend_keeps_the_message_in_development_and_test(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for environment in ("development", "test"):
        settle(monkeypatch, environment)
        email.OUTBOX.clear()
        assert await email.send(MESSAGE) == "console:auth-email/0192"
        assert list(email.OUTBOX) == [MESSAGE]
    settings.cache_clear()


async def test_outside_development_a_missing_key_fails_the_send(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settle(monkeypatch, "staging", TITLECRM_EMAIL_FROM=SENDER)
    with pytest.raises(RuntimeError, match="TITLECRM_RESEND_API_KEY"):
        await email.send(MESSAGE)
    assert list(email.OUTBOX) == []
    settings.cache_clear()


async def test_development_with_an_smtp_url_hands_the_message_to_that_server(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    settle(monkeypatch, "development", TITLECRM_SMTP_URL="smtp://localhost:1025")
    sent: list[tuple[str, str, email.Message]] = []

    def deliver(url: str, sender: str, message: email.Message) -> None:
        sent.append((url, sender, message))

    monkeypatch.setattr(email, "deliver_smtp", deliver)
    assert await email.send(MESSAGE) == "smtp:auth-email/0192"
    assert sent == [("smtp://localhost:1025", email.DEV_SENDER, MESSAGE)]
    assert list(email.OUTBOX) == []
    settings.cache_clear()


async def test_an_smtp_url_is_ignored_in_test_and_refused_as_a_way_past_resend(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    def refuse(url: str, sender: str, message: email.Message) -> None:
        pytest.fail("no SMTP outside development")

    monkeypatch.setattr(email, "deliver_smtp", refuse)
    settle(monkeypatch, "test", TITLECRM_SMTP_URL="smtp://localhost:1025")
    assert await email.send(MESSAGE) == "console:auth-email/0192"
    settle(monkeypatch, "production", TITLECRM_SMTP_URL="smtp://localhost:1025")
    with pytest.raises(RuntimeError, match="TITLECRM_RESEND_API_KEY"):
        await email.send(MESSAGE)
    settings.cache_clear()


def test_the_smtp_message_carries_sender_recipient_subject_and_key(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    addresses: list[tuple[str, int]] = []
    mails: list[EmailMessage] = []

    class Server:
        def __init__(self, host: str, port: int, timeout: float) -> None:
            addresses.append((host, port))

        def __enter__(self) -> Server:
            return self

        def __exit__(self, *_: object) -> None:
            return None

        def send_message(self, mail: EmailMessage) -> None:
            mails.append(mail)

    monkeypatch.setattr(email.smtplib, "SMTP", Server)
    email.deliver_smtp("smtp://mail:1025", SENDER, MESSAGE)
    assert addresses == [("mail", 1025)]
    [mail] = mails
    assert (mail["From"], mail["To"], mail["Subject"], mail["X-Idempotency-Key"]) == (
        SENDER,
        "asha@acme.example",
        "Hello",
        "auth-email/0192",
    )
    with pytest.raises(RuntimeError, match="smtp://"):
        email.deliver_smtp("http://mail:1025", SENDER, MESSAGE)


@pytest.mark.parametrize(
    ("values", "named"),
    [
        ({"TITLECRM_APP_BASE_URL": "http://app.titlecrm.example"}, "TITLECRM_APP_BASE_URL"),
        (
            {
                "TITLECRM_APP_BASE_URL": f"{ORIGIN}/",
                "TITLECRM_EMAIL_FROM": SENDER,
                "TITLECRM_RESEND_API_KEY": "re_secret",
            },
            "TITLECRM_APP_BASE_URL",
        ),
        ({"TITLECRM_APP_BASE_URL": ORIGIN}, "TITLECRM_EMAIL_FROM, TITLECRM_RESEND_API_KEY"),
    ],
)
def test_staging_refuses_to_start_without_base_url_sender_or_resend_key(
    app_url: str, monkeypatch: pytest.MonkeyPatch, values: dict[str, str], named: str
) -> None:
    settle(monkeypatch, "staging", **values)
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "p" * 32)
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "s" * 32)
    monkeypatch.setenv("TITLECRM_ALLOWED_ORIGINS", f'["{ORIGIN}"]')
    monkeypatch.setenv("TITLECRM_PASSKEY_RP_ID", RP_ID)
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", "10.0.0.0/8")
    settings.cache_clear()
    crypto.master.cache_clear()
    with pytest.raises(RuntimeError, match=named), TestClient(create_app()):
        pass
    settings.cache_clear()
    crypto.master.cache_clear()
