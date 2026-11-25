from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from sqlalchemy import func, literal_column, or_, select

from titlecrm.core.context import RequestContext
from titlecrm.core.database import get_or_404
from titlecrm.core.errors import NotFound
from titlecrm.core.orm import close_to, word_start
from titlecrm.core.words import MOST_FOUND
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


def _no_county() -> NotFound:
    return NotFound("counties.not_found", "There is no such county.")


async def _with_links(ctx: RequestContext, county_id: UUID) -> tuple[County, list[CountyLink]]:
    found = await get_or_404(ctx, County, county_id, _no_county())
    links = await ctx.db.scalars(
        select(CountyLink).where(CountyLink.county_id == county_id).order_by(CountyLink.kind)
    )
    return found, list(links)


async def _county_out(ctx: RequestContext, county_id: UUID) -> CountyOut:
    return _shape(*await _with_links(ctx, county_id))


async def county_exists(ctx: RequestContext, county_id: UUID) -> bool:
    return await ctx.db.get(County, county_id) is not None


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
            .where(CountyLink.last_status.in_(_failing()))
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


@dataclass(frozen=True, slots=True)
class Coverage:
    id: UUID
    state: str
    name: str
    links: list[CountyLink]


async def coverage_of(ctx: RequestContext, county_id: UUID) -> Coverage:
    found, links = await _with_links(ctx, county_id)
    return Coverage(found.id, found.state, found.name, links)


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
            .where(CountyLink.last_status.in_(_failing()), CountyLink.status_since_at >= since)
            .order_by(County.state, County.name, CountyLink.kind)
        )
    ).tuples()
    return [
        BrokenLink(link.id, county.name, county.state, link.kind, link.status_since_at)
        for link, county in rows
        if link.status_since_at is not None
    ]


@dataclass(frozen=True, slots=True)
class CountyName:
    id: UUID
    state: str
    name: str


async def county_names(ctx: RequestContext) -> list[CountyName]:
    rows = await ctx.db.scalars(select(County).order_by(County.state, County.name, County.id))
    return [CountyName(row.id, row.state, row.name) for row in rows]


async def counties_starting(
    ctx: RequestContext, word: str, fuzzy: bool = False
) -> dict[UUID, CountyName]:
    match = close_to if fuzzy else word_start
    rows = await ctx.db.execute(
        select(County.id, County.state, County.name)
        .where(or_(match(County.name, word), County.state == word.upper()))
        .order_by(County.name, County.id)
        .limit(MOST_FOUND)
    )
    return {row.id: CountyName(row.id, row.state, row.name) for row in rows}
