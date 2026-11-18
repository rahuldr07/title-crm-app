from collections.abc import Iterator
from uuid import UUID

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
    act_as(app, tenant, "orders.view")
    mine = http.get(WORKFLOW).json()
    act_as(app, other, "orders.view")
    theirs = http.get(WORKFLOW).json()
    assert len(mine["waits"]) == len(theirs["waits"]) == 10
    assert len(mine["access"]) == len(theirs["access"]) == 7
    assert not {s["id"] for s in mine["statuses"]} & {s["id"] for s in theirs["statuses"]}
    assert not {a["department_id"] for a in mine["access"]} & {
        a["department_id"] for a in theirs["access"]
    }
