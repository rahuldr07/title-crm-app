from collections.abc import Iterator
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.core.test_dependencies import serve
from tests.permissions.conftest import person
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.appearance.models import AppearanceChoice

BASE = "/api/appearance"


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


@pytest.fixture(autouse=True)
def configured(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_PASSWORD_PEPPER", "test pepper")
    monkeypatch.setenv("TITLECRM_SESSION_SECRET", "test session secret")
    settings.cache_clear()
    yield
    settings.cache_clear()


def acting(served: tuple[FastAPI, TestClient], tenant: UUID, who: UUID) -> TestClient:
    app, http = served
    found = Identity(tenant, UserActor(who), frozenset())
    app.dependency_overrides[identity] = lambda: found
    return http


async def stored(engine: AsyncEngine, tenant: UUID) -> list[AppearanceChoice]:
    ctx = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("tests.appearance"), tenant_id=tenant
    )
    async with transaction(engine, ctx, read_only=True) as found:
        return list(await found.db.scalars(select(AppearanceChoice)))


async def test_a_person_starts_on_the_reference_layout_until_they_choose(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = acting(served, tenant, await person(company_engine, tenant))
    assert http.get(BASE).json() == {"layout": "reference", "chosen": False, "updated_at": None}


async def test_a_choice_is_kept_and_replaces_the_earlier_one(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = acting(served, tenant, await person(company_engine, tenant))
    first = http.post(f"{BASE}/change", json={"layout": "main"}).json()
    assert (first["layout"], first["chosen"]) == ("main", True)
    assert http.get(BASE).json()["layout"] == "main"
    assert http.post(f"{BASE}/change", json={"layout": "reference"}).json()["layout"] == "reference"
    assert [row.layout for row in await stored(company_engine, tenant)] == ["reference"]


async def test_an_unknown_layout_is_refused(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = acting(served, tenant, await person(company_engine, tenant))
    assert http.post(f"{BASE}/change", json={"layout": "neon"}).status_code == 422
    assert await stored(company_engine, tenant) == []


async def test_each_person_and_each_company_keeps_their_own_choice(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    mine, theirs = await person(company_engine, tenant), await person(company_engine, tenant)
    acting(served, tenant, mine).post(f"{BASE}/change", json={"layout": "main"})
    assert acting(served, tenant, theirs).get(BASE).json()["layout"] == "reference"
    rival = await provision(company_engine)
    stranger = await person(company_engine, rival)
    assert acting(served, rival, stranger).get(BASE).json()["chosen"] is False
    assert await stored(company_engine, rival) == []
