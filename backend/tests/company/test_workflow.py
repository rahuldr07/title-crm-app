from collections.abc import Iterator
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import act_as, problem
from tests.conftest import provision
from tests.core.test_dependencies import serve
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.main import create_app
from titlecrm.modules.company.models import WorkflowStage
from titlecrm.modules.orders import rules
from titlecrm.modules.staff.models import Department

WORKFLOW = "/api/workflow"
WAITS = ("hold", "doc_req", "clarification", "eff_date", "fee_approval")


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as served_client:
        yield app, served_client
    settings.cache_clear()


async def departments(engine: AsyncEngine, ctx: RequestContext) -> dict[str, UUID]:
    async with transaction(engine, ctx) as tx:
        rows = await tx.db.execute(select(Department.code, Department.id))
        return dict(list(rows.tuples()))


def test_a_new_company_gets_the_owner_seed(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, "orders.view")
    body = http.get(WORKFLOW).json()
    held = {(w["status"], w["stage"]) for w in body["waits"] if w["who"] == "holder"}
    assert held == {(s, st) for s in WAITS for st in ("search", "search_qc")}
    assert len(body["waits"]) == 10
    assert body["scale"] == ["Critical", "Non critical", "MIS", "Average", "Good"]
    assert body["version"] == 1
    assert {s["code"]: s["waiting_on"] for s in body["statuses"]} == {
        "doc_req": "client",
        "hold": "lead",
        "fee_approval": "client",
        "eff_date": "county",
        "clarification": "client",
    }
    assert all(
        s["needs_reason"] and s["pauses_clock"] and not s["retired"] for s in body["statuses"]
    )


async def test_qc_departments_see_the_stage_they_check(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    ctx: RequestContext,
    company_engine: AsyncEngine,
) -> None:
    app, http = served
    found = await departments(company_engine, ctx)
    act_as(app, tenant, "orders.view")
    access = http.get(WORKFLOW).json()["access"]
    assert {"stage": "search", "department_id": str(found["search_qc"]), "access": "sees"} in access
    assert {"stage": "typing", "department_id": str(found["typing_qc"]), "access": "sees"} in access
    works = {(a["stage"], a["department_id"]) for a in access if a["access"] == "works"}
    assert works == {
        (code, str(found[code])) for code in ("search", "search_qc", "typing", "typing_qc", "rts")
    }
    assert len(access) == 7


def test_workflow_stages_match_order_stages() -> None:
    assert [s.value for s in WorkflowStage] == [s.value for s in rules.Stage]


def test_reading_the_workflow_needs_orders_view(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant)
    assert problem(http.get(WORKFLOW)) == (403, "permissions.missing")


async def test_another_company_cannot_read_the_rules(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine
) -> None:
    app, http = served
    other = await provision(company_engine)
    act_as(app, other, "orders.view")
    changed = draft(http.get(WORKFLOW).json())
    changed["scale"] = ["Bad", "Poor", "Fair", "Fine", "Great"]
    act_as(app, other, "settings.workflow.manage")
    assert http.post("/api/workflow/change", json=changed).status_code == 200
    act_as(app, tenant, "orders.view")
    mine = http.get(WORKFLOW).json()
    act_as(app, other, "orders.view")
    theirs = http.get(WORKFLOW).json()
    assert (mine["version"], mine["scale"][0]) == (1, "Critical")
    assert (theirs["version"], theirs["scale"][0]) == (2, "Bad")
    assert len(mine["waits"]) == len(theirs["waits"]) == 10
    assert len(mine["access"]) == len(theirs["access"]) == 7
    assert not {s["id"] for s in mine["statuses"]} & {s["id"] for s in theirs["statuses"]}
    assert not {a["department_id"] for a in mine["access"]} & {
        a["department_id"] for a in theirs["access"]
    }


CHANGE = "/api/workflow/change"
MANAGE = "settings.workflow.manage"


def draft(body: dict[str, Any]) -> dict[str, Any]:
    return {
        "expected_version": body["version"],
        "statuses": [
            {k: s[k] for k in ("code", "needs_reason", "waiting_on", "retired")}
            for s in body["statuses"]
        ],
        "waits": body["waits"],
        "access": body["access"],
        "scale": body["scale"],
    }


def read(app: FastAPI, http: TestClient, tenant: UUID) -> dict[str, Any]:
    act_as(app, tenant, "orders.view")
    return http.get(WORKFLOW).json()


def save(app: FastAPI, http: TestClient, tenant: UUID, body: dict[str, Any]) -> Any:
    act_as(app, tenant, MANAGE, "orders.view")
    return http.post(CHANGE, json=body)


async def test_an_admin_saves_and_the_version_moves(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    ctx: RequestContext,
    company_engine: AsyncEngine,
) -> None:
    app, http = served
    found = await departments(company_engine, ctx)
    body = draft(read(app, http, tenant))
    body["waits"].append({"status": "hold", "stage": "typing", "who": "department"})
    body["scale"] = ["Bad", "Poor", "Fair", "Fine", "Great"]
    saved = save(app, http, tenant, body)
    assert saved.status_code == 200
    assert saved.json()["version"] == 2
    after = read(app, http, tenant)
    assert after["version"] == 2
    assert {"status": "hold", "stage": "typing", "who": "department"} in after["waits"]
    assert after["scale"] == ["Bad", "Poor", "Fair", "Fine", "Great"]
    assert len(after["access"]) == 7
    assert {"stage": "rts", "department_id": str(found["rts"]), "access": "works"} in after[
        "access"
    ]


def test_a_stale_version_is_refused_and_nothing_is_written(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    first = draft(read(app, http, tenant))
    second = draft(read(app, http, tenant))
    first["scale"] = ["Bad", "Poor", "Fair", "Fine", "Great"]
    assert save(app, http, tenant, first).status_code == 200
    second["waits"] = list[dict[str, str]]()
    second["statuses"][0]["retired"] = True
    assert problem(save(app, http, tenant, second)) == (409, "workflow.version_changed")
    after = read(app, http, tenant)
    assert after["version"] == 2
    assert len(after["waits"]) == 10
    assert not any(s["retired"] for s in after["statuses"])
    assert after["scale"] == ["Bad", "Poor", "Fair", "Fine", "Great"]


async def test_a_stage_nobody_works_is_refused(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    ctx: RequestContext,
    company_engine: AsyncEngine,
) -> None:
    app, http = served
    found = await departments(company_engine, ctx)
    body = draft(read(app, http, tenant))
    body["access"] = [a for a in body["access"] if a["stage"] != "typing_qc"]
    body["access"].append(
        {"stage": "typing_qc", "department_id": str(found["typing"]), "access": "sees"}
    )
    refused = save(app, http, tenant, body)
    assert problem(refused) == (422, "workflow.stage_unworked")
    assert refused.json()["detail"] == "Typing QC needs at least one department that works it."
    assert read(app, http, tenant)["version"] == 1


def test_a_status_cannot_be_dropped(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    app, http = served
    body = draft(read(app, http, tenant))
    body["statuses"] = [s for s in body["statuses"] if s["code"] != "hold"]
    assert problem(save(app, http, tenant, body)) == (422, "workflow.no_delete")


def test_a_department_of_no_one_is_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    body = draft(read(app, http, tenant))
    body["access"].append({"stage": "rts", "department_id": str(uuid7()), "access": "sees"})
    assert problem(save(app, http, tenant, body)) == (422, "workflow.unknown_department")
    assert read(app, http, tenant)["version"] == 1


def test_retiring_keeps_the_cells_and_reactivating_brings_them_back(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    body = draft(read(app, http, tenant))
    hold = next(s for s in body["statuses"] if s["code"] == "hold")
    hold["retired"] = True
    assert save(app, http, tenant, body).status_code == 200
    retired = read(app, http, tenant)
    assert next(s for s in retired["statuses"] if s["code"] == "hold")["retired"]
    assert len(retired["waits"]) == 10
    again = draft(retired)
    next(s for s in again["statuses"] if s["code"] == "hold")["retired"] = False
    assert save(app, http, tenant, again).status_code == 200
    back = read(app, http, tenant)
    assert not any(s["retired"] for s in back["statuses"])
    assert back["version"] == 3


def test_staff_cannot_change_the_workflow(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    app, http = served
    body = draft(read(app, http, tenant))
    act_as(app, tenant, "orders.view")
    assert problem(http.post(CHANGE, json=body)) == (403, "permissions.missing")


def test_the_save_is_in_the_audit_log(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    app, http = served
    body = draft(read(app, http, tenant))
    body["waits"] = [w for w in body["waits"] if w["stage"] != "search_qc"]
    assert save(app, http, tenant, body).status_code == 200
    act_as(app, tenant, "audit.view")
    rows = http.get("/api/audit/entries", params={"table": "waiting_rules"}).json()
    saved = [r["operation"] for r in rows if r["command"] == "workflow.change"]
    assert sorted(saved) == ["DELETE"] * 10 + ["INSERT"] * 5
    settings_rows = http.get("/api/audit/entries", params={"table": "workflow_settings"}).json()
    assert any(r["command"] == "workflow.change" for r in settings_rows)


async def test_a_department_pairing_keeps_its_sees_rows(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    ctx: RequestContext,
    company_engine: AsyncEngine,
) -> None:
    app, http = served
    found = await departments(company_engine, ctx)
    act_as(app, tenant, "departments.manage")
    added = http.post(
        "/api/departments/add",
        json={"name": "Checkers", "qc_of_department_id": str(found["search"])},
    )
    assert added.status_code == 201
    made = added.json()["id"]

    def seen() -> set[str]:
        body = read(app, http, tenant)
        return {a["stage"] for a in body["access"] if a["department_id"] == made}

    def pair(checked: str | None) -> None:
        act_as(app, tenant, "departments.manage")
        response = http.post(
            f"/api/departments/{made}/change", json={"qc_of_department_id": checked}
        )
        assert response.status_code == 200

    assert seen() == {"search"}
    assert read(app, http, tenant)["version"] == 2
    pair(str(found["typing"]))
    assert seen() == {"typing"}
    assert read(app, http, tenant)["version"] == 3
    pair(None)
    assert seen() == set()
    assert read(app, http, tenant)["version"] == 4


@pytest.mark.parametrize("repeat", ["statuses", "waits", "access"])
def test_a_repeated_row_is_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID, repeat: str
) -> None:
    app, http = served
    body = draft(read(app, http, tenant))
    body[repeat].append(body[repeat][0])
    assert save(app, http, tenant, body).status_code == 422
    assert read(app, http, tenant)["version"] == 1
