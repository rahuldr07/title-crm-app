from datetime import timedelta
from uuid import UUID, uuid7

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, delete, select, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import (
    PASSWORD,
    account,
    breach_range,
    breached,
    events,
    guard,
    master_keyset,
    require_second_factor,
    signed_in,
)
from tests.conftest import provision
from tests.permissions.conftest import OWNER, TEAM_LEAD, company, join_role, second
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.main import create_app
from titlecrm.modules.auth import passwords
from titlecrm.modules.auth import sign_in as sign_in_router
from titlecrm.modules.auth.dependencies import CHALLENGE_COOKIE, COOKIE
from titlecrm.modules.auth.models import Account, AccountSession
from titlecrm.modules.permissions.models import BuiltinRole, Role, RoleGrant, RoleMember

PEPPER = "p" * 32
BALANCER = "10.0.0.0/8"


async def test_a_right_password_opens_a_second_factor_challenge(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    email = f"asha-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    before = events(owner, "sign_in.password_ok")
    plain = TestClient(client.app, base_url="https://testserver")
    response = plain.post(
        "/api/auth/sign-in/password", json={"email": email.upper(), "password": PASSWORD}
    )
    assert response.json() == {"next": "email_code", "methods": ["email_code"]}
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


@pytest.mark.usefixtures("answering")
async def test_an_email_in_two_companies_asks_which_only_after_the_password(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    email = f"shared-{tenant.hex}@acme.example"
    other = await provision(company_engine)
    await require_second_factor(company_engine, other)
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
    assert chosen.json()["next"] == "enrol_second_factor"


async def test_a_session_cookie_identifies_its_account_and_company(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"me-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    found = client.get("/api/auth/me").json()
    assert {key: found[key] for key in ("account_id", "tenant_id", "email", "name")} == {
        "account_id": str(who),
        "tenant_id": str(tenant),
        "email": f"me-{tenant.hex}@acme.example",
        "name": "Asha Rao",
    }
    assert (found["capabilities"], found["withheld"], found["remember"]) == ([], [], False)
    assert found["idle_minutes"] == 30
    assert found["company_name"]


async def test_a_session_carries_its_resolved_capabilities(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"boss-{tenant.hex}@acme.example")
    await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who, "password+passkey"))
    assert client.get("/api/auth/me").json()["capabilities"] == sorted(OWNER)


async def test_a_revoked_grant_takes_effect_on_the_next_request(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"demoted-{tenant.hex}@acme.example")
    await join_role(company_engine, tenant, who, BuiltinRole.LEAD)
    auditors = uuid7()
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=auditors, tenant_id=tenant, name="Auditors"))
        await ctx.db.flush()
        ctx.db.add(
            RoleGrant(tenant_id=tenant, role_id=auditors, permission="audit.view", scope="company")
        )
    await second(company_engine, tenant, who, auditors)
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who, "password+passkey"))
    first = client.get("/api/auth/me")
    assert "audit.view" in first.json()["capabilities"]
    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(delete(RoleMember).where(RoleMember.role_id == auditors))
    after = client.get("/api/auth/me")
    assert after.json()["capabilities"] == sorted(TEAM_LEAD)
    assert after.headers["X-Access-Version"] != first.headers["X-Access-Version"]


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


async def test_an_idle_session_locks_after_thirty_minutes(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"idle-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    await age(owner, tenant, timedelta(minutes=31))
    assert client.get("/api/auth/me").json()["code"] == "auth.session_idle"


async def test_a_poll_does_not_keep_a_session_alive(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    who = await account(company_engine, tenant, f"poll-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    await age(owner, tenant, timedelta(minutes=20))
    client.get("/api/auth/me", headers={"x-poll": "1"})
    await age(owner, tenant, timedelta(minutes=11))
    assert client.get("/api/auth/me").json()["code"] == "auth.session_idle"


async def test_a_state_change_needs_the_session_bound_token(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID
) -> None:
    who = await account(company_engine, tenant, f"csrf-{tenant.hex}@acme.example")
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    refused = client.post("/api/auth/sign-out-everywhere", headers={"x-csrf-token": "forged"})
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
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", BALANCER)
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
    refused = client.post("/api/auth/sign-out-everywhere", headers=[(b"x-csrf-token", b"\xe9")])
    assert refused.status_code == 403


async def test_a_company_cannot_write_security_events_into_another(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    other = await provision(company_engine)
    ctx = RequestContext(scope=Scope.TENANT, actor=UserActor(uuid7()), tenant_id=tenant)
    with pytest.raises(Exception, match="another company"):
        async with transaction(company_engine, ctx) as scoped:
            await scoped.db.execute(
                text(
                    "SELECT record_security_event(:t, NULL, 'x', '{}'::jsonb,"
                    " NULL, NULL, NULL, NULL)"
                ),
                {"t": other},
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
        (
            {
                "TITLECRM_SESSION_SECRET": "s" * 32,
                "TITLECRM_PASSWORD_PEPPER": "p" * 32,
                "TITLECRM_ALLOWED_ORIGINS": '["https://app.titlecrm.example"]',
            },
            "PASSKEY_RP_ID",
        ),
        *(
            (
                {
                    "TITLECRM_SESSION_SECRET": "s" * 32,
                    "TITLECRM_PASSWORD_PEPPER": "p" * 32,
                    "TITLECRM_ALLOWED_ORIGINS": '["https://app.titlecrm.example"]',
                    "TITLECRM_PASSKEY_RP_ID": "app.titlecrm.example",
                    "FORWARDED_ALLOW_IPS": balancer,
                },
                "FORWARDED_ALLOW_IPS",
            )
            for balancer in (None, "*", "10.0.0.1,*")
        ),
    ],
)
def test_production_needs_long_secrets_origins_and_a_passkey_domain(
    app_url: str, monkeypatch: pytest.MonkeyPatch, extra: dict[str, str | None], missing: str
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
    monkeypatch.setenv("FORWARDED_ALLOW_IPS", BALANCER)
    monkeypatch.delenv("TITLECRM_ALLOWED_ORIGINS", raising=False)
    monkeypatch.delenv("TITLECRM_PASSKEY_RP_ID", raising=False)
    for name, value in extra.items():
        if value is None:
            monkeypatch.delenv(name)
        else:
            monkeypatch.setenv(name, value)
    settings.cache_clear()
    crypto.master.cache_clear()
    with pytest.raises(RuntimeError, match=missing), TestClient(create_app()):
        pass
    settings.cache_clear()
    crypto.master.cache_clear()


async def test_a_sign_in_rechecks_an_unchecked_password_and_answers_a_breached_one_as_wrong(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = f"pwned-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    breach_range(monkeypatch, breached(PASSWORD))
    before = events(owner, "sign_in.password_breached")
    response = client.post(
        "/api/auth/sign-in/password", json={"email": email, "password": PASSWORD}
    )
    assert (response.status_code, response.json()["code"]) == (401, "auth.sign_in_failed")
    assert CHALLENGE_COOKIE not in response.cookies
    assert events(owner, "sign_in.password_breached") == before + 1


def checked_at(owner: Engine, email: str) -> object:
    with owner.connect() as db:
        return db.execute(
            select(Account.password_checked_at).where(Account.email == email)
        ).scalar_one()


async def test_a_clean_check_marks_the_password_checked_and_is_asked_again_every_time(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    offline: list[str],
) -> None:
    email = f"clean-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    for _ in range(2):
        response = client.post(
            "/api/auth/sign-in/password", json={"email": email, "password": PASSWORD}
        )
        assert response.status_code == 200
    assert len(offline) == 2
    assert checked_at(owner, email) is not None


async def test_a_recheck_with_the_service_down_still_opens_the_challenge(
    client: TestClient,
    company_engine: AsyncEngine,
    coded: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = f"down-{coded.hex}@acme.example"
    await account(company_engine, coded, email)
    breach_range(monkeypatch, status=503)
    response = client.post(
        "/api/auth/sign-in/password", json={"email": email, "password": PASSWORD}
    )
    assert response.status_code == 200
    assert CHALLENGE_COOKIE in response.cookies
    assert checked_at(owner, email) is None


async def test_a_wrong_password_asks_the_breach_service_like_a_right_one(
    client: TestClient, company_engine: AsyncEngine, tenant: UUID, offline: list[str]
) -> None:
    email = f"quiet-{tenant.hex}@acme.example"
    await account(company_engine, tenant, email)
    response = client.post("/api/auth/sign-in/password", json={"email": email, "password": "no"})
    assert response.status_code == 401
    assert len(offline) == 1


async def test_a_sign_in_that_lost_the_race_to_a_password_change_is_not_counted(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    email = f"lost-{tenant.hex}@acme.example"
    who = await account(company_engine, tenant, email)
    real = sign_in_router.verify_password

    async def changed_meanwhile(password: str, stored: str | None) -> tuple[bool, str | None]:
        found = await real(password, stored)
        with owner.begin() as db:
            db.execute(update(Account).where(Account.id == who).values(password_hash="p1$other"))
        return found

    monkeypatch.setattr(sign_in_router, "verify_password", changed_meanwhile)
    response = client.post(
        "/api/auth/sign-in/password", json={"email": email, "password": PASSWORD}
    )
    assert (response.status_code, response.json()["code"]) == (401, "auth.sign_in_failed")
    assert guard(owner, who) == (0, None)
