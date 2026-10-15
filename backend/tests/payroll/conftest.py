from collections.abc import Iterator
from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7

import pytest
import tink
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine
from tink import aead, secret_key_access
from tink import json_proto_keyset_format as keysets

from tests.attendance.conftest import Someone, acting, hire, moment
from tests.core.test_dependencies import serve
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.payroll import service as payroll_service
from titlecrm.modules.payroll.models import Rate
from titlecrm.modules.permissions.models import BuiltinRole
from titlecrm.modules.staff import service as staff_service
from titlecrm.modules.staff.models import StaffMember
from titlecrm.modules.staff.schemas import PayUpdate

D = Decimal
PAYROLL = "/api/payroll"
SLIPS = "/api/payslips"
NOW = moment(date(2026, 11, 3), 11)
OCT = "2026-10"

type Served = tuple[FastAPI, TestClient]


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[Served]:
    monkeypatch.setenv(
        "TITLECRM_MASTER_KEYSET",
        keysets.serialize(
            tink.new_keyset_handle(aead.aead_key_templates.AES256_GCM), secret_key_access.TOKEN
        ),
    )
    app = create_app()
    crypto.master.cache_clear()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


def sign_in(
    app: FastAPI, tenant: UUID, who: Someone, *, step_up: bool = True, without: tuple[str, ...] = ()
) -> None:
    caps = frozenset(c for c in who.capabilities if c not in without)
    found = Identity(
        tenant,
        UserActor(who.account),
        caps,
        stepped_up_at=datetime.now(UTC) - timedelta(seconds=5) if step_up else None,
    )
    app.dependency_overrides[identity] = lambda: found


def problem(response: Any) -> tuple[int, str]:
    return response.status_code, response.json().get("code", "")


def ctx_for(
    tenant: UUID, who: Someone, now: datetime = NOW, step_up: bool = True
) -> RequestContext:
    base = acting(tenant, who, now)
    return replace(base, stepped_up_at=now - timedelta(seconds=5) if step_up else None)


async def set_member(
    engine: AsyncEngine,
    tenant: UUID,
    admin: Someone,
    who: Someone,
    ctc: str,
    **pay: Any,
) -> None:
    values: dict[str, Any] = {
        "annual_ctc": D(ctc),
        "ctc_effective_on": "2024-01-01",
        "bank_account": pay.pop("bank_account", f"9{who.member.int % 10**10:010d}"),
        "bank_ifsc": pay.pop("bank_ifsc", "HDFC0001234"),
        **pay,
    }
    body = PayUpdate(**values)
    async with transaction(engine, ctx_for(tenant, admin)) as ctx:
        await staff_service.set_pay(ctx, who.member, body)


async def rename(engine: AsyncEngine, tenant: UUID, who: Someone, name: str) -> None:
    async with transaction(engine, ctx_for(tenant, who)) as ctx:
        member = await ctx.db.get(StaffMember, who.member)
        assert member is not None
        member.full_name = name


async def staff_person(
    engine: AsyncEngine, tenant: UUID, admin: Someone, name: str, ctc: str, **pay: Any
) -> Someone:
    who = await hire(engine, tenant, BuiltinRole.STAFF)
    await rename(engine, tenant, who, name)
    await set_member(engine, tenant, admin, who, ctc, **pay)
    return who


@dataclass(frozen=True)
class Payroll:
    admin: Someone
    second: Someone
    asha: Someone
    bina: Someone


@pytest.fixture
async def payroll(company_engine: AsyncEngine, tenant: UUID) -> Payroll:
    admin = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    second = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    asha = await staff_person(
        company_engine, tenant, admin, "Asha Rao", "1800000", uan="100000000001", pan="ABCDE1234F"
    )
    bina = await staff_person(
        company_engine, tenant, admin, "Bina Das", "240000", esic_number="5100000001"
    )
    await confirm_rates(company_engine, tenant, second)
    return Payroll(admin, second, asha, bina)


async def confirm_rates(engine: AsyncEngine, tenant: UUID, who: Someone) -> None:
    async with transaction(engine, ctx_for(tenant, who)) as ctx:
        for row in await ctx.db.scalars(select(Rate).where(Rate.confirm_with_ca.is_(True))):
            await payroll_service.confirm_rate(ctx, row.id)


def make_run(http: TestClient, month: str = OCT) -> dict[str, Any]:
    made = http.post(f"{PAYROLL}/runs/add", json={"month": month})
    assert made.status_code == 201, made.text
    return made.json()


def detail(http: TestClient, run: str) -> dict[str, Any]:
    found = http.get(f"{PAYROLL}/runs/{run}")
    assert found.status_code == 200, found.text
    return found.json()


def person_row(found: dict[str, Any], who: Someone) -> dict[str, Any]:
    return next(p for p in found["people"] if p["staff_member_id"] == str(who.member))


def new_id() -> UUID:
    return uuid7()
