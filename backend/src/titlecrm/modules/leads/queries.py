from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.leads import rules
from titlecrm.modules.leads.loading import (
    present_detail,
    present_many,
    thresholds,
    visible_leads,
)
from titlecrm.modules.leads.models import Lead
from titlecrm.modules.leads.schemas import (
    FollowUpCount,
    LeadDetail,
    LeadFilter,
    LeadOut,
    LeadSettingsOut,
)


async def leads(ctx: RequestContext, wanted: LeadFilter) -> list[LeadOut]:
    ctx.require("leads.view")
    query = visible_leads(ctx)
    if wanted.status is not None:
        query = query.where(Lead.status == wanted.status.value)
    if wanted.owner_id is not None:
        query = query.where(Lead.owner_id == wanted.owner_id)
    if wanted.q is not None:
        query = query.where(Lead.company_name.ilike(f"%{_escape(wanted.q)}%", escape="\\"))
    rows = list(await ctx.db.scalars(query.order_by(Lead.created_at.desc(), Lead.id)))
    shown = await present_many(ctx, rows)
    if wanted.needs_follow_up is not None:
        shown = [s for s in shown if s.needs_follow_up == wanted.needs_follow_up]
    return shown


def _escape(text: str) -> str:
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def lead(ctx: RequestContext, lead_id: UUID) -> LeadDetail:
    ctx.require("leads.view")
    return await present_detail(ctx, await _one(ctx, lead_id))


async def _one(ctx: RequestContext, lead_id: UUID) -> Lead:
    found = await ctx.db.scalar(visible_leads(ctx).where(Lead.id == lead_id))
    if found is None:
        raise NotFound("leads.not_found", "There is no such lead.")
    return found


async def follow_up_count(ctx: RequestContext) -> FollowUpCount:
    ctx.require("leads.view")
    rows = list(await ctx.db.scalars(select(Lead).where(Lead.status.not_in(rules.CLOSED))))
    shown = await present_many(ctx, rows)
    return FollowUpCount(count=sum(1 for s in shown if s.needs_follow_up))


async def settings(ctx: RequestContext) -> LeadSettingsOut:
    ctx.require("leads.view")
    limits = await thresholds(ctx)
    return LeadSettingsOut(stale_warn_days=limits.warn_days, stale_bad_days=limits.bad_days)
