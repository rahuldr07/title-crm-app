from collections import defaultdict
from collections.abc import Collection
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, literal_column, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.counties.models import County, CountyLink
from titlecrm.modules.counties.rules import FAILING, LinkHealth
from titlecrm.modules.counties.schemas import (
    CountyOut,
    FailingLink,
    LinkChecksOut,
    LinkOut,
    StatusCount,
)


def _shape(county: County, links: list[CountyLink]) -> CountyOut:
    return CountyOut(
        id=county.id,
        state=county.state,
        name=county.name,
        fips=county.fips,
        index_start_year=county.index_start_year,
        notes=county.notes,
        links=[LinkOut.model_validate(link) for link in links],
    )


async def _county_out(ctx: RequestContext, county_id: UUID) -> CountyOut:
    found = await ctx.db.get(County, county_id)
    if found is None:
        raise NotFound("counties.not_found", "There is no such county.")
    links = await ctx.db.scalars(
        select(CountyLink).where(CountyLink.county_id == county_id).order_by(CountyLink.kind)
    )
    return _shape(found, list(links))


async def counties(ctx: RequestContext) -> list[CountyOut]:
    ctx.require("counties.view")
    rows = await ctx.db.scalars(select(County).order_by(County.state, County.name))
    held: dict[UUID, list[CountyLink]] = defaultdict(list)
    for link in await ctx.db.scalars(select(CountyLink).order_by(CountyLink.kind)):
        held[link.county_id].append(link)
    return [_shape(county, held[county.id]) for county in rows]


async def links(ctx: RequestContext, county_id: UUID) -> list[LinkOut]:
    ctx.require("counties.view")
    return (await _county_out(ctx, county_id)).links


async def link_checks(ctx: RequestContext) -> LinkChecksOut:
    ctx.require("counties.view")
    counted = dict(
        (
            await ctx.db.execute(
                select(CountyLink.last_status, func.count()).group_by(CountyLink.last_status)
            )
        )
        .tuples()
        .all()
    )
    failing = (
        await ctx.db.execute(
            select(CountyLink, County)
            .join(
                County,
                (County.tenant_id == CountyLink.tenant_id) & (County.id == CountyLink.county_id),
            )
            .where(CountyLink.last_status.in_(FAILING))
            .order_by(County.state, County.name, CountyLink.kind)
        )
    ).tuples()
    latest = await ctx.db.scalar(select(func.max(CountyLink.last_checked_at)))
    return LinkChecksOut(
        counts=[StatusCount(status=status, count=counted.get(status, 0)) for status in LinkHealth],
        last_checked_at=latest,
        failing=[
            FailingLink(
                id=link.id,
                county_id=county.id,
                state=county.state,
                county=county.name,
                kind=link.kind,
                url=link.url,
                last_status=link.last_status,
                status_since_at=link.status_since_at,
                last_checked_at=link.last_checked_at,
                last_ms=link.last_ms,
                last_error=link.last_error,
            )
            for link, county in failing
        ],
    )


async def require_county(ctx: RequestContext, county_id: UUID) -> None:
    if await ctx.db.get(County, county_id) is None:
        raise NotFound("counties.not_found", "There is no such county.")


@dataclass(frozen=True, slots=True)
class Coverage:
    id: UUID
    state: str
    name: str
    links: list[CountyLink]


async def coverage_of(ctx: RequestContext, county_id: UUID) -> Coverage:
    found = await ctx.db.get(County, county_id)
    if found is None:
        raise NotFound("counties.not_found", "There is no such county.")
    links = await ctx.db.scalars(
        select(CountyLink).where(CountyLink.county_id == county_id).order_by(CountyLink.kind)
    )
    return Coverage(found.id, found.state, found.name, list(links))


async def county_states(ctx: RequestContext, ids: Collection[UUID]) -> dict[UUID, str]:
    rows = await ctx.db.execute(select(County.id, County.state).where(County.id.in_(list(ids))))
    return dict(rows.tuples().all())


def _failing() -> list[object]:
    return [literal_column(f"'{health.value}'") for health in FAILING]


@dataclass(frozen=True, slots=True)
class LinkHealthSummary:
    links: int
    failing: int
    counties: list[str]
    last_checked_at: datetime | None


async def failing_link_count(ctx: RequestContext) -> int:
    return (
        await ctx.db.scalar(
            select(func.count())
            .select_from(CountyLink)
            .where(CountyLink.last_status.in_(_failing()))
        )
        or 0
    )


async def link_health(ctx: RequestContext) -> LinkHealthSummary:
    held = (
        await ctx.db.scalar(
            select(func.count()).select_from(CountyLink).where(CountyLink.url.is_not(None))
        )
        or 0
    )
    names = await ctx.db.scalars(
        select(County.name)
        .join(
            CountyLink,
            (County.tenant_id == CountyLink.tenant_id) & (County.id == CountyLink.county_id),
        )
        .where(CountyLink.last_status.in_(_failing()))
        .distinct()
        .order_by(County.name)
        .limit(50)
    )
    return LinkHealthSummary(
        links=held,
        failing=await failing_link_count(ctx),
        counties=list(names),
        last_checked_at=await ctx.db.scalar(select(func.max(CountyLink.last_checked_at))),
    )


@dataclass(frozen=True, slots=True)
class BrokenLink:
    id: UUID
    county: str
    state: str
    kind: str
    since: datetime


async def links_broken_since(ctx: RequestContext, since: datetime) -> list[BrokenLink]:
    rows = (
        await ctx.db.execute(
            select(CountyLink, County)
            .join(
                County,
                (County.tenant_id == CountyLink.tenant_id) & (County.id == CountyLink.county_id),
            )
            .where(CountyLink.last_status.in_(FAILING), CountyLink.status_since_at >= since)
            .order_by(County.state, County.name, CountyLink.kind)
        )
    ).tuples()
    return [
        BrokenLink(link.id, county.name, county.state, link.kind, link.status_since_at)
        for link, county in rows
        if link.status_since_at is not None
    ]
