from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import BaseModel

from titlecrm.core.errors import (
    Conflict,
    Forbidden,
    Invalid,
    NotFound,
    TooMany,
    Unauthorized,
    refused,
)
from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.main import create_app


class Login(BaseModel):
    email: str
    password: str


def client() -> TestClient:
    app: FastAPI = create_app()

    @app.post("/api/probe/{kind}", tags=["probe"])
    async def probe(kind: str) -> None:
        errors = {
            "unauthorized": Unauthorized("auth.step_up_required", "Sign in again to continue."),
            "forbidden": Forbidden("orders.work", "You need orders.work."),
            "missing": NotFound("orders.not_found", "No such order."),
            "moved": Conflict(
                "orders.over_target", "Past the daily target.", confirm=["orders.over_target"]
            ),
            "bad": Invalid("leave.dates", "The end is before the start.", fields={"end": "early"}),
            "refused": refused(Refusal(RefusalKind.CONFLICT, "orders.status_changed", "Moved.")),
            "limited": TooMany("auth.too_many_attempts", "Wait.", headers={"retry-after": "7"}),
        }
        if kind == "crash":
            raise RuntimeError("secret internals")
        raise errors[kind]

    @app.post("/api/login", tags=["probe"])
    async def login(body: Login) -> None:
        return None

    return TestClient(app, raise_server_exceptions=False)


def test_each_error_is_problem_json_with_its_status_and_code() -> None:
    http = client()
    expected = {
        "unauthorized": (401, "auth.step_up_required"),
        "forbidden": (403, "orders.work"),
        "missing": (404, "orders.not_found"),
        "moved": (409, "orders.over_target"),
        "bad": (422, "leave.dates"),
        "refused": (409, "orders.status_changed"),
    }
    for kind, (status, code) in expected.items():
        response = http.post(f"/api/probe/{kind}")
        assert response.status_code == status
        assert response.headers["content-type"] == "application/problem+json"
        assert response.json()["code"] == code


def test_a_problem_carries_its_headers() -> None:
    response = client().post("/api/probe/limited")
    assert (response.status_code, response.headers["retry-after"]) == (429, "7")
    assert response.json()["code"] == "auth.too_many_attempts"


def test_the_body_carries_every_member() -> None:
    response = client().post("/api/probe/moved")
    body = response.json()
    assert body == {
        "type": "/problems/conflict",
        "title": "Conflict",
        "status": 409,
        "detail": "Past the daily target.",
        "instance": "/api/probe/moved",
        "code": "orders.over_target",
        "request_id": response.headers["x-request-id"],
        "fields": {},
        "confirm": ["orders.over_target"],
    }
    assert body["request_id"].startswith("req_")


def test_invalid_input_names_the_fields_and_never_echoes_them() -> None:
    response = client().post("/api/login", json={"email": 7, "password": ["hunter2-secret"]})
    body = response.json()
    assert response.status_code == 422
    assert body["code"] == "invalid"
    assert set(body["fields"]) == {"body.email", "body.password"}
    assert "hunter2-secret" not in response.text


def test_malformed_json_is_a_422_that_does_not_echo_the_body() -> None:
    response = client().post(
        "/api/login",
        content=b'{"email": "a@b.co", "password": "hunter2-secret"',
        headers={"content-type": "application/json"},
    )
    assert response.status_code == 422
    assert response.json()["code"] == "invalid"
    assert "hunter2-secret" not in response.text


def test_unknown_routes_and_methods_are_problems_too() -> None:
    http = client()
    missing = http.get("/api/nothing")
    assert (missing.status_code, missing.json()["code"]) == (404, "not_found")
    wrong = http.get("/api/login")
    assert (wrong.status_code, wrong.json()["code"]) == (405, "method_not_allowed")
    assert wrong.headers["allow"] == "POST"


def test_a_crash_is_a_500_that_hides_the_cause_and_keeps_the_request_id() -> None:
    response = client().post("/api/probe/crash")
    body = response.json()
    assert response.status_code == 500
    assert body["code"] == "server_error"
    assert "secret internals" not in response.text
    assert body["request_id"].startswith("req_")
    assert response.headers["x-request-id"] == body["request_id"]


def test_every_refusal_kind_maps_to_an_error() -> None:
    for kind in RefusalKind:
        assert refused(Refusal(kind, "x.y", "why")).status >= 400
