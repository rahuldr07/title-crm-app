import base64
import hashlib
import hmac
import json
import time
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import SecretStr, ValidationError
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision, run_jobs
from tests.intake.conftest import (
    FIXTURES,
    acting,
    address_of,
    company,
    deliver,
    drafts,
    extract_all,
)
from tests.intake.test_history import events, handled_events, queued, steps
from tests.intake.test_receive import mail, rows
from titlecrm.core.config import Settings, settings
from titlecrm.core.database import transaction
from titlecrm.core.inbound import svix_signed
from titlecrm.core.models import InboundEvent
from titlecrm.infrastructure import email
from titlecrm.modules.intake import jobs, parsing
from titlecrm.modules.intake.models import IntakeAddress, MessageStatus
from titlecrm.modules.intake.receiving import Outcome, Unfetched, record_unfetched
from titlecrm.modules.intake.schemas import ResendMail

Served = tuple[FastAPI, TestClient]
HOOK = "/hooks/v1/inbound/resend"
DRAFTS = "/api/intake/drafts"
SECRET = "whsec_" + base64.b64encode(b"a svix signing secret of some length").decode()
KEY = "a constant key for the tests"
RAW = (FIXTURES / "plain_full.eml").read_bytes()
SENDER = "Karen Doyle <orders@keystonesettlement.example>"
SUBJECT = "New Order - File # KS-2026-1184 - 412 Maple Ave, Doylestown, PA 18901"


class Resend:
    def __init__(self) -> None:
        self.requests: list[httpx2.Request] = []
        self.status = 200
        self.raw = RAW
        self.dmarc = "pass"
        self.download = "https://files.resend.example/raw/{id}"
        self.secret: str | None = SECRET

    def answer(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if request.url.host != "api.resend.com":
            return httpx2.Response(200, content=self.raw)
        if self.status != 200:
            return httpx2.Response(self.status)
        email_id = request.url.path.rsplit("/", 1)[-1]
        return httpx2.Response(
            200,
            json={
                "id": email_id,
                "raw": {"download_url": self.download.format(id=email_id)},
                "authentication": {"dmarc": self.dmarc},
            },
        )

    def configured(self) -> Any:
        return settings().model_copy(
            update={
                "resend_webhook_secret": SecretStr(self.secret) if self.secret else None,
                "resend_api_key": SecretStr(KEY),
            }
        )


@pytest.fixture
def resend(monkeypatch: pytest.MonkeyPatch) -> Resend:
    fake = Resend()
    monkeypatch.setattr("titlecrm.modules.intake.router.settings", fake.configured)
    monkeypatch.setattr("titlecrm.infrastructure.email.settings", fake.configured)
    monkeypatch.setattr(email, "TRANSPORT", httpx2.MockTransport(fake.answer))
    return fake


def signature(body: bytes, svix_id: str, stamp: str, secret: str = SECRET) -> str:
    key = base64.b64decode(secret.removeprefix("whsec_"))
    mac = hmac.new(key, f"{svix_id}.{stamp}.".encode() + body, hashlib.sha256).digest()
    return "v1," + base64.b64encode(mac).decode()


def hook(recipient: str, email_id: str = "em_1", **data: Any) -> bytes:
    return json.dumps(
        {
            "type": "email.received",
            "data": {
                "email_id": email_id,
                "from": SENDER,
                "to": [recipient],
                "received_for": [recipient],
                "subject": SUBJECT,
                **data,
            },
        }
    ).encode()


def post(
    http: TestClient,
    body: bytes,
    *,
    svix_id: str = "msg_1",
    signing: tuple[str, float] = (SECRET, 0),
    sent: bytes | None = None,
    **headers: str | None,
) -> Any:
    secret, offset = signing
    stamp = str(int(time.time() + offset))
    found = {
        "content-type": "application/json",
        "svix-id": svix_id,
        "svix-timestamp": stamp,
        "svix-signature": signature(body, svix_id, stamp, secret),
        "origin": "https://resend.example",
        "sec-fetch-site": "cross-site",
        **headers,
    }
    return http.post(
        HOOK,
        content=sent if sent is not None else body,
        headers={k: v for k, v in found.items() if v is not None},
    )


async def webhook_events(engine: AsyncEngine, tenant: UUID) -> list[tuple[str, bool]]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        found = await ctx.db.execute(
            select(InboundEvent.event_id, InboundEvent.handled_at)
            .where(InboundEvent.provider == "resend.webhook")
            .order_by(InboundEvent.id)
        )
        return [(event_id, handled is not None) for event_id, handled in found]


def rejected(owner: Engine) -> int:
    with owner.connect() as db:
        return db.execute(
            text("SELECT count(*) FROM security_events WHERE kind = 'intake.rejected'")
        ).scalar_one()


def reschedule(owner: Engine) -> None:
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE procrastinate.procrastinate_jobs SET scheduled_at = now()"
                " WHERE status = 'todo'"
            )
        )


async def run_to_the_end(engine: AsyncEngine, owner: Engine) -> None:
    for _ in range(6):
        await run_jobs(engine)
        reschedule(owner)
    await run_jobs(engine)


async def address_id(engine: AsyncEngine, tenant: UUID) -> UUID:
    await address_of(engine, tenant)
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        found = await ctx.db.execute(select(IntakeAddress.id).where(IntakeAddress.active))
        return found.scalar_one()


async def gave_up(
    http: TestClient, engine: AsyncEngine, tenant: UUID, owner: Engine, resend: Resend
) -> dict[str, Any]:
    resend.status = 503
    answered = post(http, hook(await address_of(engine, tenant)))
    assert answered.status_code == 200, answered.text
    await run_to_the_end(engine, owner)
    [draft] = drafts(http)
    return draft


@pytest.mark.usefixtures("jobs")
async def test_resend_signature_rules(
    served: Served, tenant: UUID, company_engine: AsyncEngine, resend: Resend
) -> None:
    _, http = served
    body = hook(await address_of(company_engine, tenant))
    resend.secret = None
    assert post(http, body).status_code == 404
    resend.secret = SECRET
    good = post(http, body)
    assert (good.status_code, good.json()) == (200, {"received": True})
    stamp = str(int(time.time()))
    both = f"v1,AAAA {signature(body, 'msg_2', stamp)}"
    assert (
        post(
            http, body, svix_id="msg_2", **{"svix-timestamp": stamp, "svix-signature": both}
        ).status_code
        == 200
    )
    for refused in (
        post(http, body, svix_id="msg_3", sent=body + b" "),
        post(
            http, body, svix_id="msg_4", signing=("whsec_" + base64.b64encode(b"other").decode(), 0)
        ),
        post(http, body, svix_id="msg_5", signing=(SECRET, -360)),
        post(http, body, svix_id="msg_6", **{"svix-id": None}),
        post(http, body, svix_id="msg_8", **{"svix-signature": None}),
        post(http, body, svix_id="msg_9", **{"svix-timestamp": None}),
    ):
        assert problem(refused) == (401, "intake.bad_signature")
    sent = json.dumps({"type": "email.sent", "data": {"email_id": "em_sent"}}).encode()
    assert post(http, sent, svix_id="msg_7").status_code == 200
    assert sorted(await webhook_events(company_engine, tenant)) == [
        ("msg_1", False),
        ("msg_2", False),
    ]
    await run_jobs(company_engine)


@pytest.mark.usefixtures("jobs")
async def test_a_signed_event_is_fetched_into_a_row(
    served: Served, tenant: UUID, company_engine: AsyncEngine, resend: Resend
) -> None:
    _, http = served
    assert post(http, hook(await address_of(company_engine, tenant))).status_code == 200
    assert await webhook_events(company_engine, tenant) == [("msg_1", False)]
    await run_jobs(company_engine)
    await extract_all(company_engine, tenant)
    [draft] = drafts(acting(served, tenant))
    assert draft["client_file_number"] == "KS-2026-1184"
    [message], _ = await rows(company_engine, tenant)
    assert (message.provider, message.dmarc) == ("resend", "pass")
    assert await webhook_events(company_engine, tenant) == [("msg_1", True)]


@pytest.mark.usefixtures("jobs")
async def test_a_repeated_webhook_makes_one_row(
    served: Served, tenant: UUID, company_engine: AsyncEngine, resend: Resend
) -> None:
    _, http = served
    body = hook(await address_of(company_engine, tenant))
    assert post(http, body).status_code == 200
    assert post(http, body).status_code == 200
    assert post(http, body, svix_id="msg_2").status_code == 200
    assert await webhook_events(company_engine, tenant) == [("msg_1", False), ("msg_2", False)]
    await run_jobs(company_engine)
    await extract_all(company_engine, tenant)
    messages, held = await rows(company_engine, tenant)
    assert len(messages) == len(held) == 1
    assert await webhook_events(company_engine, tenant) == [("msg_1", True), ("msg_2", True)]
    assert len(drafts(acting(served, tenant))) == 1
    assert len(resend.requests) == 4


@pytest.mark.usefixtures("jobs")
async def test_one_row_per_company_reached(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, resend: Resend
) -> None:
    other = await provision(company_engine)
    mine, theirs = await address_of(company_engine, tenant), await address_of(company_engine, other)
    before = rejected(owner)
    mail_for = ResendMail(
        email_id="em_two",
        received_for=[mine, theirs, "nobody@elsewhere.example"],
        to=[mine],
        sender=SENDER,
        subject=SUBJECT,
    )
    assert await jobs.take_resend(company_engine, "msg_two", mail_for) == 2
    assert await webhook_events(company_engine, tenant) == [("msg_two", False)]
    assert await webhook_events(company_engine, other) == [("msg_two", False)]
    assert rejected(owner) == before
    await run_jobs(company_engine)
    for company_id in (tenant, other):
        messages, held = await rows(company_engine, company_id)
        assert len(messages) == len(held) == 1
    assert len(resend.requests) == 4


@pytest.mark.usefixtures("jobs")
async def test_an_unknown_recipient_is_rejected_and_answered_200(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine, resend: Resend
) -> None:
    _, http = served
    before = rejected(owner)
    answered = post(http, hook("nobody-abcdefghjkmn@intake.titlecrm.localhost"))
    assert (answered.status_code, answered.json()) == (200, {"received": True})
    assert await webhook_events(company_engine, tenant) == []
    assert rejected(owner) == before + 1
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT detail FROM security_events WHERE kind = 'intake.rejected'"
                " ORDER BY created_at DESC, id DESC LIMIT 1"
            )
        ).scalar_one()
    assert logged["provider"] == "resend"


@pytest.mark.usefixtures("jobs")
async def test_an_unfetched_mail_is_a_row_and_try_again_fills_it(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine, resend: Resend
) -> None:
    http = acting(served, tenant)
    draft = await gave_up(http, company_engine, tenant, owner, resend)
    assert (draft["problem"], draft["message"]["from_address"], draft["message"]["subject"]) == (
        "not_fetched",
        "orders@keystonesettlement.example",
        SUBJECT,
    )
    [message], [held] = await rows(company_engine, tenant)
    assert (message.status, held.problem) == (MessageStatus.FAILED, "not_fetched")
    assert await webhook_events(company_engine, tenant) == [("msg_1", True)]
    resend.status = 200
    retried = http.post(f"{DRAFTS}/{draft['id']}/retry")
    assert retried.status_code == 200, retried.text
    assert queued(owner, tenant, "intake.fetch_resend") == 1
    assert http.post(f"{DRAFTS}/{draft['id']}/retry").status_code == 200
    assert queued(owner, tenant, "intake.fetch_resend") == 1
    await run_jobs(company_engine)
    await extract_all(company_engine, tenant)
    [filled] = drafts(http)
    assert (filled["id"], filled["problem"]) == (draft["id"], None)
    assert filled["client_file_number"] == "KS-2026-1184"
    kept = await steps(company_engine, tenant, message.id)
    assert kept.index(("received", "failed")) < kept.index(("received", "done"))
    assert ("retried", "done") in kept


@pytest.mark.usefixtures("jobs")
async def test_a_try_again_that_gives_up_again_keeps_one_row(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine, resend: Resend
) -> None:
    http = acting(served, tenant)
    draft = await gave_up(http, company_engine, tenant, owner, resend)
    assert http.post(f"{DRAFTS}/{draft['id']}/retry").status_code == 200
    await run_to_the_end(company_engine, owner)
    [message], [held] = await rows(company_engine, tenant)
    assert (message.status, held.problem) == (MessageStatus.FAILED, "not_fetched")
    assert (await steps(company_engine, tenant, message.id)).count(("received", "failed")) == 2
    found = await events(company_engine, tenant, message.id)
    assert found["received failed"]["reason"] == "not_fetched"


async def test_a_refetched_mail_that_came_already_is_not_doubled(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    await deliver(company_engine, tenant, "plain_full")
    recipient = await address_of(company_engine, tenant)
    async with transaction(company_engine, company(tenant)) as ctx:
        await record_unfetched(
            ctx,
            Unfetched(
                await address_id(company_engine, tenant),
                recipient,
                "em_late",
                SENDER,
                SUBJECT,
                "503",
            ),
        )
    receipt = await jobs.receive_message(
        company_engine, jobs.Envelope(recipient, RAW, "resend", "em_late")
    )
    assert receipt.outcome is Outcome.DUPLICATE
    found = {m.provider_event_id: m for m in (await rows(company_engine, tenant))[0]}
    assert found["em_late"].status is MessageStatus.DUPLICATE
    held = (await rows(company_engine, tenant))[1]
    assert sorted(d.status.value for d in held) == ["dismissed", "needs_review"]


async def test_the_key_never_goes_to_the_download_url(resend: Resend) -> None:
    found = await email.received("em_1", parsing.MAX_MESSAGE_BYTES)
    assert found.raw == RAW
    api, download = resend.requests
    assert api.headers["authorization"] == f"Bearer {KEY}"
    assert "authorization" not in download.headers
    resend.download = "http://files.resend.example/raw/{id}"
    with pytest.raises(RuntimeError, match="https download link"):
        await email.received("em_1", parsing.MAX_MESSAGE_BYTES)


@pytest.mark.usefixtures("jobs")
async def test_an_oversize_fetched_mail_is_too_large(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    resend: Resend,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(parsing, "MAX_MESSAGE_BYTES", 500)
    resend.raw = mail("<big@client.example>", "x" * 2000)
    _, http = served
    assert post(http, hook(await address_of(company_engine, tenant))).status_code == 200
    await run_jobs(company_engine)
    [_], [held] = await rows(company_engine, tenant)
    assert held.problem == "too_large"
    assert await handled_events(company_engine, tenant) == [True, True]


@pytest.mark.usefixtures("jobs")
async def test_the_dmarc_verdict_is_resends_never_the_header(
    served: Served, tenant: UUID, company_engine: AsyncEngine, resend: Resend
) -> None:
    resend.dmarc = "unknown"
    resend.raw = b"Authentication-Results: x; dmarc=pass\r\n" + RAW
    _, http = served
    assert post(http, hook(await address_of(company_engine, tenant))).status_code == 200
    await run_jobs(company_engine)
    [message], _ = await rows(company_engine, tenant)
    assert message.dmarc == "unknown"


@pytest.mark.usefixtures("jobs")
async def test_an_accepted_mail_is_delivered_after_the_address_rotates(
    served: Served, tenant: UUID, company_engine: AsyncEngine, resend: Resend
) -> None:
    _, http = served
    assert post(http, hook(await address_of(company_engine, tenant))).status_code == 200
    async with transaction(company_engine, company(tenant)) as ctx:
        held = await ctx.db.scalar(select(IntakeAddress).where(IntakeAddress.active))
        assert held is not None
        held.active = False
        held.rotated_at = ctx.now
    await run_jobs(company_engine)
    [message], _ = await rows(company_engine, tenant)
    assert message.provider == "resend"
    assert await webhook_events(company_engine, tenant) == [("msg_1", True)]


async def test_a_fetched_mail_nobody_took_is_not_marked_handled(
    company_engine: AsyncEngine, resend: Resend
) -> None:
    receipt = await jobs.receive_message(
        company_engine, jobs.Envelope("nobody@intake.titlecrm.localhost", RAW, "resend", "em_x")
    )
    assert receipt.outcome is Outcome.REJECTED


@pytest.mark.usefixtures("jobs")
async def test_other_signed_events_are_answered_without_looking_at_data(
    served: Served, tenant: UUID, company_engine: AsyncEngine, resend: Resend
) -> None:
    _, http = served
    for number, data in enumerate((None, "text", {"email_id": ""}, {"email_id": "../x"})):
        sent = json.dumps({"type": "email.delivered", "data": data}).encode()
        assert post(http, sent, svix_id=f"msg_o{number}").status_code == 200
    assert await webhook_events(company_engine, tenant) == []
    bad = json.dumps({"type": "email.received", "data": {"email_id": "../x"}}).encode()
    assert problem(post(http, bad, svix_id="msg_bad")) == (422, "intake.bad_event")


def test_a_bad_webhook_secret_fails_at_startup() -> None:
    base = settings().model_dump()
    for bad in ("plain", "whsec_", "whsec_!!!", "whsec_a"):
        with pytest.raises(ValidationError):
            Settings.model_validate({**base, "resend_webhook_secret": bad})
    assert Settings.model_validate({**base, "resend_webhook_secret": SECRET})
    assert not svix_signed("whsec_!!!", {"svix-id": "a"}, b"", datetime.now(UTC))


async def test_the_download_does_not_share_the_api_clients_cookies(resend: Resend) -> None:
    await email.received("em_1", parsing.MAX_MESSAGE_BYTES)
    _, download = resend.requests
    assert "cookie" not in download.headers
