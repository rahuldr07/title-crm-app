from uuid import UUID

from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.database import lock_assignment
from titlecrm.core.errors import Conflict, Invalid, NotFound
from titlecrm.core.jobs import defer
from titlecrm.modules.assignment import rules
from titlecrm.modules.assignment.loading import (
    ensure_settings,
    level_rows,
    rule_rows,
    settings_out,
    settings_row,
)
from titlecrm.modules.assignment.models import (
    AssignmentLevel,
    AssignmentLevelCounty,
    AssignmentLevelMember,
    AssignmentLevelProduct,
    AssignmentRule,
    AssignmentRulePerson,
)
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
    RuleUpdate,
    SettingsOut,
    SettingsUpdate,
)
from titlecrm.modules.clients import require_references
from titlecrm.modules.counties import county_states, require_county
from titlecrm.modules.staff import existing_members

JOB = "orders.replace_unavailable_staff"
NAME_TAKEN = {
    "uq_assignment_rules_tenant_id_lower_name": (
        "assignment.rule_name_taken",
        "Two rules with one name make a trace unreadable; choose another name.",
    ),
    "uq_assignment_levels_tenant_id_lower_name": (
        "assignment.level_name_taken",
        "There is already a level with that name.",
    ),
}


async def _requeue(ctx: RequestContext) -> None:
    await defer(ctx, JOB, rules_changed=1, queueing_lock=f"{JOB}:{ctx.tenant_id}:rules")


async def _store(ctx: RequestContext, row: AssignmentRule | AssignmentLevel | None = None) -> None:
    nested = await ctx.db.begin_nested()
    try:
        if row is not None:
            ctx.db.add(row)
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        name = getattr(getattr(error.orig, "diag", None), "constraint_name", None)
        if name in NAME_TAKEN:
            raise Conflict(*NAME_TAKEN[name]) from error
        raise
    await nested.commit()


async def change_settings(ctx: RequestContext, body: SettingsUpdate) -> SettingsOut:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.change_settings")
    await lock_assignment(ctx)
    await ensure_settings(ctx)
    row = await settings_row(ctx)
    for name, value in body.model_dump(exclude_none=True).items():
        setattr(row, name, value)
    await ctx.db.flush()
    await _requeue(ctx)
    return settings_out(row)


async def _people(ctx: RequestContext, ids: list[UUID]) -> list[UUID]:
    unique = list(dict.fromkeys(ids))
    if unique and await existing_members(ctx, unique) != set(unique):
        raise NotFound("staff.not_found", "A person in this rule does not exist.")
    return unique


async def _references(ctx: RequestContext, body: RuleCreate | RuleUpdate) -> None:
    await require_references(ctx, body.client_id, body.product_id)
    if body.county_id is not None:
        await require_county(ctx, body.county_id)


async def _write_people(ctx: RequestContext, rule: UUID, people: list[UUID]) -> None:
    await ctx.db.execute(delete(AssignmentRulePerson).where(AssignmentRulePerson.rule_id == rule))
    ctx.db.add_all(
        AssignmentRulePerson(tenant_id=ctx.tenant_id, rule_id=rule, staff_member_id=p)
        for p in people
    )


async def _one_rule(ctx: RequestContext, rule: UUID) -> AssignmentRule:
    found = await ctx.db.scalar(
        select(AssignmentRule).where(AssignmentRule.id == rule).with_for_update(key_share=True)
    )
    if found is None:
        raise NotFound("assignment.rule_not_found", "There is no such rule.")
    return found


async def create_rule(ctx: RequestContext, body: RuleCreate) -> CustomRuleOut:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.add_rule")
    await lock_assignment(ctx)
    await _references(ctx, body)
    people = await _people(ctx, body.person_ids)
    last = await ctx.db.scalar(select(func.max(AssignmentRule.position)))
    made = AssignmentRule(
        tenant_id=ctx.tenant_id,
        name=body.name.strip(),
        kind=body.kind,
        enabled=body.enabled,
        position=(last or 0) + 1,
        stage=body.stage,
        client_id=body.client_id,
        product_id=body.product_id,
        county_id=body.county_id,
        state=body.state,
    )
    await _store(ctx, made)
    await _write_people(ctx, made.id, people)
    await ctx.db.flush()
    await _requeue(ctx)
    return (await rule_rows(ctx, made.id))[0]


async def change_rule(ctx: RequestContext, rule: UUID, body: RuleUpdate) -> CustomRuleOut:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.change_rule")
    await lock_assignment(ctx)
    row = await _one_rule(ctx, rule)
    await _references(ctx, body)
    changes = body.model_dump(exclude_unset=True, exclude={"person_ids", "clear"})
    for name in body.clear:
        changes[name] = None
    for name, value in changes.items():
        if name in {"name", "enabled"} and value is None:
            continue
        setattr(row, name, value.strip() if name == "name" and value else value)
    if body.person_ids is not None:
        await _write_people(ctx, rule, await _people(ctx, body.person_ids))
    await _store(ctx)
    kept = await ctx.db.scalar(
        select(func.count())
        .select_from(AssignmentRulePerson)
        .where(AssignmentRulePerson.rule_id == rule)
    )
    if row.kind is not rules.RuleKind.BLOCK and not kept:
        raise Invalid("assignment.rule_no_people", "Name at least one person for this rule.")
    scoped = any((row.stage, row.client_id, row.product_id, row.county_id, row.state))
    if row.kind is not rules.RuleKind.PREFER and not scoped:
        raise Invalid(
            "assignment.rule_unscoped",
            "No condition set, so this would apply to every order at every stage.",
        )
    await _requeue(ctx)
    return (await rule_rows(ctx, rule))[0]


async def remove_rule(ctx: RequestContext, rule: UUID) -> None:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.remove_rule")
    await lock_assignment(ctx)
    gone = await ctx.db.scalar(
        delete(AssignmentRule).where(AssignmentRule.id == rule).returning(AssignmentRule.id)
    )
    if gone is None:
        raise NotFound("assignment.rule_not_found", "There is no such rule.")
    await _requeue(ctx)


async def reorder_rules(ctx: RequestContext, body: RuleOrder) -> list[CustomRuleOut]:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.reorder_rules")
    await lock_assignment(ctx)
    held = set(await ctx.db.scalars(select(AssignmentRule.id)))
    if set(body.ids) != held or len(body.ids) != len(held):
        raise Invalid("assignment.rule_order", "Send every rule once, in the order you want.")
    for position, rule in enumerate(body.ids, start=1):
        await ctx.db.execute(
            update(AssignmentRule).where(AssignmentRule.id == rule).values(position=position)
        )
    await _requeue(ctx)
    return await rule_rows(ctx)


async def _write_level(
    ctx: RequestContext,
    level: UUID,
    products: list[UUID] | None,
    counties: list[UUID] | None,
) -> None:
    if products is not None:
        unique = list(dict.fromkeys(products))
        for product in unique:
            await require_references(ctx, None, product)
        await ctx.db.execute(
            delete(AssignmentLevelProduct).where(AssignmentLevelProduct.level_id == level)
        )
        ctx.db.add_all(
            AssignmentLevelProduct(tenant_id=ctx.tenant_id, level_id=level, product_id=p)
            for p in unique
        )
    if counties is not None:
        unique = list(dict.fromkeys(counties))
        states = await county_states(ctx, unique)
        if set(states) != set(unique):
            raise NotFound("counties.not_found", "A county in this level does not exist.")
        await ctx.db.execute(
            delete(AssignmentLevelCounty).where(AssignmentLevelCounty.level_id == level)
        )
        ctx.db.add_all(
            AssignmentLevelCounty(
                tenant_id=ctx.tenant_id, level_id=level, county_id=c, state=states[c]
            )
            for c in unique
        )


async def create_level(ctx: RequestContext, body: LevelCreate) -> LevelOut:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.add_level")
    await lock_assignment(ctx)
    made = AssignmentLevel(
        tenant_id=ctx.tenant_id,
        name=body.name.strip(),
        note=body.note,
        all_states=body.all_states,
        states=sorted(set(body.states)),
        all_products=body.all_products,
    )
    await _store(ctx, made)
    await _write_level(ctx, made.id, body.product_ids, body.county_ids)
    await ctx.db.flush()
    return (await level_rows(ctx, made.id))[0]


async def change_level(ctx: RequestContext, level: UUID, body: LevelUpdate) -> LevelOut:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.change_level")
    await lock_assignment(ctx)
    row = await ctx.db.scalar(
        select(AssignmentLevel).where(AssignmentLevel.id == level).with_for_update(key_share=True)
    )
    if row is None:
        raise NotFound("assignment.level_not_found", "There is no such level.")
    changes = body.model_dump(exclude_unset=True, exclude={"product_ids", "county_ids"})
    for name, value in changes.items():
        if value is None and name != "note":
            continue
        setattr(row, name, sorted(set(value)) if name == "states" else value)
    await _store(ctx)
    await _write_level(ctx, level, body.product_ids, body.county_ids)
    await ctx.db.flush()
    await _requeue(ctx)
    return (await level_rows(ctx, level))[0]


async def remove_level(ctx: RequestContext, level: UUID) -> LevelRemoved:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.remove_level")
    await lock_assignment(ctx)
    held = await ctx.db.scalar(
        select(func.count())
        .select_from(AssignmentLevelMember)
        .where(AssignmentLevelMember.level_id == level)
    )
    if held:
        raise Conflict("assignment.level_in_use", "People are on this level; move them first.")
    try:
        async with ctx.db.begin_nested():
            gone = await ctx.db.scalar(
                delete(AssignmentLevel)
                .where(AssignmentLevel.id == level)
                .returning(AssignmentLevel.id)
            )
    except IntegrityError as error:
        raise Conflict(
            "assignment.level_in_use", "People are on this level; move them first."
        ) from error
    if gone is None:
        raise NotFound("assignment.level_not_found", "There is no such level.")
    return LevelRemoved(id=level, had_members=0)


async def move_person(ctx: RequestContext, body: LevelMove) -> LevelMoveOut:
    ctx.require("assign.rules.manage")
    await ctx.set_command("assignment.move_person")
    await lock_assignment(ctx)
    if body.staff_member_id not in await existing_members(ctx, [body.staff_member_id]):
        raise NotFound("staff.not_found", "There is no such person here.")
    if body.level_id is not None and await ctx.db.get(AssignmentLevel, body.level_id) is None:
        raise NotFound("assignment.level_not_found", "There is no such level.")
    await ctx.db.execute(
        delete(AssignmentLevelMember).where(
            AssignmentLevelMember.staff_member_id == body.staff_member_id
        )
    )
    if body.level_id is not None:
        try:
            async with ctx.db.begin_nested():
                ctx.db.add(
                    AssignmentLevelMember(
                        tenant_id=ctx.tenant_id,
                        level_id=body.level_id,
                        staff_member_id=body.staff_member_id,
                    )
                )
                await ctx.db.flush()
        except IntegrityError as error:
            raise Conflict(
                "assignment.level_changed", "That level changed; refresh and try again."
            ) from error
    await ctx.db.flush()
    await _requeue(ctx)
    return LevelMoveOut(staff_member_id=body.staff_member_id, level_id=body.level_id)
