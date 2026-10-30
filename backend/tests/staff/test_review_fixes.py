from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.permissions.conftest import company
from tests.staff.conftest import (
    DEPARTMENTS,
    ROLES,
    STAFF,
    act_as,
    add,
    admin_caps,
    problem,
    sign_in_admin,
)
from titlecrm.core.database import transaction
from titlecrm.modules.staff.models import StaffMember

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


def invited(
    http: TestClient, name: str, role: str | None = None, **extra: object
) -> dict[str, str]:
    made = add(http, name, **extra)
    body: dict[str, str] = {} if role is None else {"role_id": role}
    done = http.post(f"{STAFF}/{made['id']}/invite", json=body)
    assert done.status_code == 200, done.text
    return done.json()["staff"]


def lead_role(http: TestClient) -> str:
    return next(r["id"] for r in http.get(ROLES).json() if r["key"] == "lead")


async def test_leaving_a_privileged_account_needs_manage_permissions_and_a_step_up(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    boss = invited(http, "Boss Person", lead_role(http))
    plain = invited(http, "Plain Person")
    body = {"left_on": "2026-10-01", "reason": "Resigned"}
    act_as(app, tenant, *without("permissions.manage"), who=who)
    assert problem(http.post(f"{STAFF}/{boss['id']}/leave", json=body)) == (
        403,
        "permissions.missing",
    )
    assert http.get(f"{STAFF}/{boss['id']}").json()["employment_status"] == "active"
    act_as(app, tenant, *admin_caps(), who=who, step_up=False)
    assert problem(http.post(f"{STAFF}/{boss['id']}/leave", json=body)) == (
        401,
        "auth.step_up_required",
    )
    act_as(app, tenant, *without("permissions.manage"), who=who)
    assert http.post(f"{STAFF}/{plain['id']}/leave", json=body).status_code == 200
    act_as(app, tenant, *admin_caps(), who=who)
    assert http.post(f"{STAFF}/{boss['id']}/leave", json=body).status_code == 200
    act_as(app, tenant, *without("permissions.manage"), who=who)
    assert problem(http.post(f"{STAFF}/{boss['id']}/reactivate")) == (403, "permissions.missing")
    assert http.post(f"{STAFF}/{plain['id']}/reactivate").status_code == 200
    act_as(app, tenant, *admin_caps(), who=who, step_up=False)
    assert problem(http.post(f"{STAFF}/{boss['id']}/reactivate")) == (
        401,
        "auth.step_up_required",
    )
    act_as(app, tenant, *admin_caps(), who=who)
    back = http.post(f"{STAFF}/{boss['id']}/reactivate")
    assert back.status_code == 200
    assert back.json()["employment_status"] == "active"


async def test_reactivating_into_a_granting_department_needs_manage_permissions(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    granting = granting_department(http)
    made = invited(http, "Dept Leaver", department_ids=[granting])
    body = {"left_on": "2026-10-01", "reason": "Resigned"}
    assert http.post(f"{STAFF}/{made['id']}/leave", json=body).status_code == 200
    act_as(app, tenant, *without("permissions.manage"), who=who)
    assert problem(http.post(f"{STAFF}/{made['id']}/reactivate")) == (403, "permissions.missing")


async def test_nobody_can_record_their_own_leaving(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    me = add(http, "Myself", work_email="myself@keystone.example")
    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(
            update(StaffMember).where(StaffMember.id == UUID(me["id"])).values(account_id=who)
        )
    refused = http.post(
        f"{STAFF}/{me['id']}/leave", json={"left_on": "2026-10-01", "reason": "Quit"}
    )
    assert problem(refused) == (409, "staff.own_leave")
    assert http.get(f"{STAFF}/{me['id']}").json()["employment_status"] == "active"


async def test_the_last_day_cannot_be_in_the_future_or_before_joining(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    made = add(http, "Date Person", joined_on="2024-12-11")
    path = f"{STAFF}/{made['id']}/leave"
    future = http.post(path, json={"left_on": "2150-01-01", "reason": "x"})
    assert problem(future) == (422, "staff.left_in_future")
    early = http.post(path, json={"left_on": "2024-12-10", "reason": "x"})
    assert problem(early) == (422, "staff.left_before_joining")
    assert http.post(path, json={"left_on": "2024-12-11", "reason": "x"}).status_code == 200
    moved = http.post(f"{STAFF}/{made['id']}/change", json={"joined_on": "2025-01-01"})
    assert problem(moved) == (422, "staff.left_before_joining")


PERSONAL = (
    "phone_e164",
    "personal_email",
    "address_note",
    "emergency_contact_name",
    "emergency_contact_relation",
    "emergency_contact_phone_e164",
    "born_on",
)


async def test_personal_fields_are_hidden_from_viewers_who_are_not_managers_or_the_person(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    made = add(
        http,
        "Private Person",
        phone_e164="+919876543210",
        personal_email="private@home.example",
        address_note="12 Lake Road",
        emergency_contact_name="Kin",
        emergency_contact_relation="Sister",
        emergency_contact_phone_e164="+919876543211",
        born_on="1990-02-03",
    )
    assert all(made[name] is not None for name in PERSONAL)
    act_as(app, tenant, "people.view", who=who)
    for shown in (http.get(f"{STAFF}/{made['id']}").json(), http.get(STAFF).json()[0]):
        assert all(shown[name] is None for name in PERSONAL), shown
        assert shown["full_name"] == "Private Person"
        assert shown["joined_on"] == "2024-12-11"
    act_as(app, tenant, *admin_caps(), who=who)
    assert http.get(f"{STAFF}/{made['id']}").json()["phone_e164"] == "+919876543210"
    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(
            update(StaffMember).where(StaffMember.id == UUID(made["id"])).values(account_id=who)
        )
    act_as(app, tenant, "people.view", who=who)
    own = http.get(f"{STAFF}/{made['id']}").json()
    assert (own["phone_e164"], own["born_on"]) == ("+919876543210", "1990-02-03")


async def test_a_qc_pairing_to_a_retired_department_is_refused(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    gone = http.post(f"{DEPARTMENTS}/add", json={"name": "Gone"}).json()
    other = http.post(f"{DEPARTMENTS}/add", json={"name": "Other"}).json()
    assert http.post(f"{DEPARTMENTS}/{gone['id']}/remove").status_code == 204
    onto = http.post(
        f"{DEPARTMENTS}/{other['id']}/change", json={"qc_of_department_id": gone["id"]}
    )
    assert problem(onto) == (404, "staff.department_not_found")
    created = http.post(
        f"{DEPARTMENTS}/add", json={"name": "Checker", "qc_of_department_id": gone["id"]}
    )
    assert problem(created) == (404, "staff.department_not_found")
