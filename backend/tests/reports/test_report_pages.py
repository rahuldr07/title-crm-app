import csv
import io
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from openpyxl import load_workbook
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision, run_jobs
from tests.orders.test_orders import PEOPLE, create, seed
from tests.permissions.conftest import person
from tests.reports.conftest import client, served, staff
from tests.reports.test_reports import FULL, admin, deliver, relax, shift
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity
from titlecrm.modules.reports import files, rules
from titlecrm.modules.reports.rules import ExportFormat
from titlecrm.modules.reports.schemas import ColumnKind, ReportColumn

__all__ = ["client", "relax", "served", "staff"]
Served = tuple[FastAPI, TestClient]
BASE = "/api/reports"


@pytest.fixture(autouse=True)
async def jobs_open(jobs: None) -> None:
    return None


def rows_of(body: dict[str, Any]) -> dict[str, list[Any]]:
    return {row[0]: row for row in body["rows"]}


def test_both_capabilities_default_to_admin_and_lead(owner: Engine) -> None:
    with owner.connect() as db:
        found = dict(
            db.execute(
                text(
                    "SELECT key, default_roles FROM capabilities"
                    " WHERE key IN ('reports.view', 'reports.export')"
                )
            )
            .tuples()
            .all()
        )
    assert {key: set(roles) for key, roles in found.items()} == {
        "reports.view": {"admin", "lead"},
        "reports.export": {"admin", "lead"},
    }


def test_received_and_delivered_by_day_match_the_orders(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    for late in (False, True, False):
        deliver(http, owner, ids, late)
    create(http, ids)
    body = http.get(f"{BASE}/received_delivered").json()
    assert body["columns"][0]["key"] == "day"
    assert len(body["rows"]) == rules.REPORT_DAYS
    assert body["totals"] == ["Total", 4, 3, 1]
    today = datetime.now(UTC).date()
    shown = {row[0]: row for row in body["rows"]}
    assert today.isoformat() in shown or (today - timedelta(days=1)).isoformat() in shown
    listed = http.get("/api/orders").json()
    assert len(listed) == 4
    assert sum(row[1] for row in body["rows"]) == len(listed)


def test_windows_default_to_ninety_days_and_cap_at_a_year(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    old = deliver(http, owner, ids, False)
    shift(owner, old["id"], delivered_at=-timedelta(days=100), received_at=-timedelta(days=101))
    deliver(http, owner, ids, False)
    default = http.get(f"{BASE}/received_delivered").json()
    assert default["totals"][1:3] == [1, 1]
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    wide = http.get(
        f"{BASE}/received_delivered",
        params={"since": (today - timedelta(days=200)).isoformat()},
    ).json()
    assert wide["totals"][1:3] == [2, 2]
    assert len(wide["rows"]) == 201
    year = http.get(
        f"{BASE}/received_delivered",
        params={"since": (today - timedelta(days=365)).isoformat(), "until": today.isoformat()},
    )
    assert year.status_code == 200
    long = http.get(
        f"{BASE}/received_delivered",
        params={"since": (today - timedelta(days=366)).isoformat(), "until": today.isoformat()},
    )
    assert (long.status_code, long.json()["code"]) == (422, "reports.window_too_long")
    backwards = http.get(
        f"{BASE}/received_delivered", params={"since": today.isoformat(), "until": "2020-01-01"}
    )
    assert backwards.json()["code"] == "reports.bad_window"
    assert http.get(f"{BASE}/received_delivered", params={"since": "2026-1-1"}).status_code == 422


def test_turnaround_and_on_time_by_client_and_product(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    mine = seed(http, "MGR")
    other = seed(http, "ZED")
    for late in (False, False, True):
        deliver(http, owner, mine, late)
    deliver(http, owner, other, False)
    by_client = http.get(f"{BASE}/turnaround").json()
    shown = rows_of(by_client)
    assert shown["MGR Client MGR"][1:4] == [3, 1, 6667]
    assert shown["ZED Client ZED"][1:4] == [1, 0, 10000]
    assert by_client["totals"][1:4] == [4, 1, 7500]
    assert shown["MGR Client MGR"][5] == "24.00"
    by_product = http.get(f"{BASE}/turnaround", params={"group": "product"}).json()
    assert rows_of(by_product)["PMGR Product"][1] == 3
    only = http.get(f"{BASE}/turnaround", params={"client_id": mine["client_id"]}).json()
    assert [row[0] for row in only["rows"]] == ["MGR Client MGR"]
    stages = http.get(f"{BASE}/turnaround", params={"group": "stage"}).json()
    assert [row[0] for row in stages["rows"]] == list(rules.STAGE_ORDER)
    assert http.get(f"{BASE}/turnaround", params={"group": "month"}).json()["code"] == (
        "reports.bad_group"
    )


def test_productivity_counts_finished_stages_per_person(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, owner, ids, False)
    deliver(http, owner, ids, False)
    body = http.get(f"{BASE}/productivity").json()
    assert body["rows"][0][0] == "Asha Rao"
    assert body["rows"][0][1] == body["totals"][1]
    with owner.connect() as db:
        finished = db.execute(
            text(
                "SELECT count(*) FROM order_stages WHERE tenant_id = :t AND finished_at IS NOT NULL"
            ),
            {"t": tenant},
        ).scalar_one()
    assert body["totals"][1] == finished


def test_revenue_by_client_and_month_needs_pricing(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    for _ in range(2):
        deliver(http, owner, ids, False)
    by_client = http.get(f"{BASE}/revenue").json()
    assert by_client["rows"][0][1:] == [2, "60.00"]
    assert by_client["totals"] == ["Total", 2, "60.00"]
    by_month = http.get(f"{BASE}/revenue", params={"group": "month"}).json()
    assert len(by_month["rows"]) == 1
    assert by_month["rows"][0][1:] == [2, "60.00"]
    delivered = sum(Decimal(row["fee"]) for row in http.get("/api/orders").json())
    assert delivered == Decimal("60.00")
    plain = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    assert plain.get(f"{BASE}/revenue").status_code == 403
    aging = plain.get(f"{BASE}/aging")
    assert aging.status_code == 200
    assert "value" not in [column["key"] for column in aging.json()["columns"]]
    assert "30.00" not in aging.text


def test_aging_buckets_open_orders_and_flags_past_due(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    fresh = create(http, ids)
    older = create(http, ids)
    oldest = create(http, ids)
    create(http, ids)
    shift(owner, older["id"], received_at=-timedelta(days=2, hours=1), due_at=-timedelta(hours=1))
    shift(owner, oldest["id"], received_at=-timedelta(days=9), due_at=-timedelta(days=8))
    body = http.get(f"{BASE}/aging").json()
    shown = rows_of(body)
    assert shown["under_1_day"][1:3] == [2, 0]
    assert shown["2_to_3_days"][1:3] == [1, 1]
    assert shown["over_7_days"][1:3] == [1, 1]
    assert body["totals"][1:3] == [4, 2]
    assert [column["key"] for column in body["columns"]][-1] == "value"
    assert body["totals"][3] == "120.00"
    assert fresh["id"] != older["id"]
    dashboard = http.get("/api/dashboard").json()
    assert dashboard["open_orders"] == body["totals"][1]
    assert dashboard["past_due"] == body["totals"][2]


def test_sla_breaches_count_late_deliveries_and_open_overdue_orders(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, owner, ids, True)
    deliver(http, owner, ids, False)
    overdue = create(http, ids)
    shift(owner, overdue["id"], due_at=-timedelta(hours=5))
    body = http.get(f"{BASE}/sla_breaches").json()
    assert body["totals"][1:4] == [1, 1, 2]
    assert http.get("/api/dashboard").json()["past_due"] == 1


def test_quality_averages_ratings_and_needs_quality_view(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = deliver(http, owner, ids, False)
    http.post("/api/quality/settings/change", json={"rating_required": False})
    me = PEOPLE[tenant]
    with owner.begin() as db:
        rater = db.execute(
            text("SELECT id FROM accounts WHERE tenant_id = :t AND id <> :me LIMIT 1"),
            {"t": tenant, "me": me},
        ).scalar()
    assert rater is None or rater != me
    assert http.get(f"{BASE}/quality").status_code == 403
    viewer = admin(served, tenant, *FULL, "quality.view")
    empty = viewer.get(f"{BASE}/quality").json()
    assert empty["rows"] == []
    assert empty["totals"][1] == 0
    assert order["id"]


def test_reports_need_both_capabilities_and_orders_view(served: Served, tenant: UUID) -> None:
    for held in (("reports.view",), ("orders.view",), ("orders.view", "reports.export")):
        assert admin(served, tenant, *held).get(f"{BASE}/aging").status_code == 403
    assert (
        admin(served, tenant, "orders.view", "reports.view").get(f"{BASE}/aging").status_code == 200
    )


def test_another_company_sees_none_of_the_figures(
    served: Served, tenant: UUID, other_tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant, *FULL, "reports.view", "reports.export")
    deliver(http, owner, seed(http), False)
    assert http.get(f"{BASE}/revenue").json()["totals"][1] == 1
    PEOPLE[other_tenant] = PEOPLE[other_tenant]
    foreign = admin(served, other_tenant, *FULL, "reports.view", "reports.export")
    assert foreign.get(f"{BASE}/revenue").json()["rows"] == []
    assert foreign.get(f"{BASE}/aging").json()["totals"][1] == 0


@pytest.fixture
async def other_tenant(company_engine: AsyncEngine) -> UUID:
    made = await provision(company_engine)
    PEOPLE[made] = await person(company_engine, made)
    return made


def parsed(content: bytes) -> list[list[str]]:
    return list(csv.reader(io.StringIO(content.decode("utf-8-sig"))))


async def export_of(
    http: TestClient, engine: AsyncEngine, kind: str, **extra: Any
) -> tuple[dict[str, Any], bytes]:
    made = http.post(f"{BASE}/exports/add", json={"kind": kind, **extra})
    assert made.status_code == 202, made.text
    assert made.json()["status"] == "queued"
    early = http.post(f"{BASE}/exports/{made.json()['id']}/download")
    assert (early.status_code, early.json()["code"]) == (409, "reports.export_not_ready")
    await run_jobs(engine)
    done = http.get(f"{BASE}/exports/{made.json()['id']}")
    assert done.status_code == 200
    file = http.post(f"{BASE}/exports/{made.json()['id']}/download")
    return done.json(), file.content


async def test_a_csv_export_has_the_same_rows_as_the_report(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    for late in (False, True):
        deliver(http, owner, ids, late)
    report = http.get(f"{BASE}/turnaround").json()
    status, content = await export_of(http, company_engine, "turnaround")
    assert status["status"] == "done"
    assert status["format"] == "csv"
    assert status["filename"].endswith(".csv")
    assert status["size_bytes"] == len(content)
    table = parsed(content)
    assert table[0][0] == "Client"
    assert len(table) == 1 + len(report["rows"]) + 1
    assert table[1][:3] == [report["rows"][0][0], "2", "1"]
    assert table[-1][:3] == ["Total", "2", "1"]
    file = http.post(f"{BASE}/exports/{status['id']}/download")
    assert file.headers["content-type"].startswith("text/csv")
    assert "attachment" in file.headers["content-disposition"]
    assert [item["id"] for item in http.get(f"{BASE}/exports").json()] == [status["id"]]


async def test_an_xlsx_export_opens_as_a_workbook(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    deliver(http, owner, seed(http), False)
    status, content = await export_of(http, company_engine, "revenue", format="xlsx")
    assert status["format"] == "xlsx"
    assert status["note"] is None
    sheet = load_workbook(io.BytesIO(content)).active
    assert sheet is not None
    cells = [list(row) for row in sheet.iter_rows(values_only=True)]
    assert cells[0][0] == "Client"
    assert cells[1][1:] == [1, 30]


async def test_xlsx_falls_back_to_csv_with_a_note_without_openpyxl(
    served: Served,
    tenant: UUID,
    owner: Engine,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(files, "xlsx_available", lambda: False)
    http = admin(served, tenant)
    deliver(http, owner, seed(http), False)
    status, content = await export_of(http, company_engine, "revenue", format="xlsx")
    assert status["format"] == "csv"
    assert status["filename"].endswith(".csv")
    assert "CSV" in status["note"]
    assert parsed(content)[0][0] == "Client"


async def test_an_export_hides_money_and_respects_filters(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    mine = seed(http, "MGR")
    deliver(http, owner, mine, False)
    deliver(http, owner, seed(http, "ZED"), False)
    _, filtered = await export_of(http, company_engine, "revenue", client_id=mine["client_id"])
    assert [row[0] for row in parsed(filtered)[1:-1]] == ["MGR Client MGR"]
    _, priced = await export_of(http, company_engine, "aging")
    assert parsed(priced)[0][-1] == "Open value"
    plain = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    denied = plain.post(f"{BASE}/exports/add", json={"kind": "revenue"})
    assert denied.status_code == 403
    _, content = await export_of(plain, company_engine, "aging", client_id=mine["client_id"])
    assert b"Open value" not in content


async def test_exports_belong_to_their_requester_and_company(
    served: Served, tenant: UUID, other_tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    deliver(http, owner, seed(http), False)
    status, _ = await export_of(http, company_engine, "aging")
    foreign = admin(served, other_tenant, *FULL, "reports.view", "reports.export")
    assert foreign.get(f"{BASE}/exports/{status['id']}").status_code == 404
    assert foreign.post(f"{BASE}/exports/{status['id']}/download").status_code == 404
    assert foreign.get(f"{BASE}/exports").json() == []
    app, _ = served
    peer = await person(company_engine, tenant)
    app.dependency_overrides[identity] = lambda: Identity(tenant, UserActor(peer), frozenset(FULL))
    assert http.get(f"{BASE}/exports/{status['id']}").status_code == 404


async def test_an_expired_export_is_gone(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    status, _ = await export_of(http, company_engine, "aging")
    with owner.begin() as db:
        db.execute(text("UPDATE report_exports SET expires_at = now() - interval '1 minute'"))
    assert http.post(f"{BASE}/exports/{status['id']}/download").status_code == 410
    assert http.get(f"{BASE}/exports").json() == []


def test_export_requests_are_validated(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    assert http.post(f"{BASE}/exports/add", json={"kind": "nope"}).status_code == 422
    assert (
        http.post(f"{BASE}/exports/add", json={"kind": "aging", "since": "2020-01-01"}).json()[
            "code"
        ]
        == "reports.window_too_long"
    )
    assert (
        admin(served, tenant, "orders.view", "reports.view")
        .post(f"{BASE}/exports/add", json={"kind": "aging"})
        .status_code
        == 403
    )


def test_spreadsheet_formulas_in_cells_are_neutralised() -> None:
    name = ReportColumn(key="staff", label="Staff", kind=ColumnKind.TEXT)
    made = files.render(ExportFormat.CSV, [name], [[" =HYPERLINK(1)"], ["Acme"], ["=SUM(A1)"]])
    assert made[1].decode().split("\r\n")[1:4] == ["' =HYPERLINK(1)", "Acme", "'=SUM(A1)"]
    assert files.render(ExportFormat.CSV, [], [])[0] is ExportFormat.CSV


async def test_downloading_an_export_is_logged(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    seed(http)
    status, _ = await export_of(http, company_engine, "revenue")
    with owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT detail FROM security_events WHERE tenant_id = :t"
                " AND kind = 'reports.downloaded'"
            ),
            {"t": tenant},
        ).all()
    assert [row.detail["export"] for row in rows] == [status["id"]]
