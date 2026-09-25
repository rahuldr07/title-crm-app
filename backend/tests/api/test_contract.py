from collections.abc import Iterator
from typing import Any

import pytest
import schemathesis
from fastapi.routing import APIRoute
from schemathesis import Case
from schemathesis.specs.openapi.schemas import OpenApiSchema
from starlette.middleware import Middleware

from scripts.contract import CONTRACT, render
from titlecrm.core.config import settings
from titlecrm.core.middleware import FloodLimitMiddleware
from titlecrm.main import create_app

PREFIXES = ("/api/", "/public/v1/", "/hooks/v1/", "/health/")


@pytest.fixture(scope="module")
def contract(app_url: str) -> Iterator[OpenApiSchema]:
    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("TITLECRM_ENVIRONMENT", "test")
        patch.setenv("TITLECRM_DATABASE_URL", app_url)
        patch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
        patch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
        settings.cache_clear()
        app = create_app()
        app.user_middleware = [
            Middleware(FloodLimitMiddleware, limit="100000/minute")
            if found.cls is FloodLimitMiddleware
            else found
            for found in app.user_middleware
        ]
        yield schemathesis.openapi.from_asgi("/openapi.json", app)
    settings.cache_clear()


schema = schemathesis.pytest.from_fixture("contract")


def test_the_committed_contract_is_current() -> None:
    assert CONTRACT.read_text(encoding="utf-8") == render()


def test_every_route_lives_under_a_known_prefix_with_a_unique_operation_id() -> None:
    routes = [route for route in create_app().routes if isinstance(route, APIRoute)]
    assert [route.path for route in routes if not route.path.startswith(PREFIXES)] == []
    ids = [route.unique_id for route in routes]
    assert len(ids) == len(set(ids))


def test_every_operation_declares_the_problem_responses() -> None:
    document = create_app().openapi()
    missing = [
        f"{method} {path}"
        for path, operations in document["paths"].items()
        for method, operation in operations.items()
        if not {"400", "401", "403", "404", "409", "422", "500"} <= operation["responses"].keys()
    ]
    assert missing == []


def test_a_route_without_a_tag_cannot_be_added() -> None:
    app = create_app()
    with pytest.raises(IndexError):
        app.add_api_route("/api/untagged", lambda: None)


@pytest.mark.filterwarnings(
    "ignore:Exception ignored while calling deallocator"
    " <function MemoryObject(Send|Receive)Stream.__del__"
    ":pytest.PytestUnraisableExceptionWarning"
)
@schema.parametrize()
def test_every_operation_honours_its_contract(case: Case[Any]) -> None:
    case.call_and_validate()
