from uuid import UUID

from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.counties import queries, service
from titlecrm.modules.counties.schemas import (
    CountyChange,
    CountyCreate,
    CountyOut,
    LinkChange,
    LinkChecksOut,
    LinkCreate,
    LinkOut,
)

router = APIRouter(prefix="/api", tags=["counties"])


@router.get("/counties")
async def counties(ctx: Query) -> list[CountyOut]:
    return await queries.counties(ctx)


@router.post("/counties/add", status_code=201)
async def add_county(body: CountyCreate, ctx: Command) -> CountyOut:
    return await service.add_county(ctx, body)


@router.post("/counties/{county_id:uuid}/change")
async def change_county(county_id: UUID, body: CountyChange, ctx: Command) -> CountyOut:
    return await service.change_county(ctx, county_id, body)


@router.post("/counties/{county_id:uuid}/remove", status_code=204)
async def remove_county(county_id: UUID, ctx: Command) -> None:
    await service.remove_county(ctx, county_id)


@router.get("/counties/{county_id:uuid}/links")
async def links(county_id: UUID, ctx: Query) -> list[LinkOut]:
    return await queries.links(ctx, county_id)


@router.post("/counties/{county_id:uuid}/links/add", status_code=201)
async def add_link(county_id: UUID, body: LinkCreate, ctx: Command) -> LinkOut:
    return await service.add_link(ctx, county_id, body)


@router.post("/counties/{county_id:uuid}/links/{link_id:uuid}/change")
async def change_link(county_id: UUID, link_id: UUID, body: LinkChange, ctx: Command) -> LinkOut:
    return await service.change_link(ctx, county_id, link_id, body)


@router.post("/counties/{county_id:uuid}/links/{link_id:uuid}/remove", status_code=204)
async def remove_link(county_id: UUID, link_id: UUID, ctx: Command) -> None:
    await service.remove_link(ctx, county_id, link_id)


@router.get("/link-checks")
async def link_checks(ctx: Query) -> LinkChecksOut:
    return await queries.link_checks(ctx)


@router.post("/link-checks/run", status_code=202)
async def run_link_check(ctx: Command) -> None:
    await service.run_link_check(ctx)
