from uuid import UUID

from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound
from titlecrm.modules.clients import require_references
from titlecrm.modules.sla.models import PromiseRule
from titlecrm.modules.sla.schemas import PromiseRuleCreate, PromiseRuleOut, PromiseRuleUpdate


async def create_promise_rule(ctx: RequestContext, body: PromiseRuleCreate) -> PromiseRuleOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.create_promise_rule")
    await require_references(ctx, body.client_id, body.product_id)
    made = await ctx.db.scalar(
        insert(PromiseRule)
        .values(tenant_id=ctx.tenant_id, **body.model_dump())
        .on_conflict_do_nothing(
            index_elements=["tenant_id", "client_id", "product_id"],
            index_where=PromiseRule.removed_at.is_(None),
        )
        .returning(PromiseRule)
    )
    if made is None:
        raise Conflict("sla.promise_exists", "A promise rule already exists for that scope.")
    return PromiseRuleOut.model_validate(made)


async def change_promise_rule(
    ctx: RequestContext, rule_id: UUID, body: PromiseRuleUpdate
) -> PromiseRuleOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.change_promise_rule")
    found = await ctx.db.get(PromiseRule, rule_id)
    if found is None or found.removed_at is not None:
        raise NotFound("sla.promise_not_found", "There is no such promise rule.")
    found.promise_hours = body.promise_hours
    await ctx.db.flush()
    return PromiseRuleOut.model_validate(found)


async def remove_promise_rule(ctx: RequestContext, rule_id: UUID) -> None:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.remove_promise_rule")
    found = await ctx.db.get(PromiseRule, rule_id)
    if found is None or found.removed_at is not None:
        raise NotFound("sla.promise_not_found", "There is no such promise rule.")
    if found.client_id is None and found.product_id is None:
        raise Conflict("sla.fallback_required", "The default promise stays; every order needs one.")
    found.removed_at = ctx.now
    await ctx.db.flush()
