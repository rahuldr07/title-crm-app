from datetime import datetime
from typing import Any
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import client, signed_in
from tests.flows.access import MISSING, ROLES, Company, ok, problem
from titlecrm.core.catalogue import OWNER_GRANTS
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction

__all__ = ["client"]

SETUP = "/api/setup"
STAFF = "/api/staff"
PROVISION = text("provision_tenant(:id, :slug, :name, 'standard', 50, :email, 'Harry Whitfield')")


def steps(company: Company) -> dict[str, dict[str, Any]]:
    return {row["key"]: row for row in ok(company.get("owner", SETUP))}


def open_steps(company: Company) -> list[str]:
    return [key for key, row in steps(company).items() if not row["done"]]


async def provisioned(client: TestClient, engine: AsyncEngine, owner: Engine) -> Company:
    tenant = uuid7()
    email = f"harry-{tenant.hex[:8]}@keystone.example"
    platform = RequestContext(scope=Scope.PLATFORM, actor=SystemActor("tests.provision"))
    async with transaction(engine, platform) as ctx:
        await ctx.db.execute(
            select(PROVISION),
            {"id": tenant, "slug": f"ks-{tenant.hex}", "name": "Keystone Title", "email": email},
        )
    with owner.begin() as db:
        first = db.execute(
            text("UPDATE accounts SET status = 'active' WHERE tenant_id = :t RETURNING id"),
            {"t": tenant},
        ).scalar_one()
    company = Company(client, engine, owner, tenant)
    company.accounts["owner"] = first
    company.sessions["owner"] = await signed_in(engine, tenant, first, "password+passkey")
    return company


async def test_a_new_company_is_set_up_step_by_step_from_its_own_data(
    client: TestClient, company_engine: AsyncEngine, owner: Engine
) -> None:
    company = await provisioned(client, company_engine, owner)
    me = company.me("owner")
    assert [(r["name"], r["primary"]) for r in me["roles"]] == [("Company admin", True)]
    assert me["grants"] == {k: v.value for k, v in OWNER_GRANTS.items()}

    first = steps(company)
    assert list(first) == ["profile", "depts", "clients", "staff", "roles", "sla", "holidays"]
    assert open_steps(company) == ["profile", "depts", "roles", "holidays"]
    pipeline = sorted(
        (d for d in ok(company.get("owner", "/api/departments")) if d["pipeline_position"]),
        key=lambda d: d["pipeline_position"],
    )
    assert first["depts"]["missing"] == [d["name"] for d in pipeline]

    ok(company.post("owner", "/api/company/change", {"home_state": "Karnataka"}))
    assert steps(company)["profile"]["done"]

    recording = ok(company.post("owner", "/api/departments/add", {"name": "Recording"}), 201)
    assert recording["pipeline_position"] is None
    typing = next(d for d in pipeline if d["code"] == "typing")
    ok(company.post("owner", f"/api/departments/{typing['id']}/change", {"name": "Data entry"}))
    named = steps(company)["depts"]["missing"]
    assert "Data entry" in named
    assert "Recording" not in named

    hired = []
    for index, stage in enumerate(pipeline):
        body = {
            "full_name": f"Worker {index}",
            "work_email": f"worker{index}-{uuid7().hex[:6]}@keystone.example",
            "joined_on": "2025-01-06",
            "department_ids": [stage["id"]],
        }
        hired.append(ok(company.post("owner", f"{STAFF}/add", body), 201))
    staffed = steps(company)
    assert staffed["depts"]["done"]
    assert staffed["staff"]["missing"] == [p["full_name"] for p in hired]

    lead = company.roles()["Lead"]["id"]
    accounts = []
    for index, member in enumerate(hired):
        invite: dict[str, str] = {"role_id": lead} if index == 0 else {}
        done = ok(company.post("owner", f"{STAFF}/{member['id']}/invite", invite))
        accounts.append(UUID(done["staff"]["account_id"]))
    invited = steps(company)
    assert (invited["staff"]["done"], invited["staff"]["count"]) == (True, len(pipeline))
    assert invited["roles"]["done"]

    client_row = ok(company.post("owner", "/api/clients/add", {"code": "MGR", "name": "MGR"}), 201)
    assert steps(company)["clients"]["missing"] == ["MGR"]
    year = datetime.now(ZoneInfo("Asia/Kolkata")).year
    rate = {"client_id": client_row["id"], "effective_from": f"{year}-01-01", "amount": "75.00"}
    ok(company.post("owner", "/api/rate-cards/add", rate), 201)
    for calendar in ("staff", "client"):
        holiday = {"day": f"{year}-12-25", "name": "Christmas", "calendar": calendar}
        ok(company.post("owner", "/api/company/holidays/add", holiday), 201)
    assert open_steps(company) == []

    worker = accounts[1]
    company.accounts["worker"] = worker
    with owner.begin() as db:
        db.execute(text("UPDATE accounts SET status = 'active' WHERE id = :a"), {"a": worker})
    company.sessions["worker"] = await signed_in(
        company_engine, company.tenant, worker, "password+passkey"
    )
    assert problem(company.get("worker", SETUP)) == MISSING
    assert problem(company.get("worker", ROLES)) == MISSING
