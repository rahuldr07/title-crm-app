from uuid import uuid7

from sqlalchemy import func
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.models import Counter, TenantCounter


async def next_number(ctx: RequestContext, kind: Counter) -> int:
    statement = (
        insert(TenantCounter)
        .values(id=uuid7(), tenant_id=ctx.tenant_id, kind=kind, value=1)
        .on_conflict_do_update(
            index_elements=["tenant_id", "kind"],
            set_={"value": TenantCounter.value + 1, "updated_at": func.now()},
        )
        .returning(TenantCounter.value)
    )
    return (await ctx.db.execute(statement)).scalar_one()
