from collections.abc import Iterator
from typing import cast
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from titlecrm.core import refusals
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Command, Identity, Query, identity
from titlecrm.core.errors import Conflict
from titlecrm.main import create_app


def probe_app() -> FastAPI:
    app = create_app()

    @app.post("/api/probe/missing", tags=["probe"])
    async def missing(ctx: Command) -> None:
        ctx.require("orders.cancel")

    @app.get("/api/probe/missing", tags=["probe"])
    async def missing_read(ctx: Query) -> None:
        ctx.require("orders.cancel")

    @app.post("/api/probe/allowed", tags=["probe"])
    async def allowed(ctx: Command) -> None:
        ctx.require("orders.create")

    @app.post("/api/probe/step-up", tags=["probe"])
    async def step_up(ctx: Command) -> None:
        ctx.require("orders.create")
        ctx.require_step_up()

    @app.post("/api/probe/withheld", tags=["probe"])
    async def withheld(ctx: Command) -> None:
        ctx.require("payroll.approve")

    @app.post("/api/probe/conflict", tags=["probe"])
    async def conflict(ctx: Command) -> None:
        raise Conflict("orders.status_changed", "Moved.")

    return app


@pytest.fixture
def who(tenant: UUID) -> Identity:
    return Identity(
        tenant,
        UserActor(uuid7()),
        frozenset({"orders.create"}),
        withheld=frozenset({"payroll.approve"}),
    )


@pytest.fixture
def http(app_url: str, who: Identity, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    refusals.limiter.storage.reset()
    app = probe_app()
    app.dependency_overrides[identity] = lambda: who
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client
    settings.cache_clear()


def logged(owner: Engine, who: Identity) -> list[tuple[str, dict[str, str], str | None]]:
    with owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT kind, detail, request_id FROM security_events"
                " WHERE account_id = :account ORDER BY created_at, id"
            ),
            {"account": who.actor.user_id},
        ).all()
    return [(row.kind, row.detail, row.request_id) for row in rows]


def test_a_refused_permission_is_logged_with_the_capability_and_route(
    http: TestClient, owner: Engine, who: Identity
) -> None:
    response = http.post("/api/probe/missing")
    assert (response.status_code, response.json()["code"]) == (403, "permissions.missing")
    [(kind, detail, request)] = logged(owner, who)
    assert kind == "permission.refused"
    assert detail == {
        "code": "permissions.missing",
        "capability": "orders.cancel",
        "route": "/api/probe/missing",
        "method": "POST",
    }
    assert request == response.headers["x-request-id"]


def test_a_refused_read_is_logged_too(http: TestClient, owner: Engine, who: Identity) -> None:
    assert http.get("/api/probe/missing").status_code == 403
    assert [kind for kind, _, _ in logged(owner, who)] == ["permission.refused"]


def test_a_withheld_passkey_capability_is_logged_as_a_refusal(
    http: TestClient, owner: Engine, who: Identity
) -> None:
    response = http.post("/api/probe/withheld")
    assert response.json()["code"] == "auth.passkey_required"
    [(kind, detail, _)] = logged(owner, who)
    assert (kind, detail["capability"]) == ("permission.refused", "payroll.approve")


def test_a_missing_step_up_is_logged(http: TestClient, owner: Engine, who: Identity) -> None:
    response = http.post("/api/probe/step-up")
    assert (response.status_code, response.json()["code"]) == (401, "auth.step_up_required")
    [(kind, detail, _)] = logged(owner, who)
    assert (kind, detail["code"]) == ("step_up.required", "auth.step_up_required")


def test_an_allowed_request_and_other_refusals_log_nothing(
    http: TestClient, owner: Engine, who: Identity
) -> None:
    assert http.post("/api/probe/allowed").status_code == 200
    assert http.post("/api/probe/conflict").status_code == 409
    assert logged(owner, who) == []


def test_the_log_is_rate_limited_per_account(
    http: TestClient, owner: Engine, who: Identity
) -> None:
    for _ in range(refusals.PER_ACCOUNT.amount + 15):
        assert http.post("/api/probe/missing").status_code == 403
    assert len(logged(owner, who)) == refusals.PER_ACCOUNT.amount


def test_the_limit_is_kept_per_account(
    http: TestClient, owner: Engine, who: Identity, tenant: UUID
) -> None:
    for _ in range(refusals.PER_ACCOUNT.amount + 2):
        http.post("/api/probe/missing")
    other = Identity(tenant, UserActor(uuid7()), frozenset())
    cast(FastAPI, http.app).dependency_overrides[identity] = lambda: other
    http.post("/api/probe/missing")
    assert len(logged(owner, other)) == 1
