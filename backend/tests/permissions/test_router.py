from collections.abc import Iterator
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.core.test_dependencies import serve
from tests.permissions.conftest import (
    LEAD,
    grant,
    join_department,
    join_role,
    new_department,
    person,
)
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.auth.models import AccountStatus
from titlecrm.modules.permissions.models import BuiltinRole, GrantEffect

HOLDERS = "/api/permissions/capabilities/{}/holders"


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as client:
        yield app, client
    settings.cache_clear()


def act_as(app: FastAPI, tenant: UUID, *capabilities: str) -> None:
    who = Identity(tenant, UserActor(uuid7()), frozenset(capabilities))
    app.dependency_overrides[identity] = lambda: who


def source(capability: str, via: str, subject: UUID, effect: str) -> dict[str, str]:
    return {"capability": capability, "via": via, "subject_id": str(subject), "effect": effect}


async def test_holders_explain_why_including_denies(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, client = served
    holding, denied = await person(company_engine, tenant), await person(company_engine, tenant)
    gone = await person(company_engine, tenant, AccountStatus.DISABLED)
    role = await join_role(company_engine, tenant, holding, BuiltinRole.ADMIN)
    for who in (denied, gone):
        await join_role(company_engine, tenant, who, BuiltinRole.ADMIN)
    await grant(company_engine, tenant, "permissions.view", GrantEffect.DENY, account_id=denied)
    act_as(app, tenant, "permissions.view")
    assert client.get(HOLDERS.format("permissions.view")).json() == [
        {
            "account_id": str(holding),
            "holds": True,
            "sources": [source("permissions.view", "role", role, "allow")],
        },
        {
            "account_id": str(denied),
            "holds": False,
            "sources": [
                source("permissions.view", "person", denied, "deny"),
                source("permissions.view", "role", role, "allow"),
            ],
        },
    ]
    missing = client.get(HOLDERS.format("orders.fly"))
    assert (missing.status_code, missing.json()["code"]) == (
        404,
        "permissions.unknown_capability",
    )


async def test_account_permissions_list_roles_departments_and_sources(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, client = served
    who, department = (
        await person(company_engine, tenant),
        await new_department(company_engine, tenant),
    )
    role = await join_role(company_engine, tenant, who, BuiltinRole.LEAD)
    await join_department(company_engine, tenant, who, department)
    await grant(
        company_engine, tenant, "loans.approve", GrantEffect.ALLOW, department_id=department
    )
    act_as(app, tenant, "permissions.view")
    capabilities = sorted(LEAD | {"loans.approve"})
    assert client.get(f"/api/permissions/accounts/{who}").json() == {
        "account_id": str(who),
        "roles": [str(role)],
        "departments": [str(department)],
        "capabilities": capabilities,
        "sources": [
            source(capability, "department", department, "allow")
            if capability == "loans.approve"
            else source(capability, "role", role, "allow")
            for capability in capabilities
        ],
    }
    nobody = uuid7()
    assert client.get(f"/api/permissions/accounts/{nobody}").json() == {
        "account_id": str(nobody),
        "roles": [],
        "departments": [],
        "capabilities": [],
        "sources": [],
    }


async def test_permission_reads_need_permissions_view(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, client = served
    act_as(app, tenant, "permissions.manage", "audit.view")
    for path in (HOLDERS.format("permissions.view"), f"/api/permissions/accounts/{uuid7()}"):
        response = client.get(path)
        assert (response.status_code, response.json()["code"]) == (403, "permissions.missing")


async def test_any_member_reads_the_catalogue_the_contract_publishes(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, client = served
    act_as(app, tenant)
    found = client.get("/api/permissions/catalogue").json()
    assert len(found["permissions"]) == 71
    assert found["permissions"][0] == {
        "key": "orders.view",
        "area": "orders",
        "label": "See orders, stages and history",
        "scopes": ["own", "department", "company"],
        "level": "view",
        "sensitive": False,
        "step_up": False,
        "passkey": False,
        "added_in": "2026-11-04",
    }
    assert {"key": "payroll", "label": "Payroll", "sensitive": True} in found["areas"]
    assert {
        "key": "orders.view.all",
        "grants": [{"permission": "orders.view", "scope": "company"}],
    } in found["legacy"]
    published = app.openapi()["paths"]["/api/permissions/catalogue"]["get"]["x-catalogue"]
    assert published == found
