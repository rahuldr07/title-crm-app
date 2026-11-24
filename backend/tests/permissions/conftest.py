from dataclasses import replace
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid7

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from titlecrm.core.catalogue import OWNER_GRANTS, TEMPLATES, capabilities_from
from titlecrm.core.context import RequestContext, Resolved, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.modules.auth.models import Account, AccountStatus
from titlecrm.modules.permissions import capabilities_of
from titlecrm.modules.permissions.models import (
    BuiltinRole,
    DepartmentMember,
    Grant,
    GrantEffect,
    Role,
    RoleMember,
)
from titlecrm.modules.staff.models import Department

STAFF = frozenset(
    {
        "quality.own",
        "badges.view",
        "attendance.punch",
        "notifications.own",
        "leave.request",
        "payslips.own",
        "privacy.request",
        "orders.view",
        "assign.own",
        "loans.request",
        "orders.move.own",
        "quality.rate.own",
    }
)
LEAD = STAFF | {
    "orders.edit",
    "orders.move",
    "quality.rate",
    "assign.view",
    "assign.manage",
    "orders.view.all",
    "dashboard.view",
    "reports.view",
    "reports.export",
    "people.view",
    "departments.view",
    "leave.approve",
    "attendance.view",
    "leave.view",
    "attendance.approve_overtime",
    "attendance.approve_corrections",
    "attendance.approve_swaps",
}
ADMIN = LEAD | {
    "assign.rules.manage",
    "intake.view",
    "intake.manage",
    "attendance.manage",
    "leave.manage",
    "privacy.requests.manage",
    "loans.approve",
    "loans.view",
    "loans.manage",
    "petty_cash.view",
    "petty_cash.record",
    "petty_cash.count",
    "petty_cash.manage",
    "recruitment.view",
    "recruitment.manage",
    "payroll.approve",
    "payroll.publish",
    "payroll.view",
    "payroll.manage",
    "permissions.view",
    "permissions.manage",
    "audit.view",
    "auth.sessions.revoke",
    "auth.accounts.invite",
    "auth.second_factors.reset",
    "auth.sign_in_policy.manage",
    "auth.support_access.manage",
    "company.view",
    "company.manage",
    "company.export",
    "counties.view",
    "counties.manage",
    "clients.view",
    "clients.manage",
    "rates.view",
    "rates.manage",
    "settings.workflow.view",
    "settings.workflow.manage",
    "orders.view",
    "orders.create",
    "orders.move",
    "orders.cancel",
    "orders.reopen",
    "orders.backdate",
    "orders.read_all",
    "pricing",
    "people.view",
    "people.manage",
    "people.pay.view",
    "people.pay.manage",
    "departments.view",
    "departments.manage",
    "quality.rate",
    "quality.view",
    "invoices.view",
    "invoices.manage",
    "payments.record",
    "leads.view",
    "leads.manage",
    "chat.use",
    "chat.groups.create",
    "chat.announce",
    "chat.moderate",
}


OWNER = capabilities_from(OWNER_GRANTS)
TEAM_LEAD = capabilities_from(TEMPLATES["lead"].grants)
PROCESSOR = capabilities_from(TEMPLATES["processor"].grants)


def company(
    tenant: UUID, who: UUID | None = None, *, passkey_session: bool = False
) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(who or uuid7()),
        tenant_id=tenant,
        passkey_session=passkey_session,
    )


async def person(
    engine: AsyncEngine, tenant: UUID, status: AccountStatus = AccountStatus.ACTIVE
) -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(
            Account(
                id=made,
                tenant_id=tenant,
                email=f"{made.hex}@acme.example",
                name="Asha Rao",
                status=status,
            )
        )
    return made


async def role_of(engine: AsyncEngine, tenant: UUID, key: BuiltinRole) -> UUID:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return (await ctx.db.scalars(select(Role.id).where(Role.key == key))).one()


async def join_role(engine: AsyncEngine, tenant: UUID, account: UUID, key: BuiltinRole) -> UUID:
    role = await role_of(engine, tenant, key)
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(RoleMember(tenant_id=tenant, role_id=role, account_id=account))
    return role


async def second(
    engine: AsyncEngine, tenant: UUID, account: UUID, role: UUID, ends_at: datetime | None = None
) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(
            RoleMember(
                tenant_id=tenant,
                role_id=role,
                account_id=account,
                is_primary=False,
                ends_at=ends_at,
            )
        )


async def new_department(engine: AsyncEngine, tenant: UUID) -> UUID:
    made = uuid7()
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Department(id=made, tenant_id=tenant, code=f"d_{made.hex[:12]}", name=made.hex))
    return made


async def join_department(
    engine: AsyncEngine, tenant: UUID, account: UUID, department: UUID
) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(DepartmentMember(tenant_id=tenant, department_id=department, account_id=account))


async def grant(
    engine: AsyncEngine, tenant: UUID, capability: str, effect: GrantEffect, **subject: UUID
) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(Grant(tenant_id=tenant, capability=capability, effect=effect, **subject))


async def resolved(
    engine: AsyncEngine, tenant: UUID, account: UUID, *, passkey_session: bool = True
) -> Resolved:
    async with transaction(
        engine, company(tenant, account, passkey_session=passkey_session), read_only=True
    ) as ctx:
        return await capabilities_of(ctx)


async def held(engine: AsyncEngine, tenant: UUID, account: UUID) -> frozenset[str]:
    return (await resolved(engine, tenant, account)).held


async def signed_in_as(
    engine: AsyncEngine, tenant: UUID, account: UUID, step_up: timedelta | None = timedelta(0)
) -> RequestContext:
    now = datetime.now(UTC)
    found = await resolved(engine, tenant, account)
    return replace(
        company(tenant, account),
        capabilities=found.held,
        granted=found.grants,
        now=now,
        stepped_up_at=None if step_up is None else now - step_up,
    )
