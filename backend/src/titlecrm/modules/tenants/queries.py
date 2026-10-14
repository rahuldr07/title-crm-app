from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select, text

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.tenants import queue
from titlecrm.modules.tenants.models import PlatformEvent, Tenant
from titlecrm.modules.tenants.rules import month_bounds
from titlecrm.modules.tenants.schemas import (
    EventsFilter,
    JobsFilter,
    JobsOut,
    PlatformEventOut,
    TenantOut,
    UsageFilter,
    UsageOut,
)

DIRECTORY = text("SELECT * FROM platform_tenants(:id)")
USAGE = text("SELECT * FROM platform_usage(:tenant, :first, :last)")
MISSING = "There is no such company."


@dataclass(frozen=True, slots=True)
class Workspace:
    id: UUID
    slug: str
    name: str
    status: str
    plan: str
    seats: int


async def current_workspace(ctx: RequestContext) -> Workspace:
    row = (await ctx.db.scalars(select(Tenant).where(Tenant.id == ctx.tenant_id))).one()
    return Workspace(row.id, row.slug, row.name, row.status.value, row.plan, row.seats)


def _tenant(row: object) -> TenantOut:
    return TenantOut.model_validate(row, from_attributes=True)


async def directory(ctx: RequestContext) -> list[TenantOut]:
    ctx.require_platform()
    rows = (await ctx.db.execute(DIRECTORY, {"id": None})).all()
    return [_tenant(row) for row in rows]


async def one_tenant(ctx: RequestContext, tenant: UUID) -> TenantOut:
    ctx.require_platform()
    row = (await ctx.db.execute(DIRECTORY, {"id": tenant})).one_or_none()
    if row is None:
        raise NotFound("tenants.not_found", MISSING)
    return _tenant(row)


async def usage(ctx: RequestContext, tenant: UUID, wanted: UsageFilter) -> UsageOut:
    ctx.require_platform()
    first, last, label = month_bounds(ctx.now.date(), wanted.month)
    row = (
        await ctx.db.execute(USAGE, {"tenant": tenant, "first": first, "last": last})
    ).one_or_none()
    if row is None:
        raise NotFound("tenants.not_found", MISSING)
    return UsageOut(
        tenant_id=tenant,
        month=label,
        orders_placed=row.orders_placed,
        active_accounts=row.active_accounts,
        storage_bytes=row.storage_bytes,
        storage_measured=False,
    )


async def jobs(ctx: RequestContext, wanted: JobsFilter) -> JobsOut:
    ctx.require_platform()
    return JobsOut(counts=await queue.counts(ctx), failures=await queue.failures(ctx, wanted.limit))


async def events(ctx: RequestContext, wanted: EventsFilter) -> list[PlatformEventOut]:
    ctx.require_platform()
    rows = await ctx.db.scalars(
        select(PlatformEvent)
        .order_by(PlatformEvent.created_at.desc(), PlatformEvent.id.desc())
        .limit(wanted.limit)
    )
    return [
        PlatformEventOut(
            id=row.id,
            kind=row.kind,
            actor_id=row.actor_id,
            tenant_id=row.subject_tenant,
            detail=row.detail,
            at=row.created_at,
        )
        for row in rows
    ]
