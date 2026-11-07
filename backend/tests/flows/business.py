from collections.abc import Iterator
from dataclasses import dataclass, field
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.core.test_dependencies import serve
from tests.permissions.conftest import held, join_role, person
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.permissions.models import BuiltinRole

SALES = ("leads.view", "leads.manage")
BILLING = ("invoices.view", "pricing")
DENIED = (403, "permissions.missing")


@dataclass
class World:
    app: FastAPI
    http: TestClient
    tenant: UUID
    people: dict[str, Identity] = field(default_factory=dict)

    def acting(self, who: str) -> TestClient:
        chosen = self.people[who]
        self.app.dependency_overrides[identity] = lambda: chosen
        return self.http

    def id_of(self, who: str) -> UUID:
        return self.people[who].actor.user_id


async def _member(engine: AsyncEngine, tenant: UUID, role: BuiltinRole, *extra: str) -> Identity:
    account = await person(engine, tenant)
    await join_role(engine, tenant, account, role)
    held_now = await held(engine, tenant, account)
    return Identity(tenant, UserActor(account), held_now | frozenset(extra))


@pytest.fixture(name="crew")
async def crew_fixture(company_engine: AsyncEngine, tenant: UUID) -> dict[str, Identity]:
    return {
        "admin": await _member(company_engine, tenant, BuiltinRole.ADMIN),
        "lead": await _member(company_engine, tenant, BuiltinRole.LEAD),
        "staff": await _member(company_engine, tenant, BuiltinRole.STAFF),
        "sales": await _member(company_engine, tenant, BuiltinRole.LEAD, *SALES),
        "billing": await _member(company_engine, tenant, BuiltinRole.LEAD, *BILLING),
    }


@pytest.fixture(name="world")
def world_fixture(
    app_url: str, monkeypatch: pytest.MonkeyPatch, tenant: UUID, crew: dict[str, Identity]
) -> Iterator[World]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield World(app, http, tenant, crew)
    settings.cache_clear()
