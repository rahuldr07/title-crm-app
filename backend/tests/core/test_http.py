from collections.abc import Iterator
from typing import cast

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import create_async_engine
from starlette.responses import PlainTextResponse
from starlette.types import Receive, Scope, Send

from titlecrm import main
from titlecrm.core import database
from titlecrm.core.config import settings
from titlecrm.core.middleware import (
    SECURITY_HEADERS,
    BodyLimitMiddleware,
    FloodLimitMiddleware,
    client_key,
)
from titlecrm.main import create_app


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[TestClient]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    app = create_app()

    @app.post("/api/probe/echo", tags=["probe"])
    async def echo(body: dict[str, str]) -> dict[str, int]:
        return {"size": len(body.get("text", ""))}

    with TestClient(app, raise_server_exceptions=False) as client:
        yield client
    settings.cache_clear()


def test_every_response_carries_the_security_headers(served: TestClient) -> None:
    response = served.get("/health/live")
    assert {name: response.headers[name] for name in SECURITY_HEADERS} == SECURITY_HEADERS
    assert (
        response.headers["content-security-policy"] == "default-src 'none'; frame-ancestors 'none'"
    )
    assert "content-security-policy" not in served.get("/docs").headers


def test_a_declared_oversized_body_is_refused_with_413(served: TestClient) -> None:
    response = served.post("/api/probe/echo", content=b"x" * (2 << 20))
    assert (response.status_code, response.json()["code"]) == (413, "content_too_large")


def test_a_streamed_oversized_body_is_refused_with_413(served: TestClient) -> None:
    def chunks() -> Iterator[bytes]:
        yield b'{"text": "'
        for _ in range(64):
            yield b"x" * 65536
        yield b'"}'

    response = served.post(
        "/api/probe/echo", content=chunks(), headers={"content-type": "application/json"}
    )
    assert (response.status_code, response.json()["code"]) == (413, "content_too_large")


def test_a_small_body_passes(served: TestClient) -> None:
    assert served.post("/api/probe/echo", json={"text": "abc"}).json() == {"size": 3}


def test_a_flood_from_one_client_is_refused_with_429_but_health_still_answers() -> None:
    client = TestClient(FloodLimitMiddleware(PlainTextResponse("ok"), "2/minute"))
    statuses = [client.get("/api/anything").status_code for _ in range(3)]
    refused = client.get("/api/anything")
    assert statuses == [200, 200, 429]
    assert (refused.headers["retry-after"], refused.json()["code"]) == ("60", "too_many_requests")
    assert client.get("/health/live").status_code == 200


def test_ipv6_clients_are_counted_by_their_64_network() -> None:
    first = {"client": ("2001:db8:1:2::10", 1)}
    second = {"client": ("2001:db8:1:2:ffff::1", 1)}
    assert client_key(first) == client_key(second) == "2001:db8:1:2::/64"
    assert client_key({"client": ("203.0.113.9", 1)}) == "203.0.113.9"


def test_an_ipv4_mapped_client_is_counted_as_its_ipv4_address() -> None:
    assert client_key({"client": ("::ffff:203.0.113.9", 1)}) == "203.0.113.9"


async def echo_body(scope: Scope, receive: Receive, send: Send) -> None:
    message = await receive()
    await PlainTextResponse(str(len(message.get("body", b""))))(scope, receive, send)


def test_the_body_limit_is_configurable() -> None:
    client = TestClient(BodyLimitMiddleware(echo_body, limit=4))
    assert client.post("/", content=b"1234").text == "4"
    assert client.post("/", content=b"12345").status_code == 413


def test_ready_answers_with_the_status_only(served: TestClient) -> None:
    assert served.get("/health/ready").json() == {"status": "ok"}


def test_the_api_docs_are_hidden_outside_development_and_test(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "production")
    app = create_app()
    client = TestClient(app, raise_server_exceptions=False)
    assert [client.get(path).status_code for path in ("/docs", "/redoc", "/openapi.json")] == [
        404
    ] * 3
    assert app.openapi()["paths"]


def test_ready_refuses_while_a_migration_is_pending(
    served: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(main, "SCHEMA_REVISION", "9999")
    response = served.get("/health/ready")
    assert (response.status_code, response.json()["code"]) == (503, "migration_pending")
    assert "9999" not in response.text


def test_ready_refuses_when_the_database_does_not_answer(served: TestClient) -> None:
    app = cast("FastAPI", served.app)
    working = app.state.engine
    app.state.engine = create_async_engine(
        "postgresql+psycopg://nobody@127.0.0.1:1/none?connect_timeout=1"
    )
    try:
        response = served.get("/health/ready")
    finally:
        app.state.engine = working
    assert (response.status_code, response.json()["code"]) == (503, "database_unreachable")


def test_ready_stays_up_when_the_database_is_ahead_of_this_release(
    served: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(main, "SCHEMA_REVISION", "0001")
    assert served.get("/health/ready").status_code == 200


def test_a_crash_still_carries_the_security_headers(
    app_url: str, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    app = create_app()

    @app.get("/api/probe/crash", tags=["probe"])
    async def crash() -> None:
        raise RuntimeError("boom")

    with TestClient(app, raise_server_exceptions=False) as client:
        response = client.get("/api/probe/crash")
    settings.cache_clear()
    assert response.status_code == 500
    assert {name: response.headers.get(name) for name in SECURITY_HEADERS} == SECURITY_HEADERS


def test_readiness_counts_against_the_flood_limit_but_liveness_does_not() -> None:
    client = TestClient(FloodLimitMiddleware(PlainTextResponse("ok"), "1/minute"))
    assert [client.get("/health/ready").status_code for _ in range(2)] == [200, 429]
    assert client.get("/health/live").status_code == 200


async def test_database_errors_never_carry_their_bound_parameters(app_url: str) -> None:
    engine = database.create_engine(app_url)
    try:
        async with engine.connect() as connection:
            with pytest.raises(DBAPIError) as raised:
                await connection.execute(
                    text("SELECT 1 / CAST(:zero AS integer), :note"),
                    {"zero": "0", "note": "ABCDE1234F"},
                )
    finally:
        await engine.dispose()
    assert "ABCDE1234F" not in str(raised.value)
