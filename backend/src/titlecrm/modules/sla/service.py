from datetime import time
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.context import RequestContext
from titlecrm.core.database import get_or_404
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.core.refusal import Refusal
from titlecrm.modules.clients import require_references
from titlecrm.modules.sla import rules
from titlecrm.modules.sla.loading import (
    clock_of,
    present_settings,
    split_out,
)
from titlecrm.modules.sla.models import ProductBudgetSplit, PromiseRule, SlaSettings
from titlecrm.modules.sla.schemas import (
    PromiseRuleCreate,
    PromiseRuleOut,
    PromiseRuleUpdate,
    SharesIn,
    SlaSettingsOut,
    SlaSettingsUpdate,
    SplitOut,
    SplitSet,
)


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


async def _rule(ctx: RequestContext, rule_id: UUID) -> PromiseRule:
    found = await ctx.db.get(PromiseRule, rule_id)
    if found is None or found.removed_at is not None:
        raise NotFound("sla.promise_not_found", "There is no such promise rule.")
    return found


async def change_promise_rule(
    ctx: RequestContext, rule_id: UUID, body: PromiseRuleUpdate
) -> PromiseRuleOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.change_promise_rule")
    found = await _rule(ctx, rule_id)
    found.promise_hours = body.promise_hours
    await ctx.db.flush()
    return PromiseRuleOut.model_validate(found)


async def remove_promise_rule(ctx: RequestContext, rule_id: UUID) -> None:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.remove_promise_rule")
    found = await _rule(ctx, rule_id)
    if found.client_id is None and found.product_id is None:
        raise Conflict("sla.fallback_required", "The default promise stays; every order needs one.")
    found.removed_at = ctx.now
    await ctx.db.flush()


def _refuse(found: Refusal | None) -> None:
    if found is not None:
        raise refused(found)


def _bps_columns(body: SharesIn) -> dict[str, int]:
    shares = rules.Shares(body.search, body.search_qc, body.typing, body.typing_qc, body.rts)
    _refuse(rules.check_shares(shares))
    return {
        "search_bps": shares.search,
        "search_qc_bps": shares.search_qc,
        "typing_bps": shares.typing,
        "typing_qc_bps": shares.typing_qc,
        "rts_bps": shares.rts,
    }


async def _installed_settings(ctx: RequestContext) -> SlaSettings:
    await ctx.db.execute(
        insert(SlaSettings)
        .values(tenant_id=ctx.tenant_id)
        .on_conflict_do_nothing(index_elements=["tenant_id"])
    )
    return (await ctx.db.scalars(select(SlaSettings))).one()


async def change_settings(ctx: RequestContext, body: SlaSettingsUpdate) -> SlaSettingsOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.change_settings")
    row = await _installed_settings(ctx)
    changes: dict[str, Any] = body.model_dump(exclude_none=True, exclude={"shares"})
    for name in ("business_start", "business_end"):
        if name in changes:
            changes[name] = time.fromisoformat(changes[name])
    if "business_weekdays" in changes:
        changes["business_weekdays"] = sorted(set(changes["business_weekdays"]))
    for name, value in changes.items():
        setattr(row, name, value)
    if body.shares is not None:
        for name, value in _bps_columns(body.shares).items():
            setattr(row, name, value)
    _refuse(rules.check_clock(clock_of(row)))
    _refuse(rules.check_thresholds(row.buffer_bps, row.at_risk_bps))
    await ctx.db.flush()
    return await present_settings(ctx, row)


async def set_split(ctx: RequestContext, body: SplitSet) -> SplitOut:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.set_split")
    await require_references(ctx, None, body.product_id)
    values = _bps_columns(body.shares)
    made = await ctx.db.scalars(
        insert(ProductBudgetSplit)
        .values(tenant_id=ctx.tenant_id, product_id=body.product_id, tier=body.tier, **values)
        .on_conflict_do_update(index_elements=["tenant_id", "product_id", "tier"], set_=values)
        .returning(ProductBudgetSplit)
        .execution_options(populate_existing=True)
    )
    return split_out(made.one())


async def remove_split(ctx: RequestContext, split_id: UUID) -> None:
    ctx.require("settings.workflow.manage")
    await ctx.set_command("sla.remove_split")
    found = await get_or_404(
        ctx,
        ProductBudgetSplit,
        split_id,
        NotFound("sla.split_not_found", "There is no such budget split."),
    )
    await ctx.db.delete(found)
    await ctx.db.flush()
