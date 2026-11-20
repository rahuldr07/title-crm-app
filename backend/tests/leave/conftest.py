from dataclasses import replace
from datetime import date, datetime
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone, acting, department, hire, moment
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.modules.leave import queries, service
from titlecrm.modules.leave.rules import Accrual
from titlecrm.modules.leave.schemas import (
    CoverRuleSet,
    DecisionCreate,
    PolicyOut,
    PolicyUpdate,
    RequestCreate,
    TypeCreate,
    TypeOut,
)
from titlecrm.modules.permissions.models import BuiltinRole

type World = dict[str, Someone | UUID]
ADDED_TYPES = (
    TypeCreate(
        code="paid",
        name="Paid leave",
        days_per_year=Decimal(18),
        accrual=Accrual.MONTHLY,
        carry_forward_cap=Decimal(9),
        encashable=True,
    ),
    TypeCreate(code="short", name="Short leave", days_per_year=Decimal(8), accrual=Accrual.MONTHLY),
    TypeCreate(
        code="sick",
        name="Sick leave",
        days_per_year=Decimal(8),
        accrual=Accrual.MONTHLY,
        requires_document=True,
        document_after_days=2,
    ),
    TypeCreate(code="comp_off", name="Compensatory off", is_comp_off=True, expires_after_days=60),
    TypeCreate(code="unpaid", name="Unpaid leave", paid=False),
)
TODAY = date(2026, 10, 1)
NOW = moment(TODAY, 10)


def at(tenant: UUID, who: Someone, now: datetime = NOW) -> RequestContext:
    return acting(tenant, who, now)


def policy_body(current: PolicyOut, **changes: Any) -> PolicyUpdate:
    values: dict[str, Any] = current.model_dump() | changes
    return PolicyUpdate(**values)


async def set_policy(
    engine: AsyncEngine, tenant: UUID, admin: Someone, **changes: Any
) -> PolicyOut:
    async with transaction(engine, at(tenant, admin), read_only=True) as ctx:
        current = await queries.policy(ctx)
    async with transaction(engine, at(tenant, admin)) as ctx:
        return await service.change_policy(ctx, policy_body(current, **changes))


async def type_ids(engine: AsyncEngine, tenant: UUID, admin: Someone) -> dict[str, TypeOut]:
    async with transaction(engine, at(tenant, admin)) as ctx:
        await service.install_default_types(ctx)
        for kind in ADDED_TYPES:
            await service.create_type(ctx, kind)
    async with transaction(
        engine, at(tenant, admin, moment(date(2020, 1, 1), 10)), read_only=True
    ) as ctx:
        current = await queries.policy(ctx)
    async with transaction(engine, at(tenant, admin, moment(date(2020, 1, 1), 10))) as ctx:
        await service.change_policy(ctx, policy_body(current, days_per_month="1.5"))
    async with transaction(engine, at(tenant, admin), read_only=True) as ctx:
        return {t.code: t for t in await queries.types(ctx)}


async def ask(
    engine: AsyncEngine,
    tenant: UUID,
    who: Someone,
    kind: TypeOut,
    first: date,
    **extra: Any,
) -> UUID:
    last = extra.pop("last", None)
    now = extra.pop("now", NOW)
    body = RequestCreate(
        leave_type_id=kind.id,
        starts_on=first,
        ends_on=last or first,
        reason=str(extra.pop("reason", "Family event")),
        **extra,
    )
    async with transaction(engine, at(tenant, who, now)) as ctx:
        return (await service.create_request(ctx, body)).id


async def decide(
    engine: AsyncEngine, tenant: UUID, who: Someone, request: UUID, decision: str = "approved"
) -> None:
    async with transaction(engine, at(tenant, who)) as ctx:
        await service.decide_request(ctx, request, DecisionCreate(decision=decision))


async def cover(
    engine: AsyncEngine,
    tenant: UUID,
    admin: Someone,
    dept: UUID,
    rule: tuple[int | None, str | None],
) -> None:
    minimum, mode = rule
    async with transaction(engine, at(tenant, admin)) as ctx:
        await service.set_cover_rule(
            ctx, CoverRuleSet(department_id=dept, minimum_cover=minimum, cover_mode=mode)
        )


@pytest.fixture
async def world(company_engine: AsyncEngine, tenant: UUID) -> World:
    search = await department(company_engine, tenant)
    typing = await department(company_engine, tenant)
    return {
        "search": search,
        "typing": typing,
        "admin": await hire(company_engine, tenant, BuiltinRole.ADMIN),
        "lead": await hire(company_engine, tenant, BuiltinRole.LEAD, (search,)),
        "other_lead": await hire(company_engine, tenant, BuiltinRole.LEAD, (typing,)),
        "asha": await hire(company_engine, tenant, BuiltinRole.STAFF, (search,)),
        "ben": await hire(company_engine, tenant, BuiltinRole.STAFF, (search,)),
        "cara": await hire(company_engine, tenant, BuiltinRole.STAFF, (typing,)),
    }


def who(world: World, key: str) -> Someone:
    found = world[key]
    assert isinstance(found, Someone)
    return found


def dept(world: World, key: str) -> UUID:
    found = world[key]
    assert isinstance(found, UUID)
    return found


def later(ctx: RequestContext, now: datetime) -> RequestContext:
    return replace(ctx, now=now)
