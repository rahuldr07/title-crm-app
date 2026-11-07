from typing import Any
from uuid import UUID

from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.permissions.conftest import join_role, person, resolved, second
from tests.staff.conftest import ROLES, act_as, admin_caps, problem, served, sign_in_admin
from titlecrm.core.catalogue import PERMISSIONS, TEMPLATES
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["served"]

TEMPLATES_PATH = "/api/permissions/templates"
REASON = "Cover for the HR manager"


def made(response: Any, status: int = 201) -> Any:
    assert response.status_code == status, response.text
    return response.json()


async def test_templates_are_listed_in_order_with_their_grants(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    found = made(http.get(TEMPLATES_PATH), 200)
    assert [row["key"] for row in found] == list(TEMPLATES)
    hr = next(row for row in found if row["key"] == "hr")
    assert (hr["name"], hr["version"], hr["grants"]["pay.view"]) == ("HR", 1, "company")
    act_as(app, tenant, "people.view")
    assert problem(http.get(TEMPLATES_PATH)) == (403, "permissions.missing")


async def test_a_role_from_a_template_needs_a_step_up_and_a_reason(
    served: Any, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    body = {"name": "HR approver", "from_template": "hr"}
    assert problem(http.post(f"{ROLES}/add", json=body)) == (422, "permissions.reason_needed")
    found = made(http.post(f"{ROLES}/add", json={**body, "reason": REASON}))
    assert found["grants"] == {k: v.value for k, v in TEMPLATES["hr"].grants.items()}
    assert (found["template_key"], found["template_version"], found["holders"]) == ("hr", 1, [])
    assert (found["is_owner"], found["protected"], found["new_permissions"]) == (False, False, [])
    assert "payroll.view" in found["capabilities"]
    empty = made(http.post(f"{ROLES}/add", json={"name": "Nothing yet"}))
    assert (empty["grants"], empty["capabilities"]) == ({}, [])
    act_as(app, tenant, *admin_caps(), who=who, step_up=False)
    stale = http.post(f"{ROLES}/add", json={**body, "name": "Late", "reason": REASON})
    assert problem(stale) == (401, "auth.step_up_required")
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT count(*) FROM permission_events WHERE tenant_id = :t"
                " AND detail -> 'roles' ? :r"
            ),
            {"t": tenant, "r": found["id"]},
        ).scalar_one()
    assert logged == 1


async def test_a_copy_takes_the_grants_and_explicit_grants_are_checked(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    lead = next(r for r in made(http.get(ROLES), 200) if r["key"] == "lead")
    copy = made(
        http.post(f"{ROLES}/add", json={"name": "Lead copy", "copy_of": lead["id"], "reason": "x"})
    )
    assert copy["grants"] == lead["grants"]
    both = {"name": "Both", "from_template": "hr", "copy_of": lead["id"], "reason": "x"}
    assert problem(http.post(f"{ROLES}/add", json=both)) == (422, "permissions.one_source")
    missing = {"name": "Missing", "from_template": "pilot", "reason": "x"}
    assert problem(http.post(f"{ROLES}/add", json=missing)) == (
        404,
        "permissions.template_not_found",
    )
    unknown = {"name": "Odd", "grants": {"orders.fly": "own"}, "reason": "x"}
    assert problem(http.post(f"{ROLES}/add", json=unknown)) == (
        422,
        "permissions.unknown_permission",
    )
    narrow = {"name": "Narrow", "grants": {"orders.create": "own"}, "reason": "x"}
    assert problem(http.post(f"{ROLES}/add", json=narrow)) == (
        422,
        "permissions.scope_not_offered",
    )


async def test_changing_a_roles_grants_previews_and_reports_the_impact_on_its_holders(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    led = await person(company_engine, tenant)
    await join_role(company_engine, tenant, led, BuiltinRole.LEAD)
    lead = next(r for r in made(http.get(ROLES), 200) if r["key"] == "lead")
    wanted = {
        **{k: v for k, v in lead["grants"].items() if k != "orders.view"},
        "orders.view": "own",
        "pay.view": "company",
    }
    preview = made(
        http.post(f"{ROLES}/preview", json={"role_id": lead["id"], "grants": wanted}), 200
    )
    assert preview["holders"] == 1
    assert [(row["permission"], row["sensitive"]) for row in preview["gains"]] == [
        ("pay.view", True)
    ]
    assert [(row["permission"], row["scope"], row["was"]) for row in preview["narrowings"]] == [
        ("orders.view", "own", "department")
    ]
    fresh = made(http.post(f"{ROLES}/preview", json={"grants": wanted}), 200)
    assert (fresh["holders"], fresh["gains"]) == (0, [])
    saved = made(
        http.post(f"{ROLES}/{lead['id']}/change", json={"grants": wanted, "reason": REASON}), 200
    )
    assert saved["grants"] == wanted
    assert saved["reviewed_at"] is not None
    assert "payroll.view" in (await resolved(company_engine, tenant, led)).held
    history = made(
        http.get("/api/permissions/changes/history", params={"role_id": lead["id"]}), 200
    )
    assert [entry["reason"] for entry in history] == [REASON]
    assert history[0]["detail"]["gains"][0]["permission"] == "pay.view"


async def test_the_owner_role_keeps_every_permission_but_its_name_can_change(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    owner_role = next(r for r in made(http.get(ROLES), 200) if r["is_owner"])
    assert set(owner_role["grants"]) == set(PERMISSIONS)
    assert owner_role["new_permissions"] == []
    fixed = http.post(
        f"{ROLES}/{owner_role['id']}/change", json={"grants": {}, "reason": "Trim the owner"}
    )
    assert problem(fixed) == (409, "permissions.owner_fixed")
    renamed = made(http.post(f"{ROLES}/{owner_role['id']}/change", json={"name": "Owner"}), 200)
    assert renamed["name"] == "Owner"


async def test_permissions_added_after_a_review_are_flagged_new_until_saved(
    served: Any, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    lead = next(r for r in made(http.get(ROLES), 200) if r["key"] == "lead")
    with owner.begin() as db:
        db.execute(
            text("UPDATE roles SET reviewed_at = '2026-11-01T00:00Z' WHERE id = :r"),
            {"r": lead["id"]},
        )
    flagged = next(r for r in made(http.get(ROLES), 200) if r["id"] == lead["id"])
    assert set(flagged["new_permissions"]) == set(PERMISSIONS)
    made(http.post(f"{ROLES}/{lead['id']}/change", json={"description": "Runs a floor"}), 200)
    saved = next(r for r in made(http.get(ROLES), 200) if r["id"] == lead["id"])
    assert saved["new_permissions"] == []


async def test_removing_a_role_in_use_asks_where_its_people_go(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    roles = {r["key"]: r for r in made(http.get(ROLES), 200) if r["key"]}
    led, covered = await person(company_engine, tenant), await person(company_engine, tenant)
    await join_role(company_engine, tenant, led, BuiltinRole.LEAD)
    await join_role(company_engine, tenant, covered, BuiltinRole.STAFF)
    await second(company_engine, tenant, covered, UUID(roles["lead"]["id"]))
    lead_id = roles["lead"]["id"]
    assert problem(http.post(f"{ROLES}/{lead_id}/remove")) == (422, "permissions.move_to_needed")
    to_owner = http.post(f"{ROLES}/{lead_id}/remove", json={"move_to": roles["admin"]["id"]})
    assert problem(to_owner) == (409, "permissions.owner_second")
    to_self = http.post(f"{ROLES}/{lead_id}/remove", json={"move_to": lead_id})
    assert problem(to_self) == (422, "permissions.same_role")
    moved = http.post(f"{ROLES}/{lead_id}/remove", json={"move_to": roles["staff"]["id"]})
    assert moved.status_code == 204, moved.text
    staff = next(r for r in made(http.get(ROLES), 200) if r["key"] == "staff")
    assert sorted((h["account_id"], h["primary"]) for h in staff["holders"]) == sorted(
        [(str(led), True), (str(covered), True)]
    )
