from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.permissions.conftest import ADMIN, STAFF
from tests.privacy.conftest import Team
from tests.privacy.test_requests import file, give_pay, process
from tests.staff.conftest import act_as, admin_caps, problem, served, sign_in_admin
from titlecrm.modules.privacy.rules import Kind, RequestKind

pytestmark = pytest.mark.usefixtures("keys")
PRIVACY = "/api/privacy"
type Served = tuple[FastAPI, TestClient]
__all__ = ["served"]


def test_the_catalog_gives_everyone_privacy_request_and_only_admins_the_manager_capability() -> (
    None
):
    assert "privacy.request" in STAFF
    assert "privacy.requests.manage" in ADMIN
    assert "privacy.requests.manage" not in STAFF


async def test_the_endpoints_file_process_and_export(
    served: Served, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    listed = http.get(f"{PRIVACY}/retention")
    assert listed.status_code == 200
    assert {row["kind"] for row in listed.json()} == {kind.value for kind in Kind}
    changed = http.post(
        f"{PRIVACY}/retention/change", json={"kind": "security_events", "keep_days": 100}
    )
    assert problem(changed) == (422, "privacy.below_minimum")
    made = http.post(f"{PRIVACY}/requests/add", json={"kind": "access", "note": "Please"})
    assert made.status_code == 201, made.text
    again = http.post(f"{PRIVACY}/requests/add", json={"kind": "access"})
    assert problem(again) == (409, "privacy.already_open")
    done = http.post(f"{PRIVACY}/requests/{made.json()['id']}/process", json={})
    assert done.status_code == 200, done.text
    assert done.json()["request"]["status"] == "completed"
    assert "account" in done.json()["export"]["sections"]
    got = http.post(f"{PRIVACY}/requests/{made.json()['id']}/download")
    assert got.status_code == 200
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT detail FROM security_events WHERE tenant_id = :t"
                " AND kind = 'privacy.downloaded'"
            ),
            {"t": tenant},
        ).scalars()
        assert [row["request"] for row in logged] == [made.json()["id"]]
    assert (
        http.get(f"{PRIVACY}/requests", params={"status": "completed"}).json()[0]["id"]
        == (made.json()["id"])
    )
    assert http.get(f"{PRIVACY}/retention/runs").json() == []


async def test_a_person_without_the_manager_capability_is_refused_the_admin_screens(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, *STAFF)
    assert problem(http.get(f"{PRIVACY}/retention")) == (403, "permissions.missing")
    assert problem(http.get(f"{PRIVACY}/retention/runs")) == (403, "permissions.missing")
    assert problem(http.post(f"{PRIVACY}/retention/run")) == (403, "permissions.missing")
    nobody = http.post(f"{PRIVACY}/requests/add", json={"kind": "access"})
    assert problem(nobody) == (404, "privacy.subject_not_found")


async def test_a_stepped_up_manager_downloads_an_export_with_sealed_values(
    served: Served, company_engine: AsyncEngine, team: Team, owner: Engine
) -> None:
    app, http = served
    await give_pay(company_engine, team, team.first)
    request = await file(
        company_engine,
        team,
        team.admin,
        RequestKind.ACCESS,
        subject_staff_member_id=team.first.member,
    )
    await process(company_engine, team, request)
    act_as(app, team.tenant, *admin_caps(), who=team.admin.account)
    got = http.post(f"{PRIVACY}/requests/{request}/download")
    assert got.status_code == 200, got.text
    assert got.json()["sealed_values_included"] is True
    with owner.connect() as db:
        kinds = db.execute(
            text("SELECT kind FROM security_events WHERE tenant_id = :t"), {"t": team.tenant}
        ).scalars()
        assert "staff.pay_exported" in set(kinds)
