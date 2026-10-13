from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.sla import queries, service
from titlecrm.modules.sla.schemas import (
    PromiseLookup,
    PromiseRuleCreate,
    PromiseRuleFilter,
    PromiseRuleOut,
    PromiseRuleUpdate,
    SlaSettingsOut,
    SlaSettingsUpdate,
    SplitOut,
    SplitSet,
)

router = APIRouter(prefix="/api/promise-rules", tags=["sla"])


@router.get("")
async def list_promise_rules(
    wanted: Annotated[PromiseRuleFilter, fastapi.Query()], ctx: Query
) -> list[PromiseRuleOut]:
    return await queries.promise_rules(ctx, wanted)


@router.post("/add", status_code=201)
async def create_promise_rule(body: PromiseRuleCreate, ctx: Command) -> PromiseRuleOut:
    return await service.create_promise_rule(ctx, body)


@router.get("/lookup")
async def promise_for(
    wanted: Annotated[PromiseLookup, fastapi.Query()], ctx: Query
) -> PromiseRuleOut:
    return await queries.promise_for(ctx, wanted)


@router.post("/{rule_id:uuid}/change")
async def change_promise_rule(
    rule_id: UUID, body: PromiseRuleUpdate, ctx: Command
) -> PromiseRuleOut:
    return await service.change_promise_rule(ctx, rule_id, body)


@router.post("/{rule_id:uuid}/remove", status_code=204)
async def remove_promise_rule(rule_id: UUID, ctx: Command) -> None:
    await service.remove_promise_rule(ctx, rule_id)


settings_router = APIRouter(prefix="/api/sla", tags=["sla"])


@settings_router.get("/settings")
async def sla_settings(ctx: Query) -> SlaSettingsOut:
    return await queries.settings(ctx)


@settings_router.post("/settings/change")
async def change_sla_settings(body: SlaSettingsUpdate, ctx: Command) -> SlaSettingsOut:
    return await service.change_settings(ctx, body)


@settings_router.get("/splits")
async def budget_splits(ctx: Query) -> list[SplitOut]:
    return await queries.splits(ctx)


@settings_router.post("/splits/set")
async def set_budget_split(body: SplitSet, ctx: Command) -> SplitOut:
    return await service.set_split(ctx, body)


@settings_router.post("/splits/{split_id:uuid}/remove", status_code=204)
async def remove_budget_split(split_id: UUID, ctx: Command) -> None:
    await service.remove_split(ctx, split_id)
