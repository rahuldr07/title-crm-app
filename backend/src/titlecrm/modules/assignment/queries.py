from titlecrm.core.context import RequestContext
from titlecrm.modules.assignment.loading import (
    builtin,
    level_rows,
    rule_rows,
    settings_out,
    settings_row,
)
from titlecrm.modules.assignment.schemas import (
    LevelOut,
    RulesOut,
    SettingsOut,
)


async def rules_out(ctx: RequestContext) -> RulesOut:
    ctx.require("assign.view")
    return RulesOut(builtin=builtin(await settings_row(ctx)), custom=await rule_rows(ctx))


async def settings(ctx: RequestContext) -> SettingsOut:
    ctx.require("assign.view")
    return settings_out(await settings_row(ctx))


async def levels(ctx: RequestContext) -> list[LevelOut]:
    ctx.require("assign.view")
    return await level_rows(ctx)
