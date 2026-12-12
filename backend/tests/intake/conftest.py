from collections.abc import Iterator
from pathlib import Path
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.core.test_dependencies import serve
from tests.permissions.conftest import person
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, SystemActor, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.jobs import Work
from titlecrm.core.models import InboundEvent
from titlecrm.main import create_app
from titlecrm.modules.intake import jobs
from titlecrm.modules.intake.models import IntakeAddress
from titlecrm.modules.intake.receiving import Outcome

FIXTURES = Path(__file__).parent / "fixtures"
DOMAIN = "intake.titlecrm.localhost"
PEOPLE: dict[UUID, UUID] = {}
VIEW = ("intake.view",)
MANAGE = ("intake.view", "intake.manage")
EVERYTHING = (
    *MANAGE,
    "orders.view",
    "orders.view.all",
    "orders.create",
    "orders.cancel",
    "clients.view",
    "clients.manage",
    "rates.manage",
    "rates.view",
    "pricing",
    "counties.view",
    "counties.manage",
    "settings.workflow.manage",
    "settings.workflow.view",
    "badges.view",
)


@pytest.fixture(autouse=True)
def stored(tmp_path: Path, app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Path]:
    monkeypatch.setenv("TITLECRM_ENVIRONMENT", "test")
    monkeypatch.setenv("TITLECRM_DATABASE_URL", app_url)
    monkeypatch.setenv("TITLECRM_STORAGE_DIR", str(tmp_path / "storage"))
    monkeypatch.delenv("TITLECRM_INBOUND_SIGNING_SECRET", raising=False)
    settings.cache_clear()
    yield tmp_path / "storage"
    settings.cache_clear()


@pytest.fixture
def keyed(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("TITLECRM_ANTHROPIC_API_KEY", "sk-test")
    settings.cache_clear()


@pytest.fixture(autouse=True)
async def staff(company_engine: AsyncEngine, tenant: UUID) -> None:
    PEOPLE[tenant] = await person(company_engine, tenant)


@pytest.fixture
def served(
    app_url: str, stored: Path, monkeypatch: pytest.MonkeyPatch
) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


def acting(served: tuple[FastAPI, TestClient], tenant: UUID, *capabilities: str) -> TestClient:
    app, http = served
    who = Identity(tenant, UserActor(PEOPLE[tenant]), frozenset(capabilities or EVERYTHING))
    app.dependency_overrides[identity] = lambda: who
    return http


def company(tenant: UUID) -> RequestContext:
    return RequestContext(scope=Scope.TENANT, actor=SystemActor("tests.intake"), tenant_id=tenant)


async def address_of(engine: AsyncEngine, tenant: UUID) -> str:
    async with transaction(engine, company(tenant)) as ctx:
        found = await ctx.db.scalar(select(IntakeAddress).where(IntakeAddress.active))
        if found is None:
            found = IntakeAddress(
                tenant_id=tenant, local_part=f"co-{uuid7().hex[-12:]}", active=True
            )
            ctx.db.add(found)
        return f"{found.local_part}@{DOMAIN}"


async def extract_all(engine: AsyncEngine, tenant: UUID) -> None:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        events = list(
            await ctx.db.scalars(select(InboundEvent.id).where(InboundEvent.handled_at.is_(None)))
        )
    for event in events:
        await jobs.extract(Work(company(tenant), engine), event)


async def deliver(
    engine: AsyncEngine,
    tenant: UUID,
    raw: bytes | str,
    event_id: str | None = None,
    *,
    extract: bool = True,
) -> jobs.Receipt:
    body = (FIXTURES / f"{raw}.eml").read_bytes() if isinstance(raw, str) else raw
    envelope = jobs.Envelope(
        await address_of(engine, tenant), body, "test", event_id or uuid7().hex
    )
    receipt = await jobs.receive_message(engine, envelope)
    if extract and receipt.outcome is not Outcome.REJECTED:
        await extract_all(engine, tenant)
    return receipt


def world(http: TestClient) -> dict[str, str]:
    found: dict[str, str] = {}
    for code, name, email in (
        ("KEY", "Keystone Settlement Services", "orders@keystonesettlement.example"),
        ("LIB", "Liberty Abstract", "desk@libertyabstract.example"),
        ("HAR", "Harbor Title", "harbortitle@gmail.com"),
    ):
        made = http.post(
            "/api/clients/add", json={"code": code, "name": name, "billing_email": email}
        )
        assert made.status_code == 201, made.text
        found[code] = made.json()["id"]
    for code, name in (
        ("CO", "Current Owner Search"),
        ("TO", "Two Owner Search"),
        ("FS", "Full Search"),
        ("UPD", "Update"),
    ):
        made = http.post("/api/products/add", json={"code": code, "name": name})
        assert made.status_code == 201, made.text
        found[code] = made.json()["id"]
    for state, name in (
        ("PA", "Bucks"),
        ("PA", "Montgomery"),
        ("PA", "Philadelphia"),
        ("NJ", "Camden"),
        ("OH", "Montgomery"),
        ("NY", "Albany"),
    ):
        made = http.post("/api/counties/add", json={"state": state, "name": name})
        assert made.status_code == 201, made.text
        found[f"{state}/{name}"] = made.json()["id"]
    priced = http.post(
        "/api/rate-cards/add", json={"effective_from": "2020-01-01", "amount": "30.00"}
    )
    assert priced.status_code == 201, priced.text
    return found


def drafts(http: TestClient, **params: Any) -> list[dict[str, Any]]:
    listed = http.get("/api/intake/drafts", params=params)
    assert listed.status_code == 200, listed.text
    return listed.json()
