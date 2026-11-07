from collections.abc import AsyncIterator
from dataclasses import dataclass
from datetime import date, datetime, timedelta, tzinfo
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
import tink
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.attendance.conftest import Someone, department, hire, moment
from tests.core.test_dependencies import serve
from tests.payroll.conftest import confirm_rates, rename, set_member
from titlecrm.core import context, crypto
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.permissions.models import BuiltinRole

D = Decimal
START = date(2026, 10, 1)
DENIED = (403, "permissions.missing")
OWN = (403, "permissions.own_request")
PEOPLE = (
    ("admin", BuiltinRole.ADMIN, None, "Meera Admin"),
    ("second", BuiltinRole.ADMIN, None, "Kiran Shah"),
    ("lead", BuiltinRole.LEAD, "search", "Lata Menon"),
    ("other_lead", BuiltinRole.LEAD, "typing", "Omar Khan"),
    ("asha", BuiltinRole.STAFF, "search", "Asha Rao"),
    ("ben", BuiltinRole.STAFF, "search", "Ben Thomas"),
    ("cara", BuiltinRole.STAFF, "typing", "Cara Dsouza"),
)


@dataclass
class Clock:
    at: datetime

    def now(self, tz: tzinfo | None = None) -> datetime:
        return self.at if tz is None else self.at.astimezone(tz)

    def set(self, day: date, hour: int = 10, minute: int = 0) -> None:
        self.at = moment(day, hour, minute)


@dataclass
class HR:
    app: FastAPI
    http: TestClient
    engine: AsyncEngine
    tenant: UUID
    clock: Clock
    people: dict[str, Someone]
    departments: dict[str, UUID]

    def act(self, who: str, *extra: str, without: tuple[str, ...] = ()) -> TestClient:
        person = self.people[who]
        held = frozenset(c for c in person.capabilities | frozenset(extra) if c not in without)
        found = Identity(
            self.tenant,
            UserActor(person.account),
            held,
            stepped_up_at=self.clock.at - timedelta(seconds=5),
        )
        self.app.dependency_overrides[identity] = lambda: found
        return self.http

    def member(self, who: str) -> str:
        return str(self.people[who].member)


def ok(response: Any, status: int = 200) -> Any:
    assert response.status_code == status, response.text
    return response.json() if response.content else None


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json().get("code", "")


async def crew(engine: AsyncEngine, tenant: UUID) -> tuple[dict[str, Someone], dict[str, UUID]]:
    departments = {
        "search": await department(engine, tenant),
        "typing": await department(engine, tenant),
    }
    people: dict[str, Someone] = {}
    for key, role, home, name in PEOPLE:
        chosen = (departments[home],) if home else ()
        people[key] = await hire(engine, tenant, role, chosen)
        await rename(engine, tenant, people[key], name)
    admin = people["admin"]
    await set_member(
        engine, tenant, admin, people["asha"], "1800000", uan="100000000001", pan="ABCDE1234F"
    )
    await set_member(engine, tenant, admin, people["ben"], "360000")
    await set_member(engine, tenant, admin, people["cara"], "240000", esic_number="5100000001")
    await confirm_rates(engine, tenant, people["second"])
    return people, departments


@pytest.fixture(name="hr")
async def hr_fixture(
    app_url: str, monkeypatch: pytest.MonkeyPatch, company_engine: AsyncEngine, tenant: UUID
) -> AsyncIterator[HR]:
    monkeypatch.setenv(
        "TITLECRM_MASTER_KEYSET",
        keysets.serialize(
            tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM), secret_key_access.TOKEN
        ),
    )
    clock = Clock(moment(START, 9))
    monkeypatch.setattr(context, "datetime", clock)
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        crypto.master.cache_clear()
        people, departments = await crew(company_engine, tenant)
        yield HR(app, http, company_engine, tenant, clock, people, departments)
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()
