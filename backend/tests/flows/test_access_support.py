from datetime import date
from uuid import uuid7

from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import client, coded, csrf, signed_in, use
from tests.auth.test_impersonation import Scene, my_session, platform, scene
from tests.auth.test_links import problem, stepped_up
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.modules.staff.models import StaffMember
from titlecrm.modules.staff.rules import Origin

__all__ = ["client", "coded", "platform", "scene"]

BLOCKED = (403, "auth.impersonation_blocked")


async def test_a_support_session_acts_as_the_person_without_pay_ids_personal_details_or_access(
    scene: Scene, company_engine: AsyncEngine
) -> None:
    member = uuid7()
    async with transaction(company_engine, company(scene.tenant)) as ctx:
        ctx.db.add(
            StaffMember(
                id=member,
                tenant_id=scene.tenant,
                full_name="Private Person",
                origin=Origin.ADDED,
                joined_on=date(2024, 1, 1),
                phone_e164="+919876543210",
                personal_email="private@home.example",
            )
        )
    use(
        scene.client,
        await signed_in(company_engine, scene.tenant, scene.target, "password+passkey"),
    )
    own = my_session(scene)
    assert own["grants"]["pay.view"] == "company"
    detail = scene.client.get(f"/api/staff/{member}").json()
    assert detail["phone_e164"] == "+919876543210"
    staff_role = next(
        r for r in scene.client.get("/api/permissions/roles").json() if r["key"] == "staff"
    )
    stepped_up(scene.owner, scene.client)
    granted = scene.client.post(
        "/api/auth/support-access/grant", json={"hours": 2}, headers=csrf(scene.client)
    )
    assert granted.status_code == 201, granted.text

    started = scene.begin()
    assert started.status_code == 201, started.text
    acting = my_session(scene)
    assert acting["account_id"] == str(scene.target)
    assert acting["impersonation"]["reason"]
    assert {"pay.view", "people.personal", "people.reveal_ids", "roles.manage"}.isdisjoint(
        acting["grants"]
    )
    assert acting["grants"]["orders.view"] == "company"
    hidden = scene.client.get(f"/api/staff/{member}").json()
    assert (hidden["full_name"], hidden["phone_e164"], hidden["personal_email"]) == (
        "Private Person",
        None,
        None,
    )
    assert problem(scene.client.get("/api/payroll/runs")) == BLOCKED
    assert problem(scene.client.get(f"/api/staff/{member}/pay")) == BLOCKED
    assert scene.client.get("/api/permissions/roles").status_code == 403
    widened = scene.client.post(
        f"/api/permissions/roles/{staff_role['id']}/change",
        json={"grants": {"pay.view": "company"}, "reason": "Support tries to widen"},
        headers=csrf(scene.client),
    )
    assert problem(widened) == BLOCKED
    access = scene.client.post(
        f"/api/permissions/accounts/{uuid7()}/access",
        json={"role_id": staff_role["id"], "reason": "Support tries to move someone"},
        headers=csrf(scene.client),
    )
    assert problem(access) == BLOCKED
