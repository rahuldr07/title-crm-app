from collections.abc import Iterator
from uuid import UUID, uuid7

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.authenticator import Authenticator
from tests.auth.conftest import ORIGIN, PADDING, RP_ID, master_keyset
from tests.conftest import clear_limits
from tests.core.test_dependencies import serve
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.infrastructure import pwned
from titlecrm.main import create_app
from titlecrm.modules.tenants.access import create_platform_account
from titlecrm.modules.tenants.dependencies import COOKIE

OWNER_EMAIL = "owner@platform.example"


@pytest.fixture
def console(app_url: str, owner: Engine, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    clear_limits(owner)
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    monkeypatch.setenv("TITLECRM_ALLOWED_ORIGINS", f'["{ORIGIN}"]')
    monkeypatch.setenv("TITLECRM_PASSKEY_RP_ID", RP_ID)
    monkeypatch.setenv("TITLECRM_MASTER_KEYSET", master_keyset())
    monkeypatch.setenv("TITLECRM_APP_BASE_URL", ORIGIN)
    monkeypatch.setattr(
        pwned, "TRANSPORT", httpx2.MockTransport(lambda request: httpx2.Response(200, text=PADDING))
    )
    settings.cache_clear()
    crypto.master.cache_clear()
    with TestClient(create_app(), base_url="https://testserver") as served:
        yield served
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


async def invite(engine: AsyncEngine, email: str = OWNER_EMAIL) -> str:
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests.platform"))
    async with transaction(engine, platform) as ctx:
        return await create_platform_account(ctx, email, "Owner Rao")


async def enrolled(
    console: TestClient, engine: AsyncEngine, email: str = OWNER_EMAIL
) -> Authenticator:
    token = await invite(engine, email)
    key = Authenticator()
    options = console.post("/api/platform/enrol/options", json={"email": email, "token": token})
    assert options.status_code == 200, options.text
    done = console.post(
        "/api/platform/enrol",
        json={
            "email": email,
            "token": token,
            "credential": key.register(options.json()["options"]),
        },
    )
    assert done.status_code == 204, done.text
    return key


def sign_in(console: TestClient, key: Authenticator, email: str = OWNER_EMAIL) -> None:
    console.cookies.clear()
    options = console.post("/api/platform/sign-in/options", json={"email": email})
    assert options.status_code == 200, options.text
    done = console.post(
        "/api/platform/sign-in",
        json={"email": email, "credential": key.sign(options.json()["options"])},
    )
    assert done.status_code == 200, done.text
    assert console.cookies.get(COOKIE)
    token = console.get("/api/platform/csrf").json()["token"]
    console.headers["x-csrf-token"] = token


@pytest.fixture
async def owner_console(console: TestClient, company_engine: AsyncEngine) -> TestClient:
    email = f"owner-{uuid7().hex}@platform.example"
    sign_in(console, await enrolled(console, company_engine, email), email)
    return console


def platform_ctx() -> RequestContext:
    return RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests.platform"))


async def seats_taken(owner: Engine, tenant: UUID) -> int:
    with owner.connect() as db:
        return db.execute(
            text("SELECT count(*) FROM accounts WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()


@pytest.fixture
def visitor(console: TestClient) -> TestClient:
    return TestClient(console.app, base_url="https://testserver")


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()
