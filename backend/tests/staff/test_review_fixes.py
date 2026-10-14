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


async def test_setting_sealed_or_bank_fields_needs_a_step_up_but_ctc_alone_does_not(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    made = add(http, "Pay Person")
    path = f"{STAFF}/{made['id']}/pay/set"
    act_as(app, tenant, *admin_caps(), who=who, step_up=False)
    bodies: list[dict[str, str | None]] = [
        {"pan": "ABCDE1234F"},
        {"bank_account": "123456789012"},
        {"bank_ifsc": "HDFC0001234"},
        {"bank_account_name": "Pay Person"},
        {"pan": None},
    ]
    for body in bodies:
        assert problem(http.post(path, json=body)) == (401, "auth.step_up_required"), body
    assert http.post(path, json={"annual_ctc": "120000.00"}).status_code == 200
    act_as(app, tenant, *admin_caps(), who=who)
    assert http.post(path, json={"pan": "ABCDE1234F"}).status_code == 200


async def test_pay_is_returned_from_a_write_only_to_a_viewer(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    made = add(http, "Blind Writer")
    path = f"{STAFF}/{made['id']}/pay/set"
    act_as(app, tenant, *without("people.pay.view"), who=who)
    blind = http.post(path, json={"pan": "ABCDE1234F", "annual_ctc": "99000.00"})
    assert blind.status_code == 200, blind.text
    assert blind.json() is None
    act_as(app, tenant, *admin_caps(), who=who)
    shown = http.get(f"{STAFF}/{made['id']}/pay").json()
    assert (shown["has"]["pan"], shown["annual_ctc"]) == (True, "99000.00")
    assert http.post(path, json={"annual_ctc": "99001.00"}).json()["annual_ctc"] == "99001.00"


async def test_ctc_history_is_kept_and_visible_only_to_pay_viewers(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    made = add(http, "History Person")
    path = f"{STAFF}/{made['id']}/pay"
    assert http.get(f"{path}/history").json() == []
    http.post(f"{path}/set", json={"annual_ctc": "100000.00", "ctc_effective_on": "2025-04-01"})
    http.post(f"{path}/set", json={"pan": "ABCDE1234F"})
    http.post(f"{path}/set", json={"annual_ctc": "120000.00", "ctc_effective_on": "2026-04-01"})
    kept = http.get(f"{path}/history").json()
    assert [(row["annual_ctc"], row["effective_on"]) for row in kept] == [
        ("120000.00", "2026-04-01"),
        ("100000.00", "2025-04-01"),
    ]
    assert kept[0]["set_by_id"] == str(who)
    act_as(app, tenant, *without("people.pay.view"), who=who)
    assert problem(http.get(f"{path}/history")) == (403, "permissions.missing")
