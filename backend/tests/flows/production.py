from dataclasses import dataclass, replace
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import Crew, acts, by_stage, seed
from tests.attendance.conftest import IST, Someone, hire
from tests.orders.test_orders import ADDRESS, ORDERS
from tests.permissions.conftest import company
from titlecrm.core.database import lock_assignment, transaction
from titlecrm.modules.orders.models import OrderStage
from titlecrm.modules.permissions.models import BuiltinRole

Served = tuple[FastAPI, TestClient]
DENIED = (403, "permissions.missing")
GOOD = {"accuracy": 5, "completeness": 5, "format": 5}
WORK = "/api/assignment/my-work"
EXCEPTIONS = "/api/assignment/exceptions"
CAPACITY = "/api/assignment/capacity"


@dataclass(frozen=True)
class Acting:
    served: Served
    tenant: UUID
    who: Someone

    def _client(self) -> TestClient:
        return acts(self.served, self.tenant, *self.who.capabilities, who=self.who.account)

    def get(self, path: str, **extra: Any) -> Any:
        return self._client().get(path, **extra)

    def post(self, path: str, **extra: Any) -> Any:
        return self._client().post(path, **extra)


@dataclass(frozen=True)
class Desk:
    served: Served
    tenant: UUID
    engine: AsyncEngine
    crew: Crew
    lead: Someone
    owner: Engine
    ids: dict[str, str]

    @property
    def admin(self) -> Someone:
        return self.crew.admin

    def as_(self, who: Someone | str) -> Acting:
        return Acting(self.served, self.tenant, self.crew[who] if isinstance(who, str) else who)

    def holder(self, order: dict[str, Any], stage: str) -> Someone:
        held = by_stage(order)[stage]["assignee_id"]
        return next(p for p in self.crew.people.values() if str(p.account) == held)


@pytest.fixture
async def desk(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine, owner: Engine
) -> Desk:
    lead = await hire(company_engine, tenant, BuiltinRole.LEAD)
    made = Desk(served, tenant, company_engine, crew, lead, owner, {})
    admin = crew.admin
    return replace(made, ids=seed(acts(served, tenant, *admin.capabilities, who=admin.account)))


def ok(answer: Any, status: int = 200) -> Any:
    assert answer.status_code == status, answer.text
    return answer.json() if status != 204 else None


def refused(answer: Any, status: int, code: str) -> dict[str, Any]:
    assert (answer.status_code, answer.json().get("code")) == (status, code), answer.text
    return answer.json()


def add(http: Acting, ids: dict[str, str], **extra: Any) -> dict[str, Any]:
    return ok(http.post(f"{ORDERS}/add", json={**ids, **ADDRESS, **extra}), 201)


def go(
    http: Acting, order: dict[str, Any], to: str, reason: str | None = None, **extra: Any
) -> Any:
    return http.post(
        f"{ORDERS}/{order['id']}/move",
        json={
            "to": to,
            "expected_status": order["status"],
            "lock_version": order["lock_version"],
            "reason": reason,
            **extra,
        },
    )


def moved(
    http: Acting, order: dict[str, Any], to: str, reason: str | None = None, **extra: Any
) -> dict[str, Any]:
    return {**order, **ok(go(http, order, to, reason, **extra))}


def seen(order: dict[str, Any]) -> dict[str, Any]:
    return {"expected_status": order["status"], "lock_version": order["lock_version"]}


def rate(http: Acting, order: dict[str, Any], stage: str, **scores: Any) -> Any:
    return http.post(
        f"{ORDERS}/{order['id']}/ratings/rate", json={"stage": stage, **GOOD, **scores}
    )


def fetch(http: Acting, order: dict[str, Any]) -> dict[str, Any]:
    return ok(http.get(f"{ORDERS}/{order['id']}"))


def queue(desk: Desk, who: Someone | str) -> list[tuple[str, str]]:
    work = ok(desk.as_(who).get(WORK))
    assert work["load"] == len(work["items"])
    return [(i["number"], i["stage"]) for i in work["items"]]


def staff_today() -> date:
    return datetime.now(IST).date()


def hours_ago(hours: float) -> str:
    return (datetime.now(UTC) - timedelta(hours=hours)).isoformat()


async def planned_on(desk: Desk, order: dict[str, Any], day: date) -> None:
    async with transaction(desk.engine, company(desk.tenant)) as ctx:
        await lock_assignment(ctx)
        await ctx.db.execute(
            update(OrderStage)
            .where(OrderStage.order_id == UUID(order["id"]), OrderStage.assignee_id.is_not(None))
            .values(planned_on=day)
        )
