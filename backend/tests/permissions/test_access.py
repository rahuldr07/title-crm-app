from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.permissions.conftest import company, join_role, person, resolved, second
from tests.staff.conftest import ROLES, act_as, problem, served, sign_in_admin
from titlecrm.core.database import transaction
from titlecrm.modules.permissions.models import BuiltinRole, Role, RoleGrant

__all__ = ["served"]

ACCESS = "/api/permissions/accounts/{}/access"
LATER = (datetime.now(UTC) + timedelta(days=24)).isoformat()


def ok(response: Any, status: int = 200) -> Any:
    assert response.status_code == status, response.text
    return response.json()


async def hr_cover(engine: AsyncEngine, tenant: UUID) -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=made, tenant_id=tenant, name="HR approver"))
        await ctx.db.flush()
        for permission in ("leave.approve", "attendance.approve"):
            ctx.db.add(
                RoleGrant(tenant_id=tenant, role_id=made, permission=permission, scope="company")
            )
    return made


async def test_a_second_role_until_a_date_is_previewed_given_and_logged(
    served: Any, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    roles = {r["key"]: r["id"] for r in ok(http.get(ROLES)) if r["key"]}
    priya = await person(company_engine, tenant)
    await join_role(company_engine, tenant, priya, BuiltinRole.STAFF)
    cover = await hr_cover(company_engine, tenant)
    body = {
        "role_id": roles["staff"],
        "second_role_id": str(cover),
        "second_ends_at": LATER,
        "reason": "Covers while the HR manager is away",
    }
    preview = ok(http.post(f"{ACCESS.format(priya)}/preview", json=body))
    assert [(row["permission"], row["scope"]) for row in preview["gains"]] == [
        ("attendance.approve", "company"),
        ("leave.approve", "company"),
    ]
    assert "leave.approve" not in (await resolved(company_engine, tenant, priya)).held
    done = ok(http.post(ACCESS.format(priya), json=body))
    assert [(m["name"], m["primary"], m["ends_at"] is not None) for m in done["memberships"]] == [
        ("Staff", True, False),
        ("HR approver", False, True),
    ]
    found = await resolved(company_engine, tenant, priya)
    assert "leave.approve" in found.held
    assert [(role.name, role.ends_at is not None) for role in found.roles] == [
        ("Staff", False),
        ("HR approver", True),
    ]
    holders = next(r for r in ok(http.get(ROLES)) if r["id"] == str(cover))["holders"]
    assert [(h["account_id"], h["primary"]) for h in holders] == [(str(priya), False)]
    with owner.connect() as db:
        kinds = db.execute(
            text(
                "SELECT count(*) FROM security_events WHERE kind = 'permissions.access_changed'"
                " AND tenant_id = :t"
            ),
            {"t": tenant},
        ).scalar_one()
    assert kinds == 1


async def test_the_second_role_refusals(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    roles = {r["key"]: r["id"] for r in ok(http.get(ROLES)) if r["key"]}
    asha = await person(company_engine, tenant)
    await join_role(company_engine, tenant, asha, BuiltinRole.STAFF)
    past = (datetime.now(UTC) - timedelta(days=1)).isoformat()
    base = {"role_id": roles["staff"], "reason": "test"}
    for extra, expected in (
        ({"second_role_id": roles["admin"]}, (409, "permissions.owner_second")),
        ({"second_role_id": roles["staff"]}, (422, "permissions.same_role")),
        (
            {"second_role_id": roles["lead"], "second_ends_at": past},
            (422, "permissions.ends_in_past"),
        ),
        ({"second_ends_at": LATER}, (422, "permissions.end_without_role")),
        ({"second_role_id": str(uuid7())}, (404, "permissions.role_not_found")),
    ):
        assert problem(http.post(ACCESS.format(asha), json={**base, **extra})) == expected
    assert problem(http.post(ACCESS.format(who), json=base)) == (409, "permissions.own_access")
    assert problem(http.post(ACCESS.format(uuid7()), json=base)) == (
        404,
        "permissions.unknown_subject",
    )


async def test_a_manager_gives_a_second_role_only_within_their_reach(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    roles = {r["key"]: r["id"] for r in ok(http.get(ROLES)) if r["key"]}
    manager, asha = await person(company_engine, tenant), await person(company_engine, tenant)
    await join_role(company_engine, tenant, manager, BuiltinRole.LEAD)
    await join_role(company_engine, tenant, asha, BuiltinRole.STAFF)
    managers = uuid7()
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=managers, tenant_id=tenant, name="Role managers"))
        await ctx.db.flush()
        ctx.db.add(
            RoleGrant(
                tenant_id=tenant, role_id=managers, permission="roles.manage", scope="company"
            )
        )
    await second(company_engine, tenant, manager, managers)
    found = await resolved(company_engine, tenant, manager)
    act_as(app, tenant, *found.held, who=manager, granted=found.grants)
    cover = await hr_cover(company_engine, tenant)
    wide = {"role_id": roles["staff"], "second_role_id": str(cover), "reason": "test"}
    assert problem(http.post(ACCESS.format(asha), json=wide)) == (403, "permissions.beyond_own")
    within = {"role_id": roles["staff"], "second_role_id": roles["lead"], "reason": "test"}
    assert ok(http.post(ACCESS.format(asha), json=within))["memberships"][1]["name"] == "Lead"
