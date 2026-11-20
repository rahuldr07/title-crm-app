from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.core.test_dependencies import serve
from tests.permissions.conftest import (
    TEAM_LEAD,
    company,
    join_department,
    join_role,
    new_department,
    person,
    second,
)
from titlecrm.core.catalogue import TEMPLATES
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.auth.models import AccountStatus
from titlecrm.modules.permissions.models import BuiltinRole, Role, RoleGrant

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


async def test_holders_explain_why_through_roles(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, client = served
    holding, viewer = await person(company_engine, tenant), await person(company_engine, tenant)
    gone = await person(company_engine, tenant, AccountStatus.DISABLED)
    role = await join_role(company_engine, tenant, holding, BuiltinRole.ADMIN)
    await join_role(company_engine, tenant, gone, BuiltinRole.ADMIN)
    await join_role(company_engine, tenant, viewer, BuiltinRole.STAFF)
    act_as(app, tenant, "permissions.view")
    assert client.get(HOLDERS.format("permissions.view")).json() == [
        {
            "account_id": str(holding),
            "holds": True,
            "sources": [source("permissions.view", "role", role, "allow")],
        },
    ]
    missing = client.get(HOLDERS.format("orders.fly"))
    assert (missing.status_code, missing.json()["code"]) == (
        404,
        "permissions.unknown_capability",
    )


async def test_effective_access_names_each_permissions_scope_and_source_roles(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, client = served
    who, department = (
        await person(company_engine, tenant),
        await new_department(company_engine, tenant),
    )
    role = await join_role(company_engine, tenant, who, BuiltinRole.LEAD)
    await join_department(company_engine, tenant, who, department)
    cover = uuid7()
    until = datetime.now(UTC) + timedelta(days=5)
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=cover, tenant_id=tenant, name="HR cover"))
        await ctx.db.flush()
        for permission in ("leave.approve", "pay.view"):
            ctx.db.add(
                RoleGrant(tenant_id=tenant, role_id=cover, permission=permission, scope="company")
            )
    await second(company_engine, tenant, who, cover, until)
    act_as(app, tenant, "permissions.view")
    found = client.get(f"/api/permissions/accounts/{who}").json()
    assert (found["roles"], found["departments"]) == ([str(role), str(cover)], [str(department)])
    assert found["capabilities"] == sorted(TEAM_LEAD | {"payroll.view"})
    assert found["sources"] == []
    assert [(m["name"], m["primary"], m["ends_at"] is not None) for m in found["memberships"]] == [
        ("Lead", True, False),
        ("HR cover", False, True),
    ]
    by_key = {row["permission"]: row for row in found["grants"]}
    assert by_key["leave.approve"]["scope"] == "company"
    assert [(s["name"], s["scope"]) for s in by_key["leave.approve"]["sources"]] == [
        ("Lead", "department"),
        ("HR cover", "company"),
    ]
    assert [(s["name"], s["ends_at"] is not None) for s in by_key["pay.view"]["sources"]] == [
        ("HR cover", True)
    ]
    assert set(by_key) == set(TEMPLATES["lead"].grants) | {"pay.view"}
    nobody = client.get(f"/api/permissions/accounts/{uuid7()}")
    assert (nobody.status_code, nobody.json()["code"]) == (404, "permissions.unknown_subject")
    placed = await person(company_engine, tenant)
    await join_department(company_engine, tenant, placed, department)
    found = client.get(f"/api/permissions/accounts/{placed}").json()
    assert (found["departments"], found["memberships"], found["grants"]) == (
        [str(department)],
        [],
        [],
    )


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
    assert len(found["permissions"]) == 75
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
