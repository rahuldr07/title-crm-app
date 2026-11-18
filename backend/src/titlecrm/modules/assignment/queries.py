from collections.abc import Collection, Sequence
from dataclasses import replace
from datetime import date
from uuid import UUID

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.assignment import rules
from titlecrm.modules.assignment.loading import (
    as_rules,
    builtin,
    check_people,
    check_references,
    check_rule,
    level_rows,
    load_world,
    rule_rows,
    settings_out,
    settings_row,
)
from titlecrm.modules.assignment.schemas import (
    CustomRuleOut,
    LevelOut,
    RuleDraft,
    RulesOut,
    SettingsOut,
)
from titlecrm.modules.company import staff_holidays
from titlecrm.modules.leave import on_leave
from titlecrm.modules.staff import placement_roster


async def rules_out(ctx: RequestContext) -> RulesOut:
    ctx.require("assign.view")
    return RulesOut(builtin=builtin(await settings_row(ctx)), custom=await rule_rows(ctx))


async def settings(ctx: RequestContext) -> SettingsOut:
    ctx.require("assign.view")
    return settings_out(await settings_row(ctx))


async def levels(ctx: RequestContext) -> list[LevelOut]:
    ctx.require("assign.view")
    return await level_rows(ctx)


async def departments_without_cover(ctx: RequestContext, codes: Sequence[str]) -> list[str]:
    world = await load_world(ctx)
    roster = await placement_roster(ctx)
    named = {d.code: d for d in roster.departments}
    staffed = {
        named[code].name: [p.member_id for p in roster.people if named[code].id in p.department_ids]
        for code in codes
        if code in named
    }
    return rules.uncovered(world, world.today, staffed)


async def away_on(ctx: RequestContext, world: rules.World, day: date) -> dict[UUID, rules.Away]:
    absent = [p.member_id for p in world.people if not world.availability.free(p.member_id, day)]
    if not absent:
        return {}
    holiday = bool(await staff_holidays(ctx, day, day))
    leave = await on_leave(ctx, absent, day)
    found = {m: rules.away(False, holiday, leave.get(m, 0) >= 1) for m in absent}
    return {m: reason for m, reason in found.items() if reason is not None}


KEPT_WHEN_NONE = {"name", "enabled", "person_ids"}


def _drafted(held: list[CustomRuleOut], draft: RuleDraft) -> list[CustomRuleOut]:
    if draft.rule is not None:
        return [*held, CustomRuleOut(id=UUID(int=0), **draft.rule.model_dump())]
    found = next((r for r in held if r.id == draft.rule_id), None)
    if found is None or draft.change is None:
        raise NotFound("assignment.rule_not_found", "There is no such rule.")
    values = found.model_dump()
    for name, value in draft.change.model_dump(exclude_unset=True, exclude={"clear"}).items():
        if value is not None or name not in KEPT_WHEN_NONE:
            values[name] = value
    for name in draft.change.clear:
        values[name] = None
    changed = CustomRuleOut(**values)
    check_rule(changed)
    return [changed if r.id == found.id else r for r in held]


async def draft_world(ctx: RequestContext, draft: RuleDraft, days: Collection[date]) -> rules.World:
    body = draft.rule or draft.change
    if body is not None:
        await check_references(ctx, body)
        if body.person_ids is not None:
            await check_people(ctx, body.person_ids)
    world = await load_world(ctx, days)
    return replace(world, custom=as_rules(_drafted(await rule_rows(ctx), draft)))
