from datetime import time
from uuid import UUID

from sqlalchemy import delete, func, select, text, update
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound
from titlecrm.core.jobs import defer
from titlecrm.core.models import Schedule
from titlecrm.modules.counties.models import County, CountyLink
from titlecrm.modules.counties.queries import _county_out
from titlecrm.modules.counties.rules import LinkHealth
from titlecrm.modules.counties.schemas import (
    CountyChange,
    CountyCreate,
    CountyOut,
    LinkChange,
    LinkCreate,
    LinkOut,
)

CHECK_JOB = "counties.check_links"
MAX_LINKS = 2000
RUNNING = text(
    "SELECT EXISTS (SELECT 1 FROM procrastinate.procrastinate_jobs"
    " WHERE task_name = :job AND status = 'doing' AND args ->> 'tenant_id' = :tenant)"
)
EVERY_DAY = 0b1111111
NIGHTLY = time(2, 0)


async def _ensure_schedule(ctx: RequestContext) -> None:
    await ctx.db.execute(
        insert(Schedule)
        .values(
            tenant_id=ctx.tenant_id,
            job=CHECK_JOB,
            local_time=NIGHTLY,
            days=EVERY_DAY,
            time_zone="America/New_York",
            next_run_at=ctx.now,
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "job"])
    )


async def add_county(ctx: RequestContext, body: CountyCreate) -> CountyOut:
    ctx.require("counties.manage")
    await ctx.set_command("counties.add")
    made = await ctx.db.scalar(
        insert(County)
        .values(tenant_id=ctx.tenant_id, **body.model_dump())
        .on_conflict_do_nothing(
            index_elements=[County.tenant_id, County.state, func.lower(County.name)]
        )
        .returning(County.id)
    )
    if made is None:
        raise Conflict("counties.exists", "That county is already on file.")
    return await _county_out(ctx, made)


async def change_county(ctx: RequestContext, county_id: UUID, body: CountyChange) -> CountyOut:
    ctx.require("counties.manage")
    await ctx.set_command("counties.change")
    found = await ctx.db.get(County, county_id)
    if found is None:
        raise NotFound("counties.not_found", "There is no such county.")
    changes = body.model_dump(exclude_unset=True)
    if changes.get("name") is None:
        changes.pop("name", None)
    renamed = changes.get("name")
    if renamed is not None:
        twin = await ctx.db.scalar(
            select(County.id).where(
                County.state == found.state,
                func.lower(County.name) == renamed.lower(),
                County.id != county_id,
            )
        )
        if twin is not None:
            raise Conflict("counties.exists", "That county is already on file.")
    if changes:
        await ctx.db.execute(update(County).where(County.id == county_id).values(**changes))
        await ctx.db.refresh(found)
    return await _county_out(ctx, county_id)


async def remove_county(ctx: RequestContext, county_id: UUID) -> None:
    ctx.require("counties.manage")
    await ctx.set_command("counties.remove")
    gone = await ctx.db.scalar(delete(County).where(County.id == county_id).returning(County.id))
    if gone is None:
        raise NotFound("counties.not_found", "There is no such county.")


async def add_link(ctx: RequestContext, county_id: UUID, body: LinkCreate) -> LinkOut:
    ctx.require("counties.manage")
    await ctx.set_command("counties.add_link")
    if await ctx.db.get(County, county_id) is None:
        raise NotFound("counties.not_found", "There is no such county.")
    held = await ctx.db.scalar(select(func.count()).select_from(CountyLink))
    if (held or 0) >= MAX_LINKS:
        raise Invalid(
            "counties.too_many_links", f"A company can keep at most {MAX_LINKS} county links."
        )
    made = await ctx.db.scalar(
        insert(CountyLink)
        .values(
            tenant_id=ctx.tenant_id,
            county_id=county_id,
            kind=body.kind,
            url=body.url,
            last_status=LinkHealth.UNCHECKED,
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "county_id", "kind"])
        .returning(CountyLink)
    )
    if made is None:
        raise Conflict("counties.link_exists", "That county already has a link of this kind.")
    await _ensure_schedule(ctx)
    return LinkOut.model_validate(made)


async def change_link(
    ctx: RequestContext, county_id: UUID, link_id: UUID, body: LinkChange
) -> LinkOut:
    ctx.require("counties.manage")
    await ctx.set_command("counties.change_link")
    changed = await ctx.db.scalar(
        update(CountyLink)
        .where(CountyLink.id == link_id, CountyLink.county_id == county_id)
        .values(
            url=body.url,
            last_status=LinkHealth.UNCHECKED,
            status_since_at=None,
            last_checked_at=None,
            last_ms=None,
            last_error=None,
        )
        .returning(CountyLink)
    )
    if changed is None:
        raise NotFound("counties.link_not_found", "There is no such link.")
    await _ensure_schedule(ctx)
    return LinkOut.model_validate(changed)


async def remove_link(ctx: RequestContext, county_id: UUID, link_id: UUID) -> None:
    ctx.require("counties.manage")
    await ctx.set_command("counties.remove_link")
    gone = await ctx.db.scalar(
        delete(CountyLink)
        .where(CountyLink.id == link_id, CountyLink.county_id == county_id)
        .returning(CountyLink.id)
    )
    if gone is None:
        raise NotFound("counties.link_not_found", "There is no such link.")


async def run_link_check(ctx: RequestContext) -> None:
    ctx.require("counties.manage")
    await ctx.set_command("counties.run_link_check")
    if await ctx.db.scalar(RUNNING, {"job": CHECK_JOB, "tenant": str(ctx.tenant_id)}):
        return
    await defer(ctx, CHECK_JOB, queueing_lock=f"{CHECK_JOB}:{ctx.tenant_id}")
