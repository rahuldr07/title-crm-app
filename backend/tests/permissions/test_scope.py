from uuid import UUID, uuid7

import pytest
from sqlalchemy import literal, select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.permissions.conftest import company
from titlecrm.core.catalogue import PermissionScope
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.modules.permissions import covers, scoped

OWN, DEPT, COMP = PermissionScope


def acting(tenant: UUID, scope: PermissionScope | None) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(uuid7()),
        tenant_id=tenant,
        granted={} if scope is None else {"leave.view": scope},
    )


CASES = [
    (None, True, True, False),
    (OWN, True, False, True),
    (OWN, False, True, False),
    (DEPT, False, True, True),
    (DEPT, True, False, True),
    (DEPT, False, False, False),
    (COMP, False, False, True),
]


@pytest.mark.parametrize("case", CASES)
async def test_the_filter_and_the_check_agree_for_every_scope(
    company_engine: AsyncEngine,
    tenant: UUID,
    case: tuple[PermissionScope | None, bool, bool, bool],
) -> None:
    scope, own, department, expected = case
    ctx = acting(tenant, scope)
    found = scoped(ctx, "leave.view", own=literal(own), department=literal(department))
    async with transaction(company_engine, company(tenant), read_only=True) as db:
        assert bool(await db.db.scalar(select(found))) is expected
    assert covers(ctx, "leave.view", own=own, department=department) is expected


async def test_department_scope_without_a_department_filter_works_company_wide(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    ctx = acting(tenant, DEPT)
    async with transaction(company_engine, company(tenant), read_only=True) as db:
        assert await db.db.scalar(select(scoped(ctx, "leave.view", own=literal(False))))
    assert covers(ctx, "leave.view", own=False)


def test_old_keys_still_stand_for_their_scoped_permissions() -> None:
    lead = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(uuid7()),
        tenant_id=uuid7(),
        capabilities=frozenset({"leave.approve", "orders.view.all"}),
    )
    assert (lead.scope_of("leave.approve"), lead.scope_of("orders.view")) == (DEPT, COMP)
    assert lead.scope_of("pay.view") is None
