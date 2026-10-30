from collections import Counter
from dataclasses import dataclass
from datetime import timedelta
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    and_,
    func,
    literal,
    literal_column,
    not_,
    or_,
    select,
    tuple_,
)

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.leads import rules
from titlecrm.modules.leads.loading import (
    present_detail,
    present_many,
    thresholds,
    today,
    visible_leads,
)
from titlecrm.modules.leads.models import Lead, LeadActivity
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
    if wanted.needs_follow_up is not None:
        due = await _needs_follow_up(ctx)
        query = query.where(due if wanted.needs_follow_up else not_(due))
    if wanted.before_created_at is not None and wanted.before_id is not None:
        query = query.where(
            tuple_(Lead.created_at, Lead.id)
            < tuple_(literal(wanted.before_created_at), literal(wanted.before_id))
        )
    rows = await ctx.db.scalars(
        query.order_by(Lead.created_at.desc(), Lead.id.desc()).limit(wanted.limit)
    )
    return await present_many(ctx, list(rows))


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


def _statuses(values: tuple[str, ...]) -> list[object]:
    return [literal_column(f"'{value}'") for value in values]


async def _needs_follow_up(ctx: RequestContext) -> ColumnElement[bool]:
    limits = await thresholds(ctx)
    day = await today(ctx)
    last = func.coalesce(
        select(func.max(LeadActivity.occurred_at))
        .where(LeadActivity.lead_id == Lead.id)
        .correlate(Lead)
        .scalar_subquery(),
        Lead.created_at,
    )
    quiet = and_(
        Lead.status.not_in(_statuses(rules.RESTING)),
        last <= ctx.now - timedelta(days=limits.warn_days),
    )
    wanted = or_(Lead.flagged, Lead.next_follow_up_on <= day, quiet)
    return and_(Lead.status.not_in(_statuses(rules.CLOSED)), wanted.is_(True))


async def follow_up_total(ctx: RequestContext) -> int:
    counted = visible_leads(ctx).where(await _needs_follow_up(ctx))
    return await ctx.db.scalar(select(func.count()).select_from(counted.subquery())) or 0


async def follow_up_count(ctx: RequestContext) -> FollowUpCount:
    ctx.require("leads.view")
    return FollowUpCount(count=await follow_up_total(ctx))


async def settings(ctx: RequestContext) -> LeadSettingsOut:
    ctx.require("leads.view")
    limits = await thresholds(ctx)
    return LeadSettingsOut(stale_warn_days=limits.warn_days, stale_bad_days=limits.bad_days)


@dataclass(frozen=True, slots=True)
class FollowUps:
    owner_id: UUID | None
    count: int


async def follow_ups_by_owner(ctx: RequestContext) -> list[FollowUps]:
    rows = list(await ctx.db.scalars(select(Lead).where(Lead.status.not_in(rules.CLOSED))))
    counted: Counter[UUID | None] = Counter(
        s.owner_id for s in await present_many(ctx, rows) if s.needs_follow_up
    )
    return [FollowUps(owner, count) for owner, count in counted.items()]
