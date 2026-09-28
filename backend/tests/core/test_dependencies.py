from collections.abc import Iterator
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI, Request
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.exc import IntegrityError

from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.counters import next_number
from titlecrm.core.dependencies import Command, Identity, Query, Resolver, identity
from titlecrm.core.models import Counter, TenantCounter
from titlecrm.main import create_app
from titlecrm.modules.permissions import capabilities_of

LATE_FAILURE = (
    "CREATE TEMP TABLE probe (x int, CONSTRAINT probe_x UNIQUE (x) DEFERRABLE INITIALLY DEFERRED)"
    " ON COMMIT DROP",
    "INSERT INTO probe VALUES (1), (1)",
)


def probe_app() -> FastAPI:
    app = create_app()

    @app.post("/api/probe/number", tags=["probe"])
    async def take(ctx: Command) -> dict[str, int]:
        ctx.require("orders.create")
        return {"value": await next_number(ctx, Counter.ORDER)}

    @app.get("/api/probe/number", tags=["probe"])
    async def peek(ctx: Query) -> dict[str, int | None]:
        return {"value": (await ctx.db.scalars(select(TenantCounter.value))).one_or_none()}

    @app.post("/api/probe/late-failure", tags=["probe"])
    async def late(ctx: Command) -> dict[str, int]:
        value = await next_number(ctx, Counter.ORDER)
        for statement in LATE_FAILURE:
            await ctx.db.execute(text(statement))
        return {"value": value}

    @app.post("/api/probe/busy", tags=["probe"])
    async def busy(ctx: Command) -> None:
        await ctx.db.execute(text("SET LOCAL lock_timeout = '100ms'"))
        await ctx.db.execute(text("SELECT pg_advisory_xact_lock(4242)"))

    @app.post("/api/probe/duplicate", tags=["probe"])
    async def duplicate(ctx: Command) -> None:
        for statement in LATE_FAILURE:
            await ctx.db.execute(text(statement.replace("DEFERRABLE INITIALLY DEFERRED", "")))

    @app.post("/api/probe/write-in-query", tags=["probe"])
    async def write(ctx: Query) -> dict[str, int]:
        return {"value": await next_number(ctx, Counter.ORDER)}

    return app


def serve(app: FastAPI, url: str, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def http(app_url: str, tenant: UUID, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    app = probe_app()
    who = Identity(tenant, UserActor(uuid7()), frozenset({"orders.create"}))
    app.dependency_overrides[identity] = lambda: who
    with serve(app, app_url, monkeypatch) as client:
        yield client
    settings.cache_clear()


def test_signed_out_is_refused(app_url: str, monkeypatch: pytest.MonkeyPatch) -> None:
    with serve(probe_app(), app_url, monkeypatch) as client:
        response = client.post("/api/probe/number")
    settings.cache_clear()
    assert (response.status_code, response.json()["code"]) == (401, "auth.signed_out")


def test_a_command_is_committed_before_it_answers(http: TestClient) -> None:
    assert http.post("/api/probe/number").json() == {"value": 1}
    assert http.get("/api/probe/number").json() == {"value": 1}
    assert http.post("/api/probe/number").json() == {"value": 2}


def test_a_failure_at_commit_answers_500_not_200(http: TestClient) -> None:
    failed = http.post("/api/probe/late-failure")
    assert (failed.status_code, failed.json()["code"]) == (500, "server_error")
    assert http.get("/api/probe/number").json() == {"value": None}


def test_a_query_cannot_write(http: TestClient) -> None:
    assert http.post("/api/probe/write-in-query").status_code == 500
    assert http.get("/api/probe/number").json() == {"value": None}


def test_waiting_on_a_lock_answers_409_busy(http: TestClient, owner: Engine) -> None:
    with owner.begin() as held:
        held.execute(text("SELECT pg_advisory_xact_lock(4242)"))
        response = http.post("/api/probe/busy")
    assert (response.status_code, response.json()["code"]) == (409, "busy")


def test_the_api_will_not_start_as_the_owner(
    owner_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    with (
        pytest.raises(RuntimeError, match="bypasses row-level security"),
        serve(create_app(), owner_url, monkeypatch),
    ):
        pass
    settings.cache_clear()


def test_a_database_failure_reaches_the_server_log(
    app_url: str, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = probe_app()
    who = Identity(tenant, UserActor(uuid7()), frozenset())
    app.dependency_overrides[identity] = lambda: who
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    with TestClient(app) as client, pytest.raises(IntegrityError):
        client.post("/api/probe/duplicate")
    settings.cache_clear()


def test_without_a_resolver_a_session_holds_nothing(
    app_url: str, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = probe_app()

    async def identify(request: Request) -> Identity:
        return Identity(tenant, UserActor(uuid7()), frozenset({"orders.create"}))

    app.state.identify = identify
    del app.state.resolve
    with serve(app, app_url, monkeypatch) as client:
        response = client.post("/api/probe/number")
    settings.cache_clear()
    assert (response.status_code, response.json()["code"]) == (403, "permissions.missing")


def test_create_app_wires_the_resolver() -> None:
    assert create_app().state.resolve is capabilities_of


def test_asking_about_another_account_needs_the_resolver_bound(
    app_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    app = probe_app()

    @app.get("/api/probe/resolver", tags=["probe"])
    async def ask(resolve: Resolver) -> dict[str, bool]:
        return {"bound": resolve is capabilities_of}

    with serve(app, app_url, monkeypatch) as client:
        assert client.get("/api/probe/resolver").json() == {"bound": True}
        del app.state.resolve
        assert client.get("/api/probe/resolver").status_code == 500
    settings.cache_clear()
