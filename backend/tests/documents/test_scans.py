from collections.abc import Iterator
from pathlib import Path
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.documents.test_rules import pdf
from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.infrastructure import qianfan
from titlecrm.modules.documents import jobs
from titlecrm.modules.documents.queries import _as_text, events
from titlecrm.modules.documents.rules import ScanEventKind, ScanStatus

LONG = "A" * 40


@pytest.fixture(autouse=True)
def stored(tmp_path: Path, app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_STORAGE_DIR", str(tmp_path))
    monkeypatch.setenv("TITLECRM_STORAGE_ALLOW_LOCAL", "true")
    monkeypatch.delenv("TITLECRM_QIANFAN_API_KEY", raising=False)
    settings.cache_clear()
    yield
    settings.cache_clear()


def actor(tenant: UUID) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=SystemActor("tests.documents"),
        tenant_id=tenant,
        capabilities=frozenset({"orders.view"}),
        granted={"orders.work": PermissionScope.OWN},
    )


async def test_a_text_pdf_is_ready_without_calling_qianfan_and_a_repeat_is_reused(
    company_engine: AsyncEngine, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = 0

    async def refuse(*args: object, **kwargs: object):
        nonlocal calls
        calls += 1
        raise AssertionError("qianfan was called")
        yield

    monkeypatch.setattr(jobs.qianfan, "events", refuse)
    ctx = actor(tenant)
    made = await jobs.receive(
        company_engine, ctx, [("deed.pdf", "application/pdf", pdf(LONG))]
    )
    assert made[0].status is ScanStatus.READY
    assert made[0].pages_done == 1
    again = await jobs.receive(
        company_engine, ctx, [("copy.pdf", "application/pdf", pdf(LONG))]
    )
    assert again[0].status is ScanStatus.READY
    assert again[0].id != made[0].id
    assert calls == 0
    async with transaction(company_engine, ctx) as live:
        first = await events(live, made[0].id)
        second = await events(live, again[0].id)
    assert [item.kind for item in first] == [
        ScanEventKind.ACCEPTED,
        ScanEventKind.STORED,
        ScanEventKind.TEXT,
    ]
    assert [item.kind for item in second] == [ScanEventKind.ACCEPTED, ScanEventKind.REUSED]
    assert LONG not in _as_text(first) + _as_text(second)


async def test_without_a_key_a_scan_stays_queued(
    company_engine: AsyncEngine, tenant: UUID, owner
) -> None:
    made = await jobs.receive(
        company_engine, actor(tenant), [("scan.pdf", "application/pdf", pdf("Hi"))]
    )
    assert made[0].status is ScanStatus.QUEUED
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE procrastinate.procrastinate_jobs SET status = 'doing'"
                " WHERE task_name = 'documents.scan' AND args->>'scan_id' = :s"
            ),
            {"s": str(made[0].id)},
        )
    await jobs.scan(Work(actor(tenant), company_engine), made[0].id)
    async with transaction(company_engine, actor(tenant)) as ctx:
        row = await ctx.db.get(jobs.DocumentScan, made[0].id)
        assert row is not None
        assert (row.status, row.error) == (ScanStatus.QUEUED, "ocr_disabled")
    with owner.connect() as db:
        queued = db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = 'documents.scan' AND args->>'scan_id' = :s"
            ),
            {"s": str(made[0].id)},
        ).scalar_one()
    assert queued == 2
    async with transaction(company_engine, actor(tenant)) as ctx:
        kinds = [item.kind for item in await events(ctx, made[0].id)]
    assert ScanEventKind.QUEUED in kinds
    assert ScanEventKind.DISABLED in kinds
    assert ScanEventKind.STARTED not in kinds


async def test_a_scanned_file_is_read_once_and_marked_ready(
    company_engine: AsyncEngine, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TITLECRM_QIANFAN_API_KEY", "test-key")
    settings.cache_clear()
    seen: list[int] = []

    async def fake(data: bytes, content_type: str, *, model: str, max_page_tokens: int):
        seen.append(max_page_tokens)
        yield qianfan.Page(1, "Full legal description of the property")
        yield qianfan.Usage(5, 9, False)

    monkeypatch.setattr(jobs.qianfan, "events", fake)
    made = await jobs.receive(
        company_engine, actor(tenant), [("scan.pdf", "application/pdf", pdf("Hi"))]
    )
    await jobs.scan(Work(actor(tenant), company_engine), made[0].id)
    async with transaction(company_engine, actor(tenant)) as ctx:
        row = await ctx.db.get(jobs.DocumentScan, made[0].id)
        assert row is not None
        assert row.status is ScanStatus.READY
        assert row.prompt_tokens == 5
        found = await events(ctx, made[0].id)
    body = "Full legal description of the property"
    text = _as_text(found)
    kinds = [item.kind for item in found]
    assert kinds == [
        ScanEventKind.ACCEPTED,
        ScanEventKind.STORED,
        ScanEventKind.QUEUED,
        ScanEventKind.STARTED,
        ScanEventKind.PAGE,
        ScanEventKind.READY,
    ]
    assert "page=1" in text
    assert "prompt=5" in text
    assert body not in text
    assert seen == [12_000]
    settings.cache_clear()
