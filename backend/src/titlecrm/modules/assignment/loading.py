from collections import defaultdict
from collections.abc import Collection
from datetime import date, time, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
from titlecrm.core.models import Schedule
from titlecrm.modules.assignment import rules
from titlecrm.modules.assignment.models import (
    AssignmentLevel,
    AssignmentLevelCounty,
    AssignmentLevelMember,
    AssignmentLevelProduct,
    AssignmentRule,
    AssignmentRulePerson,
    AssignmentSettings,
)
from titlecrm.modules.assignment.schemas import (
    BuiltinRuleOut,
    CustomRuleOut,
    LevelOut,
    RuleCreate,
    RuleUpdate,
    SettingsOut,
)
from titlecrm.modules.clients import require_references
from titlecrm.modules.company import staff_zone
from titlecrm.modules.counties import require_county
from titlecrm.modules.leave import available_on
from titlecrm.modules.staff import existing_members, placement_roster

NIGHTLY_JOB = "orders.replace_unavailable_staff"
NIGHTLY = time(0, 30)
EVERY_DAY = 0b1111111


async def settings_row(ctx: RequestContext) -> AssignmentSettings:
    found = await ctx.db.scalar(select(AssignmentSettings))
    if found is not None:
        return found
    return AssignmentSettings(
        tenant_id=ctx.tenant_id,
        enforce_availability=True,
        enforce_target=True,
        enforce_place=True,
        enforce_product=True,
        auto_place=True,
        on_change=rules.OnChange.NEW,
    )


async def ensure_settings(ctx: RequestContext) -> None:
    if await ctx.db.scalar(select(AssignmentSettings.id)) is not None:
        return
    await ctx.db.execute(
        insert(AssignmentSettings)
        .values(tenant_id=ctx.tenant_id)
        .on_conflict_do_nothing(index_elements=["tenant_id"])
    )
    await ctx.db.execute(
        insert(Schedule)
        .values(
            tenant_id=ctx.tenant_id,
            job=NIGHTLY_JOB,
            local_time=NIGHTLY,
            days=EVERY_DAY,
            time_zone=await staff_zone(ctx),
            next_run_at=ctx.now,
        )
        .on_conflict_do_nothing(index_elements=["tenant_id", "job"])
    )


async def coverage_by_member(ctx: RequestContext) -> dict[UUID, rules.Coverage]:
    levels = {level.id: level for level in await ctx.db.scalars(select(AssignmentLevel))}
    products: dict[UUID, set[UUID]] = defaultdict(set)
    for level_id, product_id in await ctx.db.execute(
        select(AssignmentLevelProduct.level_id, AssignmentLevelProduct.product_id)
    ):
        products[level_id].add(product_id)
    counties: dict[UUID, dict[str, set[UUID]]] = defaultdict(lambda: defaultdict(set))
    for level_id, state, county_id in await ctx.db.execute(
        select(
            AssignmentLevelCounty.level_id,
            AssignmentLevelCounty.state,
            AssignmentLevelCounty.county_id,
        )
    ):
        counties[level_id][state].add(county_id)
    found: dict[UUID, rules.Coverage] = {}
    for member_id, level_id in await ctx.db.execute(
        select(AssignmentLevelMember.staff_member_id, AssignmentLevelMember.level_id)
    ):
        level = levels[level_id]
        found[member_id] = rules.Coverage(
            level.all_states,
            frozenset(level.states),
            {state: frozenset(ids) for state, ids in counties[level_id].items()},
            level.all_products,
            frozenset(products[level_id]),
        )
    return found


async def custom_rules(ctx: RequestContext) -> tuple[rules.CustomRule, ...]:
    people: dict[UUID, set[UUID]] = defaultdict(set)
    for rule_id, member_id in await ctx.db.execute(
        select(AssignmentRulePerson.rule_id, AssignmentRulePerson.staff_member_id)
    ):
        people[rule_id].add(member_id)
    held = await ctx.db.scalars(
        select(AssignmentRule)
        .where(AssignmentRule.enabled.is_(True))
        .order_by(AssignmentRule.position, AssignmentRule.id)
    )
    return tuple(
        rules.CustomRule(
            r.id,
            r.name,
            r.kind,
            r.stage,
            r.client_id,
            r.product_id,
            r.county_id,
            r.state,
            frozenset(people[r.id]),
        )
        for r in held
    )


async def staff_today(ctx: RequestContext) -> date:
    return local_date(ctx.now, zone(await staff_zone(ctx)))


async def load_world(ctx: RequestContext, days: Collection[date] = ()) -> rules.World:
    settings = await settings_row(ctx)
    roster = await placement_roster(ctx)
    covers = await coverage_by_member(ctx)
    today = await staff_today(ctx)
    people = tuple(
        rules.Person(
            p.account_id,
            p.member_id,
            p.name,
            p.departments,
            p.target,
            covers.get(p.member_id, rules.NO_LIMIT),
            position,
        )
        for position, p in enumerate(roster.people)
    )
    members = [p.member_id for p in people]
    open_days: set[tuple[UUID, date]] = set()
    plan_day: date | None = None
    scan = [today + timedelta(days=n) for n in range(rules.PLAN_HORIZON_DAYS)]
    for day in sorted({*scan, *days}):
        if plan_day is not None and day not in days:
            continue
        free = {m for m, ok in (await available_on(ctx, members, day)).items() if ok}
        open_days |= {(m, day) for m in free}
        if free and plan_day is None and day >= today:
            plan_day = day
    plan_day = plan_day or today
    return rules.World(
        people=people,
        custom=await custom_rules(ctx),
        enforce=rules.Enforce(
            settings.enforce_availability,
            settings.enforce_target,
            settings.enforce_place,
            settings.enforce_product,
        ),
        availability=rules.Availability(frozenset(open_days)),
        pairs=roster.pairs,
        names=roster.names,
        auto_stages=roster.auto_stages,
        auto_place=settings.auto_place,
        rerun=settings.on_change is rules.OnChange.RERUN,
        today=today,
        plan_day=plan_day,
    )


def settings_out(row: AssignmentSettings) -> SettingsOut:
    return SettingsOut(
        enforce_availability=row.enforce_availability,
        enforce_target=row.enforce_target,
        enforce_place=row.enforce_place,
        enforce_product=row.enforce_product,
        auto_place=row.auto_place,
        on_change=row.on_change,
    )


def builtin(row: AssignmentSettings) -> list[BuiltinRuleOut]:
    def one(key: rules.Builtin, name: str, effect: str, enabled: bool = True) -> BuiltinRuleOut:
        return BuiltinRuleOut(
            key=key.value,
            name=name,
            effect=effect,
            hard=key in rules.HARD,
            locked=key in rules.LOCKED,
            enabled=enabled,
        )

    return [
        one(
            rules.Builtin.DEPARTMENT,
            rules.DEPARTMENT_RULE,
            "Only a member of the stage's department may take it",
        ),
        one(
            rules.Builtin.AVAILABILITY,
            "Availability",
            "Skip anyone who is not at work on the planned day",
            row.enforce_availability,
        ),
        one(
            rules.Builtin.TARGET,
            "Daily target",
            "Never load anyone past their daily target",
            row.enforce_target,
        ),
        one(
            rules.Builtin.SELF_REVIEW,
            rules.SELF_REVIEW_RULE,
            "Never the person who did, or checks, the paired stage",
        ),
        one(
            rules.Builtin.PLACE,
            "State and county coverage",
            "Search stages only to someone whose level covers the state and county",
            row.enforce_place,
        ),
        one(
            rules.Builtin.PRODUCT,
            "Product coverage",
            "Search stages only to someone whose level covers the product",
            row.enforce_product,
        ),
        one(
            rules.Builtin.EMPTIEST,
            "Fill the emptiest first",
            "Pick whoever is furthest below their target, then by roster order",
        ),
    ]


async def rule_rows(ctx: RequestContext, only: UUID | None = None) -> list[CustomRuleOut]:
    people: dict[UUID, list[UUID]] = defaultdict(list)
    for rule_id, member in await ctx.db.execute(
        select(AssignmentRulePerson.rule_id, AssignmentRulePerson.staff_member_id).order_by(
            AssignmentRulePerson.created_at, AssignmentRulePerson.id
        )
    ):
        people[rule_id].append(member)
    query = select(AssignmentRule).order_by(AssignmentRule.position, AssignmentRule.id)
    if only is not None:
        query = query.where(AssignmentRule.id == only)
    return [
        CustomRuleOut(
            id=r.id,
            name=r.name,
            kind=r.kind,
            enabled=r.enabled,
            position=r.position,
            stage=r.stage,
            client_id=r.client_id,
            product_id=r.product_id,
            county_id=r.county_id,
            state=r.state,
            person_ids=people[r.id],
        )
        for r in await ctx.db.scalars(query)
    ]


async def level_rows(ctx: RequestContext, only: UUID | None = None) -> list[LevelOut]:
    products: dict[UUID, list[UUID]] = defaultdict(list)
    for level, product in await ctx.db.execute(
        select(AssignmentLevelProduct.level_id, AssignmentLevelProduct.product_id)
    ):
        products[level].append(product)
    counties: dict[UUID, list[UUID]] = defaultdict(list)
    for level, county in await ctx.db.execute(
        select(AssignmentLevelCounty.level_id, AssignmentLevelCounty.county_id)
    ):
        counties[level].append(county)
    members: dict[UUID, list[UUID]] = defaultdict(list)
    for level, member in await ctx.db.execute(
        select(AssignmentLevelMember.level_id, AssignmentLevelMember.staff_member_id).order_by(
            AssignmentLevelMember.created_at, AssignmentLevelMember.id
        )
    ):
        members[level].append(member)
    query = select(AssignmentLevel).order_by(AssignmentLevel.created_at, AssignmentLevel.id)
    if only is not None:
        query = query.where(AssignmentLevel.id == only)
    return [
        LevelOut(
            id=row.id,
            name=row.name,
            note=row.note,
            all_states=row.all_states,
            states=sorted(row.states),
            all_products=row.all_products,
            product_ids=sorted(products[row.id]),
            county_ids=sorted(counties[row.id]),
            member_ids=members[row.id],
        )
        for row in await ctx.db.scalars(query)
    ]


async def check_people(ctx: RequestContext, ids: list[UUID]) -> list[UUID]:
    unique = list(dict.fromkeys(ids))
    if unique and await existing_members(ctx, unique) != set(unique):
        raise NotFound("staff.not_found", "A person in this rule does not exist.")
    return unique


async def check_references(ctx: RequestContext, body: RuleCreate | RuleUpdate) -> None:
    await require_references(ctx, body.client_id, body.product_id)
    if body.county_id is not None:
        await require_county(ctx, body.county_id)
