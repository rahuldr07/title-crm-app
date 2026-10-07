from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import refused
from titlecrm.modules.sla import rules
from titlecrm.modules.sla.models import PromiseRule
from titlecrm.modules.sla.schemas import (
    PromiseLookup,
    PromiseRuleFilter,
    PromiseRuleOut,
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
