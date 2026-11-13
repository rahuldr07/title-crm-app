from collections.abc import Iterator
from pathlib import Path
from uuid import UUID

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from scripts import intake_send
from titlecrm.core.config import settings

MAIL = Path(__file__).parents[1] / "intake" / "fixtures" / "plain_full.eml"
RAW = MAIL.read_bytes()


STREET = (
    "  property_street: Subject: New Order - File # KS-2026-1184 - 412 Maple Ave, Doylestown,"
    " PA 18901"
)


def settle(monkeypatch: pytest.MonkeyPatch, environment: str, url: str, root: Path) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", environment)
    monkeypatch.setenv("TITLECRM_DATABASE_URL", url)
    monkeypatch.setenv("TITLECRM_STORAGE_DIR", str(root))
    monkeypatch.setenv("TITLECRM_STORAGE_ALLOW_LOCAL", "true")
    settings.cache_clear()


@pytest.fixture
def development(app_url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    settle(monkeypatch, "development", app_url, tmp_path)
    yield
    settings.cache_clear()


async def test_a_file_goes_through_intake_and_leaves_a_draft(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, development: None
) -> None:
    slug = f"co-{tenant.hex}"
    lines = await intake_send.send(company_engine, slug, RAW, "evt-1")
    assert lines[0].startswith(f"sent to {slug}-")
    assert lines[0].endswith(": accepted")
    assert lines[1].endswith(": drafted")
    assert lines[2].endswith(": needs_review")
    assert STREET in lines
    again = await intake_send.send(company_engine, slug, RAW, "evt-1")
    assert again[-1] == "this event id was already received; nothing was stored"
    copy = await intake_send.send(company_engine, slug, RAW)
    assert copy[0].endswith(": duplicate")
    assert copy[1].endswith(": duplicate")
    with owner.connect() as db:
        counted = db.execute(
            text(
                "SELECT (SELECT count(*) FROM intake_messages WHERE tenant_id = :t),"
                " (SELECT count(*) FROM intake_drafts WHERE tenant_id = :t)"
            ),
            {"t": tenant},
        ).one()
    assert tuple(counted) == (2, 1)


@pytest.mark.parametrize("environment", ["staging", "production"])
async def test_it_refuses_to_run_outside_development(
    company_engine: AsyncEngine,
    tenant: UUID,
    development: None,
    monkeypatch: pytest.MonkeyPatch,
    environment: str,
) -> None:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", environment)
    settings.cache_clear()
    with pytest.raises(intake_send.Refused, match="only in development or test"):
        await intake_send.send(company_engine, f"co-{tenant.hex}", RAW)


async def test_an_unknown_company_is_refused(
    company_engine: AsyncEngine, app_url: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    settle(monkeypatch, "test", app_url, tmp_path)
    with pytest.raises(intake_send.Refused, match="no company with the slug"):
        await intake_send.send(company_engine, "no-such-company", RAW)
    settings.cache_clear()
