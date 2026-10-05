from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.modules.tenants.models import Tenant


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
