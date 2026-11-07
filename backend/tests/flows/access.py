from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import hire
from tests.auth.conftest import csrf, signed_in, use
from tests.auth.test_links import stepped_up
from titlecrm.modules.auth.flows import digest
from titlecrm.modules.auth.models import AccountSession
from titlecrm.modules.permissions.models import BuiltinRole

ROLES = "/api/permissions/roles"
ACCESS = "/api/permissions/accounts/{}/access"
ME = "/api/auth/me"
MISSING = (403, "permissions.missing")


@dataclass
class Company:
    http: TestClient
    engine: AsyncEngine
    owner: Engine
    tenant: UUID
    accounts: dict[str, UUID] = field(default_factory=dict)
    members: dict[str, UUID] = field(default_factory=dict)
    sessions: dict[str, str] = field(default_factory=dict)

    async def hire(
        self, name: str, role: BuiltinRole = BuiltinRole.STAFF, departments: tuple[UUID, ...] = ()
    ) -> UUID:
        found = await hire(self.engine, self.tenant, role, departments)
        self.accounts[name], self.members[name] = found.account, found.member
        self.sessions[name] = await signed_in(
            self.engine, self.tenant, found.account, "password+passkey"
        )
        return found.account

    def act(self, name: str, *, step_up: bool = True) -> TestClient:
        use(self.http, self.sessions[name])
        if step_up:
            stepped_up(self.owner, self.http)
        else:
            with self.owner.begin() as db:
                db.execute(
                    update(AccountSession)
                    .where(AccountSession.token_hash == digest(self.sessions[name]))
                    .values(step_up_at=None)
                )
        return self.http

    def get(self, name: str, path: str, **params: Any) -> Any:
        return self.act(name, step_up=False).get(path, params=params)

    def post(self, name: str, path: str, body: Any = None, *, step_up: bool = True) -> Any:
        client = self.act(name, step_up=step_up)
        return client.post(path, json=body, headers=csrf(client))

    def me(self, name: str) -> dict[str, Any]:
        return ok(self.get(name, ME))

    def roles(self, name: str = "owner") -> dict[str, dict[str, Any]]:
        return {row["name"]: row for row in ok(self.get(name, ROLES))}


def ok(response: Any, status: int = 200) -> Any:
    assert response.status_code == status, response.text
    return response.json() if response.content else None


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json().get("code", "")


def weekday_after(days: int) -> date:
    found = datetime.now(UTC).date() + timedelta(days=days)
    while found.weekday() >= 5:
        found += timedelta(days=1)
    return found


@pytest.fixture(name="company")
async def company_fixture(
    client: TestClient, company_engine: AsyncEngine, owner: Engine, tenant: UUID
) -> Company:
    made = Company(client, company_engine, owner, tenant)
    await made.hire("owner", BuiltinRole.ADMIN)
    return made
