import json
from uuid import UUID, uuid7

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, table, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import account, deliver, link_token
from tests.auth.test_links import forgot, mails
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.infrastructure import email
from titlecrm.modules.auth import jobs, links
from titlecrm.modules.auth.flows import company_of
from titlecrm.modules.auth.models import AccountLink, AuthEmail
from titlecrm.modules.auth.rules import LinkPurpose

SEARCHED = (
    ("public", "account_links"),
    ("public", "auth_emails"),
    ("public", "security_events"),
    ("public", "audit_log"),
    ("procrastinate", "procrastinate_jobs"),
)


def work(engine: AsyncEngine, tenant: UUID) -> Work:
    ctx = RequestContext(scope=Scope.TENANT, actor=SystemActor("auth.send_email"), tenant_id=tenant)
    return Work(ctx, engine)


def production(monkeypatch: pytest.MonkeyPatch, key: str | None) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_EMAIL_FROM", "Title CRM <no-reply@titlecrm.example>")
    if key is not None:
        monkeypatch.setenv("TITLECRM_RESEND_API_KEY", key)
    settings.cache_clear()


async def requested(client: TestClient, engine: AsyncEngine, tenant: UUID) -> UUID:
    who = await account(engine, tenant, f"mail-{tenant.hex}@acme.example")
    assert forgot(client, f"mail-{tenant.hex}@acme.example").status_code == 202
    return who


async def test_the_email_job_sends_the_frozen_body_with_the_token_and_forgets_it(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await requested(client, company_engine, tenant)
    token = await link_token(company_engine, owner, who)
    [row] = mails(owner, who)
    assert (row.sent_at is not None, row.sealed_token) == (True, None)
    assert row.provider_id == f"console:auth-email/{row.id}"
    assert "#[[token]]" in row.body
    [message] = list(email.OUTBOX)
    assert (message.to, message.key) == (row.to_address, f"auth-email/{row.id}")
    assert message.text == row.body.replace("[[token]]", token)


async def test_a_retried_email_job_sends_identical_content_under_the_same_key(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    who = await requested(client, company_engine, tenant)
    [row] = mails(owner, who)
    production(monkeypatch, "re_secret")
    seen: list[httpx2.Request] = []

    def flaky(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(500 if len(seen) == 1 else 200, json={"id": "re_1"})

    monkeypatch.setattr(email, "TRANSPORT", httpx2.MockTransport(flaky))
    with pytest.raises(httpx2.HTTPStatusError):
        await jobs.send_email(work(company_engine, tenant), row.id)
    [kept] = mails(owner, who)
    assert (kept.sent_at, kept.sealed_token is not None) == (None, True)
    await jobs.send_email(work(company_engine, tenant), row.id)
    first, second = seen
    assert first.headers["idempotency-key"] == second.headers["idempotency-key"]
    assert json.loads(first.content) == json.loads(second.content)
    [sent] = mails(owner, who)
    assert (sent.provider_id, sent.sealed_token) == ("re_1", None)
    settings.cache_clear()


async def test_a_job_for_a_sent_row_does_nothing(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await requested(client, company_engine, tenant)
    await deliver(company_engine, owner, who)
    [row] = mails(owner, who)
    await jobs.send_email(work(company_engine, tenant), row.id)
    await jobs.send_email(work(company_engine, tenant), uuid7())
    assert len(email.OUTBOX) == 1


async def test_outside_development_a_missing_key_fails_the_send_and_keeps_the_row_unsent(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    who = await requested(client, company_engine, tenant)
    [row] = mails(owner, who)
    monkeypatch.delenv("TITLECRM_RESEND_API_KEY", raising=False)
    production(monkeypatch, None)
    with pytest.raises(RuntimeError, match="TITLECRM_RESEND_API_KEY"):
        await jobs.send_email(work(company_engine, tenant), row.id)
    [kept] = mails(owner, who)
    assert (kept.sent_at, kept.sealed_token is not None) == (None, True)
    settings.cache_clear()


def mentions(owner: Engine, token: str) -> dict[str, int]:
    with owner.connect() as db:
        found = {
            name: db.execute(
                select(func.count())
                .select_from(table(name, schema=schema).alias("t"))
                .where(text("t::text LIKE :token")),
                {"token": f"%{token}%"},
            ).scalar_one()
            for schema, name in SEARCHED
        }
    return found


async def test_the_raw_token_appears_nowhere_in_the_database(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await requested(client, company_engine, tenant)
    token = await link_token(company_engine, owner, who)
    assert client.post("/api/auth/links/check", json={"token": token}).status_code == 200
    assert set(mentions(owner, token).values()) == {0}


async def test_rolling_back_a_link_leaves_no_email_row_and_no_job(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, client: TestClient
) -> None:
    who = await account(company_engine, tenant, f"undo-{tenant.hex}@acme.example")

    async def half_done() -> None:
        async with transaction(company_engine, company_of(tenant, who)) as ctx:
            await links.send_link(ctx, who, LinkPurpose.RESET, "undo@acme.example", "Undo")
            raise LookupError

    with pytest.raises(LookupError):
        await half_done()
    with owner.connect() as db:
        counts = [
            db.execute(
                select(func.count()).select_from(model).where(model.account_id == who)
            ).scalar_one()
            for model in (AccountLink, AuthEmail)
        ]
        queued = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE args ->> 'tenant_id' = :tenant"
            ),
            {"tenant": str(tenant)},
        ).scalar_one()
    assert (counts, queued) == ([0, 0], 0)
