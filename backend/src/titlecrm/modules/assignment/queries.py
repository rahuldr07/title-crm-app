from collections.abc import Collection, Sequence
from dataclasses import replace
from datetime import date
from uuid import UUID

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.modules.assignment import rules
from titlecrm.modules.assignment.loading import (
    builtin,
    check_people,
    check_references,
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
    return rules.uncovered(world, world.today, codes)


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
        made = draft.rule
        last = max((r.position for r in held), default=0)
        return [
            *held,
            CustomRuleOut(
                id=UUID(int=0),
                position=last + 1,
                **made.model_dump(),
            ),
        ]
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
    if changed.kind is not rules.RuleKind.BLOCK and not changed.person_ids:
        raise Invalid("assignment.rule_no_people", "Name at least one person for this rule.")
    scoped = any(
        (changed.stage, changed.client_id, changed.product_id, changed.county_id, changed.state)
    )
    if changed.kind is not rules.RuleKind.PREFER and not scoped:
        raise Invalid(
            "assignment.rule_unscoped",
            "No condition set, so this would apply to every order at every stage.",
        )
    return [changed if r.id == found.id else r for r in held]


async def draft_world(ctx: RequestContext, draft: RuleDraft, days: Collection[date]) -> rules.World:
    body = draft.rule or draft.change
    if body is not None:
        await check_references(ctx, body)
        if body.person_ids is not None:
            await check_people(ctx, body.person_ids)
    world = await load_world(ctx, days)
    custom = tuple(
        rules.CustomRule(
            r.id,
            r.name,
            r.kind,
            r.stage,
            r.client_id,
            r.product_id,
            r.county_id,
            r.state,
            frozenset(r.person_ids),
        )
        for r in sorted(_drafted(await rule_rows(ctx), draft), key=lambda r: (r.position, r.id))
        if r.enabled
    )
    return replace(world, custom=custom)
