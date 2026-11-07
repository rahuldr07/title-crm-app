from collections.abc import Iterator, Mapping
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pytest
import tink
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.core.test_dependencies import serve
from tests.permissions.conftest import ADMIN, held, join_role, person
from titlecrm.core import crypto
from titlecrm.core.catalogue import OWNER_GRANTS, PermissionScope
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.permissions.models import BuiltinRole

STAFF = "/api/staff"
DEPARTMENTS = "/api/departments"
ROLES = "/api/permissions/roles"


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    monkeypatch.setenv(
        "TITLECRM_MASTER_KEYSET",
        keysets.serialize(
            tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM), secret_key_access.TOKEN
        ),
    )
    app = create_app()
    crypto.master.cache_clear()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


def act_as(
    app: FastAPI,
    tenant: UUID,
    *capabilities: str,
    who: UUID | None = None,
    step_up: bool = True,
    granted: Mapping[str, PermissionScope] | None = None,
) -> UUID:
    actor = who or uuid7()
    found = Identity(
        tenant,
        UserActor(actor),
        frozenset(capabilities),
        stepped_up_at=datetime.now(UTC) - timedelta(seconds=5) if step_up else None,
        granted=granted
        if granted is not None
        else (OWNER_GRANTS if set(capabilities) >= ADMIN else None),
    )
    app.dependency_overrides[identity] = lambda: found
    return actor


async def sign_in_admin(
    app: FastAPI, engine: AsyncEngine, tenant: UUID, *, step_up: bool = True
) -> UUID:
    who = await person(engine, tenant)
    await join_role(engine, tenant, who, BuiltinRole.ADMIN)
    act_as(app, tenant, *await held(engine, tenant, who), who=who, step_up=step_up)
    return who


def admin_caps() -> tuple[str, ...]:
    return tuple(sorted(ADMIN))


def add(http: TestClient, name: str = "Uma Sankar", **extra: Any) -> dict[str, Any]:
    body = {
        "full_name": name,
        "work_email": f"{name.split(maxsplit=1)[0].lower()}-{uuid7().hex[:6]}@keystone.example",
        "joined_on": "2024-12-11",
        **extra,
    }
    made = http.post(f"{STAFF}/add", json=body)
    assert made.status_code == 201, made.text
    return made.json()


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json().get("code", "")
