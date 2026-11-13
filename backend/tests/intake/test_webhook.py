import base64
import json
import logging
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine
from starlette.requests import Request
from starlette.responses import PlainTextResponse
from starlette.types import Receive, Scope, Send

from tests.company.test_company import problem
from tests.intake.conftest import FIXTURES, acting, address_of, drafts, extract_all
from titlecrm.core.config import settings
from titlecrm.core.inbound import sign, signed
from titlecrm.core.middleware import BodyLimitMiddleware

Served = tuple[FastAPI, TestClient]
HOOK = "/hooks/v1/inbound/generic"
SECRET = "an inbound signing secret of some length"
RAW = (FIXTURES / "plain_full.eml").read_bytes()


@pytest.fixture
def secret(monkeypatch: pytest.MonkeyPatch, stored: Path) -> str:
    monkeypatch.setenv("TITLECRM_INBOUND_SIGNING_SECRET", SECRET)
    settings.cache_clear()
    return SECRET


def event(recipient: str, event_id: str = "evt-1", raw: bytes = RAW) -> bytes:
    return json.dumps(
        {"event_id": event_id, "recipient": recipient, "raw_mime": base64.b64encode(raw).decode()}
    ).encode()


def post(
    http: TestClient,
    body: bytes,
    *,
    secret: str = SECRET,
    offset: float = 0,
    path: str = HOOK,
    **headers: Any,
) -> Any:
    stamp = str(int(time.time() + offset))
    sent = {
        "content-type": "application/json",
        "x-titlecrm-timestamp": stamp,
        "x-titlecrm-signature": sign(secret.encode(), stamp, body),
        "origin": "https://mail-provider.example",
        "sec-fetch-site": "cross-site",
        **headers,
    }
    return http.post(path, content=body, headers={k: v for k, v in sent.items() if v is not None})


async def test_a_signed_event_becomes_a_draft_without_a_session(
    served: Served, tenant: UUID, company_engine: AsyncEngine, secret: str
) -> None:
    _, http = served
    recipient = await address_of(company_engine, tenant)
    answered = post(http, event(recipient))
    assert (answered.status_code, answered.json()) == (200, {"received": True})
    assert post(http, event(recipient)).json() == {"received": True}
    await extract_all(company_engine, tenant)
    [draft] = drafts(acting(served, tenant))
    assert draft["client_file_number"] == "KS-2026-1184"
    assert draft["message"]["to_address"] == recipient


async def test_an_unknown_recipient_gets_the_same_answer_as_a_known_one(
    served: Served, tenant: UUID, company_engine: AsyncEngine, secret: str
) -> None:
    _, http = served
    known = post(http, event(await address_of(company_engine, tenant), "evt-known"))
    unknown = post(http, event("nobody-abcdefghjkmn@intake.titlecrm.localhost", "evt-unknown"))
    assert (unknown.status_code, unknown.json()) == (known.status_code, known.json())
    assert (unknown.status_code, unknown.json()) == (200, {"received": True})


@pytest.mark.parametrize(
    "broken",
    [
        {"x-titlecrm-signature": None},
        {"x-titlecrm-timestamp": None},
        {"x-titlecrm-signature": "v1=" + "0" * 64},
        {"x-titlecrm-signature": "not a signature"},
        {"x-titlecrm-signature": ""},
        {"x-titlecrm-timestamp": "yesterday"},
        {"x-titlecrm-timestamp": "99999999999999999999"},
        {"secret": "some other secret"},
        {"offset": -330},
        {"offset": 330},
    ],
)
async def test_a_bad_missing_or_stale_signature_is_refused(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    secret: str,
    broken: dict[str, Any],
) -> None:
    _, http = served
    refused = post(http, event(await address_of(company_engine, tenant)), **broken)
    assert problem(refused) == (401, "intake.bad_signature")
    await extract_all(company_engine, tenant)
    assert drafts(acting(served, tenant)) == []


async def test_a_signature_covers_the_timestamp_and_the_exact_body(
    served: Served, tenant: UUID, company_engine: AsyncEngine, secret: str
) -> None:
    _, http = served
    body = event(await address_of(company_engine, tenant))
    old = str(int(time.time()) - 200)
    replayed = post(
        http,
        body,
        **{
            "x-titlecrm-timestamp": str(int(time.time())),
            "x-titlecrm-signature": sign(SECRET.encode(), old, body),
        },
    )
    assert problem(replayed) == (401, "intake.bad_signature")
    stamp = str(int(time.time()))
    tampered = post(
        http, body + b" ", **{"x-titlecrm-signature": sign(SECRET.encode(), stamp, body)}
    )
    assert problem(tampered) == (401, "intake.bad_signature")
    assert post(http, body, offset=-200).status_code == 200


def test_the_signature_check_itself() -> None:
    now = datetime(2026, 11, 12, 12, 0, tzinfo=UTC)
    stamp = str(int(now.timestamp()))
    good = sign(b"k", stamp, b"body")
    assert good.startswith("v1=")
    assert len(good) == 67
    assert signed(b"k", stamp, good, b"body", now)
    assert signed(b"k", stamp, good, b"body", now + timedelta(minutes=5))
    assert not signed(b"k", stamp, good, b"body", now + timedelta(minutes=5, seconds=1))
    assert not signed(b"k", stamp, good, b"body", now - timedelta(minutes=5, seconds=1))
    assert not signed(b"other", stamp, good, b"body", now)
    assert not signed(b"k", stamp, good, b"other", now)
    assert not signed(b"k", stamp, good.upper(), b"body", now)
    assert not signed(b"k", None, good, b"body", now)
    assert not signed(b"k", stamp, None, b"body", now)
    assert not signed(b"k", "١٢٣", good, b"body", now)
    assert not signed(b"k", stamp, "v1=é", b"body", now)


async def test_the_hook_is_absent_without_a_secret_or_for_an_unknown_provider(
    served: Served, tenant: UUID, company_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    _, http = served
    body = event(await address_of(company_engine, tenant))
    assert problem(post(http, body)) == (404, "intake.hook_not_found")
    monkeypatch.setenv("TITLECRM_INBOUND_SIGNING_SECRET", SECRET)
    settings.cache_clear()
    assert problem(post(http, body, path="/hooks/v1/inbound/resend")) == (
        404,
        "intake.hook_not_found",
    )
    assert post(http, body).status_code == 200


@pytest.mark.parametrize(
    "body",
    [
        b"",
        b"not json",
        b"[]",
        json.dumps({"event_id": "e", "recipient": "a@b.example"}).encode(),
        json.dumps({"event_id": "e", "recipient": "a@b.example", "raw_mime": "***"}).encode(),
        json.dumps({"event_id": "", "recipient": "a@b.example", "raw_mime": "aGk="}).encode(),
        json.dumps({"event_id": "e\x00", "recipient": "a@b.example", "raw_mime": "aGk="}).encode(),
        json.dumps(
            {"event_id": "x" * 201, "recipient": "a@b.example", "raw_mime": "aGk="}
        ).encode(),
    ],
)
def test_a_signed_but_malformed_event_is_refused(served: Served, secret: str, body: bytes) -> None:
    _, http = served
    assert problem(post(http, body)) == (422, "intake.bad_event")


def test_a_signed_event_must_be_json(served: Served, secret: str) -> None:
    _, http = served
    refused = post(http, event("a@b.example"), **{"content-type": "text/plain"})
    assert problem(refused) == (422, "intake.not_json")


async def test_the_body_is_never_logged(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    secret: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    _, http = served
    recipient = await address_of(company_engine, tenant)
    with caplog.at_level(logging.DEBUG):
        post(http, event(recipient))
        post(http, event("nobody-abcdefghjkmn@intake.titlecrm.localhost", "evt-2"))
        post(http, event(recipient), secret="wrong")
    assert "intake" in caplog.text
    for private in ("KS-2026-1184", "Maple", "keystonesettlement", recipient, SECRET):
        assert private not in caplog.text


def test_only_hooks_may_send_a_large_body() -> None:
    async def echo(scope: Scope, receive: Receive, send: Send) -> None:
        body = await Request(scope, receive).body()
        await PlainTextResponse(str(len(body)))(scope, receive, send)

    client = TestClient(BodyLimitMiddleware(echo, limit=4, hooks=16))
    assert client.post("/api/x", content=b"12345").status_code == 413
    assert client.post("/hooks/v1/inbound/generic", content=b"1" * 16).text == "16"
    assert client.post("/hooks/v1/inbound/generic", content=b"1" * 17).status_code == 413
    assert client.post("/api/hooks/v1/x", content=b"12345").status_code == 413
