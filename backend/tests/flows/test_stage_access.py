from typing import Any
from uuid import UUID

from sqlalchemy import delete
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import (
    Crew,
    Hiring,
    acts,
    base,
    by_stage,
    codes,
    crew,
    served,
    staffer,
)
from tests.attendance.conftest import Someone
from tests.flows.production import Desk, add, desk, moved, ok
from tests.flows.test_order_waits import DOCS, at_typing
from tests.flows.test_work_desk import accounts, as_role, seen_people
from tests.orders.test_orders import ORDERS
from tests.permissions.conftest import company
from titlecrm.core.database import transaction
from titlecrm.modules.assignment.loading import load_world
from titlecrm.modules.company.models import StageAccess, StageAccessKind, WorkflowStage
from titlecrm.modules.staff.models import Department

__all__ = ["base", "crew", "desk", "served"]


async def grant(engine: AsyncEngine, tenant: UUID, stage: str, code: str, access: str) -> None:
    department = (await codes(engine, tenant))[code]
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(
            StageAccess(
                tenant_id=tenant,
                stage=WorkflowStage(stage),
                department_id=department,
                access=StageAccessKind(access),
            )
        )


async def revoke(engine: AsyncEngine, tenant: UUID, stage: str, code: str) -> None:
    department = (await codes(engine, tenant))[code]
    async with transaction(engine, company(tenant)) as ctx:
        await ctx.db.execute(
            delete(StageAccess).where(
                StageAccess.stage == WorkflowStage(stage),
                StageAccess.department_id == department,
            )
        )


async def pool(engine: AsyncEngine, tenant: UUID, stage: str) -> set[UUID]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        world = await load_world(ctx)
    return {p.member_id for p in world.people if stage in p.stages}


def listed(desk: Desk, who: Someone) -> set[str]:
    viewer = acts(desk.served, desk.tenant, "orders.view", who=who.account)
    return {o["id"] for o in ok(viewer.get(ORDERS))}


def bystander(desk: Desk, order: dict[str, Any], stage: str, *names: str) -> Someone:
    held = by_stage(order)[stage]["assignee_id"]
    return next(desk.crew[n] for n in names if str(desk.crew[n].account) != held)


async def test_pool_follows_works_access(
    company_engine: AsyncEngine, tenant: UUID, base: tuple[Someone, UUID], crew: Crew
) -> None:
    admin, day = base
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(Department(tenant_id=tenant, code="checkers", name="Checkers"))
    chad = await staffer(Hiring(company_engine, tenant, admin, day), "Chad", "checkers")
    assert chad.member not in await pool(company_engine, tenant, "typing_qc")

    await grant(company_engine, tenant, "typing_qc", "checkers", "works")
    await revoke(company_engine, tenant, "typing_qc", "typing_qc")
    found = await pool(company_engine, tenant, "typing_qc")
    assert chad.member in found
    assert {crew["tina"].member, crew["tad"].member}.isdisjoint(found)
    assert crew["sam"].member in await pool(company_engine, tenant, "search")


async def test_search_qc_sees_orders_on_search(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    ramesh = bystander(desk, order, "search_qc", "quin", "quill")
    assert order["id"] in listed(desk, ramesh)
    viewer = acts(desk.served, desk.tenant, "orders.view", who=ramesh.account)
    ok(viewer.get(f"{ORDERS}/{order['id']}"))

    on_typing = at_typing(desk)
    assert on_typing["id"] not in listed(
        desk, bystander(desk, on_typing, "search_qc", "quin", "quill")
    )


async def test_search_qc_still_sees_a_search_order_while_it_waits(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    held = moved(desk.as_(desk.holder(order, "search")), order, "doc_req", DOCS)
    assert (held["status"], held["resume_status"]) == ("doc_req", "search")
    ramesh = bystander(desk, order, "search_qc", "quin", "quill")
    assert order["id"] in listed(desk, ramesh)
    seer = acts(desk.served, desk.tenant, "orders.view", who=ramesh.account)
    added = seer.post(f"{ORDERS}/{order['id']}/notes/add", json={"body": "Looks fine"})
    assert (added.status_code, added.json()["code"]) == (403, "orders.not_your_order")


async def test_typing_sees_nothing_it_does_not_work(desk: Desk) -> None:
    orders = [add(desk.as_(desk.admin), desk.ids), at_typing(desk)]
    for name in ("tess", "tara"):
        typist = desk.crew[name]
        seen = listed(desk, typist)
        for order in orders:
            if str(typist.account) != by_stage(order)["typing"]["assignee_id"]:
                assert order["id"] not in seen


async def test_desk_follows_sees_access(desk: Desk) -> None:
    quin = as_role(desk, "quin", "processor")
    assert set(seen_people(quin)) == accounts(desk, "quin", "sam", "sue")

    await revoke(desk.engine, desk.tenant, "search", "search_qc")
    assert set(seen_people(quin)) == accounts(desk, "quin")

    await grant(desk.engine, desk.tenant, "search", "typing", "sees")
    seen = set(seen_people(as_role(desk, "tess", "processor")))
    assert seen == accounts(desk, "tess", "sam", "sue")
