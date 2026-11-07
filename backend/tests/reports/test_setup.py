from datetime import datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.staff.conftest import (
    DEPARTMENTS,
    ROLES,
    STAFF,
    act_as,
    add,
    problem,
    served,
    sign_in_admin,
)

__all__ = ["served"]

SETUP = "/api/setup"
KEYS = ["profile", "depts", "clients", "staff", "roles", "sla", "holidays"]


def steps(http: TestClient) -> dict[str, dict[str, Any]]:
    found = http.get(SETUP)
    assert found.status_code == 200, found.text
    rows = found.json()
    assert [row["key"] for row in rows] == KEYS
    return {row["key"]: row for row in rows}


def pipeline(http: TestClient) -> list[dict[str, Any]]:
    return sorted(
        (d for d in http.get(DEPARTMENTS).json() if d["pipeline_position"] is not None),
        key=lambda d: d["pipeline_position"],
    )


async def test_each_setup_step_follows_the_companys_own_data(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    stages = pipeline(http)
    first = steps(http)
    assert (first["profile"]["done"], first["profile"]["missing"]) == (False, ["home state"])
    assert first["depts"]["missing"] == [d["name"] for d in stages]
    assert (first["clients"]["done"], first["clients"]["count"]) == (True, 0)
    assert first["staff"]["done"]
    assert first["roles"]["missing"] == ["Lead", "Staff"]
    assert (first["sla"]["done"], first["sla"]["count"]) == (True, 1)
    assert first["holidays"]["missing"] == ["staff holidays", "client holidays"]
    assert http.post("/api/company/change", json={"home_state": "Karnataka"}).status_code == 200
    people = [add(http, f"Worker{n}", department_ids=[d["id"]]) for n, d in enumerate(stages)]
    waiting = steps(http)
    assert (waiting["profile"]["done"], waiting["depts"]["done"]) == (True, True)
    assert waiting["staff"]["missing"] == sorted(p["full_name"] for p in people)
    lead = next(r["id"] for r in http.get(ROLES).json() if r["key"] == "lead")
    for index, member in enumerate(people):
        body: dict[str, str] = {"role_id": lead} if index == 0 else {}
        assert http.post(f"{STAFF}/{member['id']}/invite", json=body).status_code == 200
    client = http.post("/api/clients/add", json={"code": "ACM", "name": "Acme Title"}).json()
    priced = steps(http)
    assert (priced["staff"]["done"], priced["staff"]["count"]) == (True, len(stages))
    assert priced["roles"]["done"]
    assert priced["clients"]["missing"] == ["Acme Title"]
    year = datetime.now(ZoneInfo("Asia/Kolkata")).year
    http.post(
        "/api/rate-cards/add",
        json={"client_id": client["id"], "effective_from": f"{year}-01-01", "amount": "75.00"},
    )
    for calendar in ("staff", "client"):
        http.post(
            "/api/company/holidays/add",
            json={"day": f"{year}-12-25", "name": "Christmas", "calendar": calendar},
        )
    done = steps(http)
    assert [key for key, row in done.items() if not row["done"]] == []


async def test_the_checklist_needs_company_manage_and_never_counts_another_company(
    served: Any, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    year = datetime.now(ZoneInfo("Asia/Kolkata")).year
    for calendar in ("staff", "client"):
        http.post(
            "/api/company/holidays/add",
            json={"day": f"{year}-01-26", "name": "Republic Day", "calendar": calendar},
        )
    assert steps(http)["holidays"]["done"]
    act_as(app, tenant, "people.view", "settings.workflow.manage")
    assert problem(http.get(SETUP)) == (403, "permissions.missing")
    elsewhere = await provision(company_engine)
    await sign_in_admin(app, company_engine, elsewhere)
    assert steps(http)["holidays"]["missing"] == ["staff holidays", "client holidays"]
