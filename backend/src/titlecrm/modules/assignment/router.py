from uuid import UUID

from fastapi import APIRouter

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.assignment import queries, service
from titlecrm.modules.assignment.schemas import (
    CustomRuleOut,
    LevelCreate,
    LevelMove,
    LevelMoveOut,
    LevelOut,
    LevelRemoved,
    LevelUpdate,
    RuleCreate,
    RuleOrder,
    RulesOut,
    RuleUpdate,
    SettingsOut,
    SettingsUpdate,
)

assignment_settings_router = APIRouter(tags=["assignment"])


@assignment_settings_router.get("/settings")
async def get_settings(ctx: Query) -> SettingsOut:
    return await queries.settings(ctx)


@assignment_settings_router.post("/settings/change")
async def change_settings(body: SettingsUpdate, ctx: Command) -> SettingsOut:
    return await service.change_settings(ctx, body)


@assignment_settings_router.get("/rules")
async def list_rules(ctx: Query) -> RulesOut:
    return await queries.rules_out(ctx)


@assignment_settings_router.post("/rules/add", status_code=201)
async def create_rule(body: RuleCreate, ctx: Command) -> CustomRuleOut:
    return await service.create_rule(ctx, body)


@assignment_settings_router.post("/rules/order")
async def reorder_rules(body: RuleOrder, ctx: Command) -> list[CustomRuleOut]:
    return await service.reorder_rules(ctx, body)


@assignment_settings_router.post("/rules/{rule_id:uuid}/change")
async def change_rule(rule_id: UUID, body: RuleUpdate, ctx: Command) -> CustomRuleOut:
    return await service.change_rule(ctx, rule_id, body)


@assignment_settings_router.post("/rules/{rule_id:uuid}/remove", status_code=204)
async def remove_rule(rule_id: UUID, ctx: Command) -> None:
    await service.remove_rule(ctx, rule_id)


@assignment_settings_router.get("/levels")
async def list_levels(ctx: Query) -> list[LevelOut]:
    return await queries.levels(ctx)


@assignment_settings_router.post("/levels/add", status_code=201)
async def create_level(body: LevelCreate, ctx: Command) -> LevelOut:
    return await service.create_level(ctx, body)


@assignment_settings_router.post("/levels/move")
async def move_person(body: LevelMove, ctx: Command) -> LevelMoveOut:
    return await service.move_person(ctx, body)


@assignment_settings_router.post("/levels/{level_id:uuid}/change")
async def change_level(level_id: UUID, body: LevelUpdate, ctx: Command) -> LevelOut:
    return await service.change_level(ctx, level_id, body)


@assignment_settings_router.post("/levels/{level_id:uuid}/remove")
async def remove_level(level_id: UUID, ctx: Command) -> LevelRemoved:
    return await service.remove_level(ctx, level_id)
