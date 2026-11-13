from collections.abc import Iterator
from dataclasses import dataclass
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import MONDAY, Someone, acting, hire, moment, shift
from tests.conftest import provision
from tests.core.test_dependencies import serve
from tests.orders.test_orders import PEOPLE, create, seed
from tests.permissions.conftest import company, person
from titlecrm.core.config import settings
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.main import create_app
from titlecrm.modules.attendance import service as attendance
from titlecrm.modules.attendance.schemas import PatternSet
from titlecrm.modules.permissions.models import BuiltinRole
from titlecrm.modules.staff.models import Department, StaffMember

ORDERING = (
    "orders.view",
    "orders.view.all",
    "orders.create",
    "orders.move",
    "orders.move.own",
    "orders.cancel",
    "orders.reopen",
    "clients.manage",
    "rates.manage",
    "settings.workflow.manage",
    "settings.workflow.view",
    "pricing",
)
LEAD = (*ORDERING, "assign.view", "assign.manage", "assign.own")
BOSS = (*LEAD, "assign.rules.manage")
STAGES = ("search", "search_qc", "typing", "typing_qc", "rts")
NIGHTLY = "orders.replace_unavailable_staff"


@dataclass(frozen=True)
class Crew:
    people: dict[str, Someone]
    admin: Someone

    def __getitem__(self, name: str) -> Someone:
        return self.people[name]


async def codes(engine: AsyncEngine, tenant: UUID) -> dict[str, UUID]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        rows = await ctx.db.execute(select(Department.code, Department.id))
        return dict(rows.tuples().all())


async def rostered(
    engine: AsyncEngine, tenant: UUID, admin: Someone, who: Someone, shift_id: UUID
) -> None:
    async with transaction(engine, acting(tenant, admin, moment(MONDAY, 1))) as ctx:
        await attendance.set_pattern(
            ctx, PatternSet(staff_member_id=who.member, days=dict.fromkeys(range(1, 8), shift_id))
        )


@dataclass(frozen=True)
class Hiring:
    engine: AsyncEngine
    tenant: UUID
    admin: Someone
    shift_id: UUID


async def staffer(
    hiring: Hiring, name: str, *stages: str, target: int = 10, working: bool = True
) -> Someone:
    engine, tenant, admin, shift_id = hiring.engine, hiring.tenant, hiring.admin, hiring.shift_id
    by_code = await codes(engine, tenant)
    made = await hire(engine, tenant, BuiltinRole.STAFF, tuple(by_code[s] for s in stages))
    async with transaction(engine, company(tenant)) as ctx:
        await ctx.db.execute(
            update(StaffMember)
            .where(StaffMember.id == made.member)
            .values(full_name=name, daily_target_count=target)
        )
    if working:
        await rostered(engine, tenant, admin, made, shift_id)
    return made


@pytest.fixture
async def base(company_engine: AsyncEngine, tenant: UUID) -> tuple[Someone, UUID]:
    PEOPLE[tenant] = await person(company_engine, tenant)
    admin = await hire(company_engine, tenant, BuiltinRole.ADMIN)
    return admin, await shift(company_engine, tenant, admin, ("day", "09:30", 540))


@pytest.fixture
async def crew(company_engine: AsyncEngine, tenant: UUID, base: tuple[Someone, UUID]) -> Crew:
    admin, day = base
    each = {
        "sam": ("search",),
        "sue": ("search",),
        "quin": ("search_qc",),
        "quill": ("search_qc",),
        "tess": ("typing",),
        "tara": ("typing",),
        "tina": ("typing_qc",),
        "tad": ("typing_qc",),
        "tom": ("rts",),
        "rita": ("rts",),
    }
    people = {
        name: await staffer(Hiring(company_engine, tenant, admin, day), name.title(), *stages)
        for name, stages in each.items()
    }
    return Crew(people, admin)


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


def acts(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    *capabilities: str,
    who: UUID | None = None,
) -> TestClient:
    app, http = served
    found = Identity(tenant, UserActor(who or PEOPLE[tenant]), frozenset(capabilities or BOSS))
    app.dependency_overrides[identity] = lambda: found
    return http


async def transfer(
    served: tuple[FastAPI, TestClient], engine: AsyncEngine, tenant: UUID, who: Someone, stage: str
) -> None:
    editor = acts(served, tenant, *BOSS, "people.manage", "people.view")
    department = (await codes(engine, tenant))[stage]
    moved = editor.post(
        f"/api/staff/{who.member}/change", json={"department_ids": [str(department)]}
    )
    assert moved.status_code == 200, moved.text


def order_with_stages(http: TestClient, ids: dict[str, str], **extra: object) -> dict[str, object]:
    return create(http, ids, **extra)


def by_stage(order: dict[str, Any]) -> dict[str, dict[str, Any]]:
    return {s["stage"]: s for s in order["stages"]}


__all__ = ["seed"]


@pytest.fixture
async def other_tenant(company_engine: AsyncEngine) -> UUID:
    made = await provision(company_engine)
    PEOPLE[made] = await person(company_engine, made)
    return made
