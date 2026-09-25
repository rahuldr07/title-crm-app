from collections.abc import Iterator
from datetime import timedelta
from uuid import UUID, uuid7

import pytest
import tink
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.conftest import provision
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.main import create_app
from titlecrm.modules.auth import passwords
from titlecrm.modules.auth import router as sign_in_router
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE
from titlecrm.modules.auth.flows import issue_session
from titlecrm.modules.auth.models import Account, AccountSession
from titlecrm.modules.auth.passwords import hash_password

PASSWORD = "lantern orbit mangrove quietly"
PEPPER = "p" * 32


@pytest.fixture
def client(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    monkeypatch.setenv("TITLECRM_ALLOWED_ORIGINS", '["https://app.titlecrm.example"]')
    settings.cache_clear()
    with TestClient(create_app(), base_url="https://testserver") as served:
        yield served
    settings.cache_clear()


async def account(engine: AsyncEngine, tenant: UUID, email: str) -> UUID:
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)
    async with transaction(engine, ctx) as scoped:
        made = Account(
            id=uuid7(),
            tenant_id=tenant,
            email=email,
            name="Asha Rao",
            password_hash=await hash_password(PASSWORD),
        )
        scoped.db.add(made)
    return made.id


async def signed_in(engine: AsyncEngine, tenant: UUID, who: UUID) -> str:
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(who), tenant_id=tenant)
    async with transaction(engine, ctx) as scoped:
        return await issue_session(scoped, who, "password+totp", "pytest")


def events(owner: Engine, kind: str) -> int:
    with owner.connect() as db:
        return db.execute(
            text("SELECT count(*) FROM security_events WHERE kind = :kind"), {"kind": kind}
        ).scalar_one()


async def test_a_right_password_opens_a_second_factor_challenge(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"asha-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    before = events(owner, "sign_in.password_ok")
    response = client.post(
        "/api/auth/sign-in/password", json={"email": email.upper(), "password": PASSWORD}
    )
    assert response.json() == {"next": "second_factor"}
    assert CHALLENGE_COOKIE in response.cookies
    assert COOKIE not in response.cookies
    assert events(owner, "sign_in.password_ok") == before + 1


async def test_a_wrong_password_and_an_unknown_email_look_the_same(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"ravi-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    before = events(owner, "sign_in.failed")
    wrong = client.post("/api/auth/sign-in/password", json={"email": email, "password": "nope"})
    unknown = client.post(
        "/api/auth/sign-in/password", json={"email": f"x-{tenant.hex}@nowhere", "password": "nope"}
    )
    assert (wrong.status_code, wrong.json()["detail"]) == (
        unknown.status_code,
        unknown.json()["detail"],
    )
    assert wrong.json()["code"] == "auth.sign_in_failed"
    assert events(owner, "sign_in.failed") == before + 2


async def test_an_email_in_two_companies_asks_which_only_after_the_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = f"shared-{tenant.hex}@acme.example"
    other = await provision(company_engine)
    await account(company_engine, tenant, email)
    await account(company_engine, other, email)
    wrong = client.post("/api/auth/sign-in/password", json={"email": email, "password": "nope"})
    both = client.post("/api/auth/sign-in/password", json={"email": email, "password": PASSWORD})
    chosen = client.post(
        "/api/auth/sign-in/password",
        json={"email": email, "password": PASSWORD, "company": f"co-{other.hex}"},
    )
    assert wrong.status_code == 401
    assert (both.status_code, both.json()["code"]) == (409, "auth.choose_company")
    assert chosen.json() == {"next": "second_factor"}


async def test_a_session_cookie_identifies_its_account_and_company(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"me-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    assert client.get("/api/auth/me").json() == {"account_id": str(who), "tenant_id": str(tenant)}


async def test_no_cookie_or_a_revoked_one_is_signed_out(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"
    who = await account(company_engine, tenant, f"gone-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    token = client.get("/api/auth/csrf").json()["token"]
    assert client.post("/api/auth/sign-out", headers={"x-csrf-token": token}).status_code == 200
    assert client.get("/api/auth/me").json()["code"] == "auth.signed_out"


async def age(owner: Engine, tenant: UUID, idle: timedelta) -> None:
    with owner.begin() as db:
        db.execute(
            update(AccountSession)
            .where(AccountSession.tenant_id == tenant)
            .values(last_seen_at=AccountSession.last_seen_at - idle)
        )


async def test_an_idle_session_expires_after_fifteen_minutes(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"idle-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    await age(owner, tenant, timedelta(minutes=16))
    assert client.get("/api/auth/me").json()["code"] == "auth.session_expired"


async def test_a_poll_does_not_keep_a_session_alive(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"poll-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    await age(owner, tenant, timedelta(minutes=10))
    client.get("/api/auth/me", headers={"x-poll": "1"})
    await age(owner, tenant, timedelta(minutes=6))
    assert client.get("/api/auth/me").json()["code"] == "auth.session_expired"


async def test_a_state_change_needs_the_session_bound_token(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"csrf-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    refused = client.post("/api/auth/sign-out", headers={"x-csrf-token": "forged"})
    assert (refused.status_code, refused.json()["code"]) == (403, "auth.csrf")


def test_a_request_from_another_site_is_refused(client: TestClient) -> None:
    body = {"email": "a@b.example", "password": PASSWORD}
    foreign = client.post(
        "/api/auth/sign-in/password", json=body, headers={"sec-fetch-site": "cross-site"}
    )
    elsewhere = client.post(
        "/api/auth/sign-in/password", json=body, headers={"origin": "https://evil.example"}
    )
    ours = client.post(
        "/api/auth/sign-in/password",
        json=body,
        headers={"origin": "https://app.titlecrm.example", "sec-fetch-site": "same-origin"},
    )
    assert [foreign.json()["code"], elsewhere.json()["code"]] == ["auth.cross_site"] * 2
    assert ours.json()["code"] == "auth.sign_in_failed"


async def test_a_sixth_session_retires_the_oldest(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"many-{tenant.hex}@acme.example")
    for _ in range(6):
        await signed_in(company_engine, tenant, who)
    with owner.connect() as db:
        live = db.execute(
            select(AccountSession.id).where(
                AccountSession.account_id == who, AccountSession.revoked_at.is_(None)
            )
        ).all()
    assert len(live) == 5


def test_a_nul_byte_in_any_field_is_invalid_input_not_a_crash(client: TestClient) -> None:
    for body in (
        {"email": "a\x00@b.example", "password": PASSWORD},
        {"email": "a@b.example", "password": "p\x00"},
        {"email": "a@b.example", "password": PASSWORD, "company": "\x00"},
    ):
        response = client.post("/api/auth/sign-in/password", json=body)
        assert (response.status_code, response.json()["code"]) == (422, "invalid")


def test_production_will_not_start_without_its_sign_in_secrets(
    app_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    master = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", keysets.serialize(master, secret_key_access.TOKEN))
    monkeypatch.delenv("TITLECRM_PASSWORD_PEPPER", raising=False)
    monkeypatch.delenv("TITLECRM_SESSION_SECRET", raising=False)
    settings.cache_clear()
    crypto.master.cache_clear()
    with pytest.raises(RuntimeError, match="TITLECRM_SESSION_SECRET"), TestClient(create_app()):
        pass
    settings.cache_clear()
    crypto.master.cache_clear()


async def test_every_sign_in_costs_the_same_number_of_hashes(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    email = f"count-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    await account(company_engine, await provision(company_engine), email)
    calls: list[int] = []
    real = sign_in_router.verify_password

    async def counted(password: str, stored: str | None) -> tuple[bool, str | None]:
        calls.append(1)
        return await real(password, stored)

    monkeypatch.setattr(sign_in_router, "verify_password", counted)
    counts = []
    for who in (f"none-{tenant.hex}@x.example", email):
        calls.clear()
        client.post("/api/auth/sign-in/password", json={"email": who, "password": "nope"})
        counts.append(len(calls))
    assert counts == [sign_in_router.VERIFIES, sign_in_router.VERIFIES]


async def test_an_outdated_hash_is_replaced_at_sign_in(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = f"old-{tenant.hex}@acme.example"
    monkeypatch.setattr(passwords, "HASHER", type(passwords.HASHER)(time_cost=2))
    await account(company_engine, tenant, email)
    monkeypatch.undo()
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    client.post("/api/auth/sign-in/password", json={"email": email, "password": PASSWORD})
    with owner.connect() as db:
        stored = db.execute(
            select(Account.password_hash).where(Account.email == email)
        ).scalar_one()
    assert "t=3" in (stored or "")


async def test_a_failed_sign_in_is_logged_in_the_accounts_company(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"fail-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    client.post("/api/auth/sign-in/password", json={"email": email, "password": "nope"})
    with owner.connect() as db:
        row = db.execute(
            text(
                "SELECT account_id, detail FROM security_events"
                " WHERE tenant_id = :tenant AND kind = 'sign_in.failed'"
            ),
            {"tenant": tenant},
        ).one()
    assert row.account_id == who
    assert "client" in row.detail


async def test_a_non_ascii_csrf_header_is_refused_not_a_crash(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"latin-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    refused = client.post("/api/auth/sign-out", headers=[(b"x-csrf-token", b"\xe9")])
    assert refused.status_code == 403


async def test_a_company_cannot_write_security_events_into_another(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    other = await provision(company_engine)
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)
    with pytest.raises(Exception, match="another company"):
        async with transaction(company_engine, ctx) as scoped:
            await scoped.db.execute(
                text("SELECT record_security_event(:t, NULL, 'x', '{}'::jsonb)"), {"t": other}
            )


@pytest.mark.parametrize(
    ("extra", "missing"),
    [
        (
            {"TITLECRM_SESSION_SECRET": "short", "TITLECRM_PASSWORD_PEPPER": "p" * 32},
            "SESSION_SECRET",
        ),
        (
            {"TITLECRM_SESSION_SECRET": "s" * 32, "TITLECRM_PASSWORD_PEPPER": "p" * 32},
            "ALLOWED_ORIGINS",
        ),
    ],
)
def test_production_needs_long_secrets_and_its_origins(
    app_url: str, monkeypatch: pytest.MonkeyPatch, extra: dict[str, str], missing: str
) -> None:
    master = tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM)
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", keysets.serialize(master, secret_key_access.TOKEN))
    monkeypatch.delenv("TITLECRM_ALLOWED_ORIGINS", raising=False)
    for name, value in extra.items():
        monkeypatch.setenv(name, value)
    settings.cache_clear()
    crypto.master.cache_clear()
    with pytest.raises(RuntimeError, match=missing), TestClient(create_app()):
        pass
    settings.cache_clear()
    crypto.master.cache_clear()
