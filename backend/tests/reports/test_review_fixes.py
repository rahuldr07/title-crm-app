import io
from uuid import UUID

import pytest
from openpyxl import load_workbook
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import run_jobs
from tests.orders.test_orders import create, seed
from tests.reports.conftest import client, served, staff
from tests.reports.test_report_pages import BASE, Served, export_of, jobs_open, parsed
from tests.reports.test_reports import FULL, admin, deliver, relax
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.jobs import Work
from titlecrm.modules.reports import files, jobs, rules
from titlecrm.modules.reports.schemas import ColumnKind, ReportColumn

__all__ = ["client", "jobs_open", "relax", "served", "staff"]


def test_control_characters_are_dropped_from_every_cell() -> None:
    columns = [ReportColumn(key="a", label="A", kind=ColumnKind.TEXT)]
    book = files.xlsx_bytes(columns, [["Ac\x01me\x0b Co"]])
    sheet = load_workbook(io.BytesIO(book)).active
    assert sheet is not None
    assert [row[0] for row in sheet.iter_rows(values_only=True)] == ["A", "Acme Co"]
    assert b"Acme Co" in files.csv_bytes(columns, [["Ac\x01me\x0b Co"]])


def test_negative_numbers_stay_numbers_and_only_text_is_guarded() -> None:
    columns = [
        ReportColumn(key="a", label="A", kind=ColumnKind.TEXT),
        ReportColumn(key="b", label="B", kind=ColumnKind.MONEY),
        ReportColumn(key="c", label="C", kind=ColumnKind.HOURS),
    ]
    rows: list[list[str | int | None]] = [["=1+1", "-5.00", "-0.50"]]
    assert parsed(files.csv_bytes(columns, rows))[1] == ["'=1+1", "-5.00", "-0.50"]
    sheet = load_workbook(io.BytesIO(files.xlsx_bytes(columns, rows))).active
    assert sheet is not None
    values = list(list(sheet.iter_rows(values_only=True))[1])
    assert values == ["'=1+1", -5, -0.5]
    assert all(isinstance(v, int | float) for v in values[1:])


async def test_a_name_with_a_control_character_still_exports(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    deliver(http, owner, seed(http, "MGR"), False)
    with owner.begin() as db:
        db.execute(text("UPDATE clients SET name = 'Bad' || chr(1) || 'Name'"))
    status, content = await export_of(http, company_engine, "revenue", format="xlsx")
    assert status["status"] == "done"
    sheet = load_workbook(io.BytesIO(content)).active
    assert sheet is not None
    assert "MGR BadName" in [row[0] for row in sheet.iter_rows(values_only=True)]


async def test_a_failing_export_job_marks_the_row_failed(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    http = admin(served, tenant)

    def broken(*_: object) -> None:
        raise RuntimeError("Key (email)=(asha@k.example)")

    monkeypatch.setattr(files, "render", broken)
    made = http.post(f"{BASE}/exports/add", json={"kind": "aging"}).json()
    await run_jobs(company_engine)
    done = http.get(f"{BASE}/exports/{made['id']}").json()
    assert done["status"] == "failed"
    assert done["error"]
    assert "RuntimeError" in caplog.text
    assert "asha@k.example" not in caplog.text


async def test_exports_count_toward_the_cap_until_their_jobs_stop(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    for _ in range(rules.PENDING_MOST):
        assert http.post(f"{BASE}/exports/add", json={"kind": "aging"}).status_code == 202
    blocked = http.post(f"{BASE}/exports/add", json={"kind": "aging"})
    assert (blocked.status_code, blocked.json()["code"]) == (409, "reports.too_many_waiting")
    jobs = text(
        "UPDATE procrastinate.procrastinate_jobs SET status = :s WHERE args->>'tenant_id' = :t"
    )
    with owner.begin() as db:
        db.execute(text("UPDATE report_exports SET created_at = now() - interval '1 hour'"))
        db.execute(jobs, {"s": "doing", "t": str(tenant)})
    blocked = http.post(f"{BASE}/exports/add", json={"kind": "aging"})
    assert (blocked.status_code, blocked.json()["code"]) == (409, "reports.too_many_waiting")
    with owner.begin() as db:
        db.execute(jobs, {"s": "failed", "t": str(tenant)})
    assert http.post(f"{BASE}/exports/add", json={"kind": "aging"}).status_code == 202
    listed = http.get(f"{BASE}/exports").json()
    cursor = {"before_at": listed[0]["requested_at"], "before_id": listed[0]["id"], "limit": 1}
    assert http.get(f"{BASE}/exports", params=cursor).json() == listed[1:2]


async def test_a_download_rechecks_capabilities_held_now(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    deliver(http, owner, seed(http), False)
    status, _ = await export_of(http, company_engine, "revenue")
    file = f"{BASE}/exports/{status['id']}/download"
    assert http.post(file).status_code == 200
    lessened = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    assert lessened.post(file).status_code == 403
    narrowed = admin(served, tenant, *(c for c in FULL if c != "orders.view.all"))
    assert narrowed.post(file).status_code == 403
    assert admin(served, tenant).post(file).status_code == 200


async def test_the_purge_job_removes_expired_exports_and_is_scheduled(
    served: Served, tenant: UUID, owner: Engine, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    await export_of(http, company_engine, "aging")
    await export_of(http, company_engine, "aging")
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE report_exports SET expires_at = now() - interval '1 minute'"
                " WHERE id = (SELECT id FROM report_exports WHERE tenant_id = :t LIMIT 1)"
            ),
            {"t": tenant},
        )
        scheduled = db.execute(
            text(
                "SELECT count(*) FROM schedules"
                " WHERE job = 'reports.purge_exports' AND tenant_id = :t"
            ),
            {"t": tenant},
        ).scalar_one()
    assert scheduled == 1
    ctx = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("reports.purge_exports"), tenant_id=tenant
    )
    await jobs.purge_exports(Work(ctx, company_engine))
    with owner.connect() as db:
        left = db.execute(
            text("SELECT count(*) FROM report_exports WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()
    assert left == 1


def test_top_clients_without_pricing_rank_by_count_then_code(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    cheap = seed(http, "AAA")
    dear = seed(http, "ZZZ")
    http.post(
        "/api/rate-cards/add",
        json={**dear, "effective_from": "2021-01-01", "amount": "90.00"},
    )
    create(http, cheap)
    create(http, dear)
    priced = http.get("/api/dashboard").json()["top_clients"]
    assert [c["code"] for c in priced] == ["ZZZ", "AAA"]
    plain = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    assert [c["code"] for c in plain.get("/api/dashboard").json()["top_clients"]] == ["AAA", "ZZZ"]


async def test_the_aging_file_is_named_for_the_day_not_a_window(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    status, _ = await export_of(http, company_engine, "aging", since="2026-01-01")
    assert status["filename"].startswith("aging-")
    assert "2026-01-01" not in status["filename"]


async def test_a_late_too_large_retry_leaves_a_finished_export_alone(
    served: Served, tenant: UUID, company_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    http = admin(served, tenant)
    status, _ = await export_of(http, company_engine, "aging")

    async def huge(*_: object) -> jobs.Made:
        big = b"x" * (rules.EXPORT_BYTES + 1)
        return jobs.Made(big, "a.csv")

    monkeypatch.setattr(jobs, "build_file", huge)
    ctx = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("reports.run_export"), tenant_id=tenant
    )
    await jobs.run_export(Work(ctx, company_engine), UUID(status["id"]))
    assert http.get(f"{BASE}/exports/{status['id']}").json()["status"] == "done"
