from dataclasses import dataclass
from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import refused
from titlecrm.modules.sla import rules
from titlecrm.modules.sla.loading import present_settings, settings_row, split_out
from titlecrm.modules.sla.models import ProductBudgetSplit, PromiseRule
from titlecrm.modules.sla.schemas import (
    PromiseLookup,
    PromiseRuleFilter,
    PromiseRuleOut,
    SlaSettingsOut,
    SplitOut,
)


async def promise_rules(ctx: RequestContext, wanted: PromiseRuleFilter) -> list[PromiseRuleOut]:
    ctx.require("settings.workflow.view")
    query = select(PromiseRule).where(PromiseRule.removed_at.is_(None))
    if wanted.client_id is not None:
        query = query.where(PromiseRule.client_id == wanted.client_id)
    if wanted.product_id is not None:
        query = query.where(PromiseRule.product_id == wanted.product_id)
    rows = await ctx.db.scalars(query.order_by(PromiseRule.created_at, PromiseRule.id))
    return [PromiseRuleOut.model_validate(row) for row in rows]


async def promise_for(ctx: RequestContext, wanted: PromiseLookup) -> PromiseRuleOut:
    ctx.require("settings.workflow.view")
    rows = await ctx.db.scalars(
        select(PromiseRule).where(
            PromiseRule.removed_at.is_(None),
            PromiseRule.client_id.in_([wanted.client_id]) | PromiseRule.client_id.is_(None),
            PromiseRule.product_id.in_([wanted.product_id]) | PromiseRule.product_id.is_(None),
        )
    )
    found = rules.promise_for(
        [rules.Promise(r.id, r.client_id, r.product_id, r.promise_hours) for r in rows],
        wanted.client_id,
        wanted.product_id,
    )
    if not isinstance(found, rules.Promise):
        raise refused(found)
    return PromiseRuleOut(
        id=found.id,
        client_id=found.client_id,
        product_id=found.product_id,
        promise_hours=found.promise_hours,
    )


@dataclass(frozen=True, slots=True)
class Promised:
    rule_id: UUID
    hours: int


async def promised_hours(ctx: RequestContext, client_id: UUID, product_id: UUID) -> Promised:
    rows = await ctx.db.scalars(
        select(PromiseRule).where(
            PromiseRule.removed_at.is_(None),
            PromiseRule.client_id.in_([client_id]) | PromiseRule.client_id.is_(None),
            PromiseRule.product_id.in_([product_id]) | PromiseRule.product_id.is_(None),
        )
    )
    found = rules.promise_for(
        [rules.Promise(r.id, r.client_id, r.product_id, r.promise_hours) for r in rows],
        client_id,
        product_id,
    )
    if not isinstance(found, rules.Promise):
        raise refused(found)
    return Promised(found.id, found.promise_hours)


async def settings(ctx: RequestContext) -> SlaSettingsOut:
    ctx.require("settings.workflow.view")
    return await present_settings(ctx, await settings_row(ctx))


async def splits(ctx: RequestContext) -> list[SplitOut]:
    ctx.require("settings.workflow.view")
    rows = await ctx.db.scalars(
        select(ProductBudgetSplit).order_by(ProductBudgetSplit.created_at, ProductBudgetSplit.id)
    )
    return [split_out(row) for row in rows]


async def on_time_target(ctx: RequestContext) -> int:
    return (await settings_row(ctx)).on_time_target_bps
