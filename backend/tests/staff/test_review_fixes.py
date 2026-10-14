from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.staff.conftest import (
    DEPARTMENTS,
    STAFF,
    act_as,
    add,
    admin_caps,
    problem,
    sign_in_admin,
)

type Served = tuple[FastAPI, TestClient]
HISTORY = "/api/permissions/changes/history"


def without(*dropped: str) -> tuple[str, ...]:
    return tuple(c for c in admin_caps() if c not in dropped)


def granting_department(http: TestClient, name: str = "Granting") -> str:
    made = http.post(f"{DEPARTMENTS}/add", json={"name": name}).json()
    granted = http.post(
        "/api/permissions/changes",
        json={
            "grants": [
                {
                    "kind": "department",
                    "subject_id": made["id"],
                    "capability": "loans.approve",
                    "effect": "allow",
                }
            ],
            "reason": "test",
        },
    )
    assert granted.status_code == 201, granted.text
    return made["id"]


def plain_department(http: TestClient, name: str = "Plain") -> str:
    return http.post(f"{DEPARTMENTS}/add", json={"name": name}).json()["id"]


async def test_moving_a_linked_account_into_a_granting_department_needs_manage_and_a_step_up(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    granting, plain = granting_department(http), plain_department(http)
    made = add(http, "Linked One")
    assert http.post(f"{STAFF}/{made['id']}/invite", json={}).status_code == 200
    unlinked = add(http, "Unlinked One")
    events = len(http.get(HISTORY).json())
    act_as(app, tenant, *without("permissions.manage"), who=who)
    refused = http.post(f"{STAFF}/{made['id']}/change", json={"department_ids": [granting]})
    assert problem(refused) == (403, "permissions.missing")
    assert http.get(f"{STAFF}/{made['id']}").json()["department_ids"] == []
    allowed = http.post(f"{STAFF}/{made['id']}/change", json={"department_ids": [plain]})
    assert allowed.status_code == 200
    free = http.post(f"{STAFF}/{unlinked['id']}/change", json={"department_ids": [granting]})
    assert free.status_code == 200
    act_as(app, tenant, *admin_caps(), who=who, step_up=False)
    stale = http.post(f"{STAFF}/{made['id']}/change", json={"department_ids": [granting]})
    assert problem(stale) == (401, "auth.step_up_required")
    act_as(app, tenant, *admin_caps(), who=who)
    assert len(http.get(HISTORY).json()) == events
    moved = http.post(f"{STAFF}/{made['id']}/change", json={"department_ids": [granting]})
    assert moved.status_code == 200, moved.text
    logged = http.get(HISTORY).json()
    assert len(logged) == events + 1
    assert logged[0]["actor_id"] == str(who)
    act_as(app, tenant, *without("permissions.manage"), who=who)
    leaving = http.post(f"{STAFF}/{made['id']}/change", json={"department_ids": []})
    assert problem(leaving) == (403, "permissions.missing")


async def test_inviting_into_a_granting_department_needs_manage_permissions(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    granting = granting_department(http)
    made = add(http, "Invitee One", department_ids=[granting])
    act_as(app, tenant, *without("permissions.manage"), who=who)
    refused = http.post(f"{STAFF}/{made['id']}/invite", json={})
    assert problem(refused) == (403, "permissions.missing")
    assert http.get(f"{STAFF}/{made['id']}").json()["account_id"] is None
    act_as(app, tenant, *admin_caps(), who=who)
    assert http.post(f"{STAFF}/{made['id']}/invite", json={}).status_code == 200
