from collections.abc import Iterator
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.core.test_dependencies import serve
from tests.permissions.conftest import company
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.permissions.models import Role

ENTRIES = "/api/audit/entries"


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as client:
        yield app, client
    settings.cache_clear()


def act_as(app: FastAPI, tenant: UUID, *capabilities: str) -> None:
    who = Identity(tenant, UserActor(uuid7()), frozenset(capabilities))
    app.dependency_overrides[identity] = lambda: who


async def add_roles(engine: AsyncEngine, tenant: UUID, count: int) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        await ctx.set_command("tests.roles", "five at once")
        for number in range(count):
            ctx.db.add(Role(tenant_id=tenant, name=f"Custom {number}"))


def page(client: TestClient, **params: Any) -> list[dict[str, Any]]:
    response = client.get(ENTRIES, params=params)
    assert response.status_code == 200, response.json()
    return response.json()


async def test_audit_entries_page_by_at_and_id_without_skipping_rows_of_one_transaction(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, client = served
    await add_roles(company_engine, tenant, 5)
    with owner.connect() as db:
        expected = db.execute(
            text(
                "SELECT id, at FROM audit_log WHERE tenant_id = :t AND table_name = 'roles'"
                " ORDER BY at DESC, id DESC"
            ),
            {"t": tenant},
        ).all()
    assert len(expected) == 8
    assert len({row.at for row in expected[:5]}) == 1
    act_as(app, tenant, "audit.view")
    seen: list[str] = []
    found = page(client, table="roles", limit=3)
    while found:
        seen += [entry["id"] for entry in found]
        found = page(
            client, table="roles", limit=3, before_at=found[-1]["at"], before_id=found[-1]["id"]
        )
    assert seen == [str(row.id) for row in expected]
    [first] = page(client, table="roles", limit=1)
    assert (first["command"], first["reason"], first["operation"]) == (
        "tests.roles",
        "five at once",
        "INSERT",
    )


@pytest.mark.parametrize("half", ["before_at", "before_id"])
def test_a_half_cursor_is_422(served: tuple[FastAPI, TestClient], tenant: UUID, half: str) -> None:
    app, client = served
    act_as(app, tenant, "audit.view")
    cursor = {"before_at": "2026-09-26T10:00:00Z", "before_id": str(uuid7())}
    response = client.get(ENTRIES, params={half: cursor[half]})
    assert (response.status_code, response.json()["code"]) == (422, "invalid")
    assert response.json()["fields"] != {}


async def test_audit_entries_show_only_this_company(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, client = served
    elsewhere = await provision(company_engine)
    await add_roles(company_engine, elsewhere, 1)
    act_as(app, tenant, "audit.view")
    entries = page(client, limit=200)
    assert entries != []
    assert {entry["tenant_id"] for entry in entries} == {str(tenant)}
    assert page(client, row_id=str(elsewhere)) == []


def test_audit_entries_need_audit_view(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    app, client = served
    act_as(app, tenant, "permissions.view")
    response = client.get(ENTRIES)
    assert (response.status_code, response.json()["code"]) == (403, "permissions.missing")
