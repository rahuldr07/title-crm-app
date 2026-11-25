import csv
import io
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    Select,
    and_,
    case,
    func,
    literal_column,
    not_,
    null,
    or_,
    select,
)

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.core.export import defuse
from titlecrm.core.orm import close_to, contains, paged, word_start
from titlecrm.core.words import MOST_FOUND
from titlecrm.modules.auth import active_account_emails
from titlecrm.modules.clients import clients_named
from titlecrm.modules.company import staff_zone
from titlecrm.modules.leads import rules
from titlecrm.modules.leads.loading import (
    present_detail,
    present_many,
    thresholds,
    today,
    visible_leads,
)
from titlecrm.modules.leads.models import Lead, LeadActivity, LeadContact
from titlecrm.modules.leads.schemas import (
    DuplicateClientOut,
    DuplicateFilter,
    DuplicatesOut,
    FollowUpCount,
    LeadDetail,
    LeadExportFilter,
    LeadFilter,
    LeadOut,
    LeadSettingsOut,
    PipelineOut,
    Status,
)

EXPORT_LIMIT = 5000
DUPLICATE_LIMIT = 20
COLUMNS = (
    "Company",
    "Location",
    "Status",
    "Owner email",
    "Main contact",
    "Email",
    "Last contact",
    "Days idle",
    "Follow up",
)


async def _matching(ctx: RequestContext, wanted: LeadExportFilter) -> Select[tuple[Lead]]:
    query = visible_leads(ctx)
    if wanted.status is not None:
        query = query.where(Lead.status == wanted.status.value)
    if wanted.owner_id is not None:
        query = query.where(Lead.owner_id == wanted.owner_id)
    if wanted.q is not None:
        like = contains(wanted.q)
        contact = (
            select(LeadContact.id)
            .where(
                LeadContact.lead_id == Lead.id,
                LeadContact.removed_at.is_(None),
                or_(
                    LeadContact.full_name.ilike(like, escape="\\"),
                    LeadContact.email.ilike(like, escape="\\"),
                ),
            )
            .correlate(Lead)
            .exists()
        )
        query = query.where(
            or_(
                Lead.company_name.ilike(like, escape="\\"),
                Lead.location_note.ilike(like, escape="\\"),
                contact,
            )
        )
    if wanted.needs_follow_up is not None:
        due = await _needs_follow_up(ctx)
        query = query.where(due if wanted.needs_follow_up else not_(due))
    return query


@dataclass(frozen=True, slots=True)
class LeadName:
    company_name: str
    contact: str | None
    status: str


async def leads_starting(
    ctx: RequestContext, word: str, fuzzy: bool = False
) -> dict[UUID, LeadName]:
    match = close_to if fuzzy else word_start
    named = match(Lead.company_name, word)
    contacts = select(LeadContact.lead_id).where(
        LeadContact.removed_at.is_(None), match(LeadContact.full_name, word)
    )
    first = (
        contacts.with_only_columns(func.min(LeadContact.full_name))
        .where(LeadContact.lead_id == Lead.id)
        .correlate(Lead)
        .scalar_subquery()
    )
    rows = await ctx.db.execute(
        visible_leads(ctx)
        .with_only_columns(
            Lead.id, Lead.company_name, case((named, null()), else_=first), Lead.status
        )
        .where(Lead.status != "won", or_(named, Lead.id.in_(contacts)))
        .order_by(Lead.company_name, Lead.id)
        .limit(MOST_FOUND)
    )
    return {lead: LeadName(name, contact, status) for lead, name, contact, status in rows}


async def leads(ctx: RequestContext, wanted: LeadFilter) -> list[LeadOut]:
    ctx.require("leads.view")
    query = await _matching(ctx, wanted)
    rows = await ctx.db.scalars(paged(query, Lead.created_at, Lead.id, wanted.cursor, wanted.limit))
    return await present_many(ctx, list(rows))


async def export_csv(ctx: RequestContext, wanted: LeadExportFilter) -> str:
    ctx.require("leads.view")
    query = await _matching(ctx, wanted)
    found = list(
        await ctx.db.scalars(
            query.order_by(Lead.created_at.desc(), Lead.id.desc()).limit(EXPORT_LIMIT + 1)
        )
    )
    if len(found) > EXPORT_LIMIT:
        raise Invalid(
            "leads.export_too_large",
            f"That export would hold more than {EXPORT_LIMIT} leads; narrow the filter.",
        )
    rows = await present_many(ctx, found)
    owners = await active_account_emails(ctx, {row.owner_id for row in rows if row.owner_id})
    tz = zone(await staff_zone(ctx))
    priced = "pricing" in ctx.capabilities
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow([*COLUMNS, *(["Expected value"] if priced else [])])
    for row in rows:
        main = row.main_contact
        cells = [
            defuse(row.company_name),
            defuse(row.location_note or ""),
            row.status,
            defuse(owners.get(row.owner_id, "") if row.owner_id else ""),
            defuse((main.full_name or "") if main else ""),
            defuse((main.email or "") if main else ""),
            local_date(row.last_activity_at, tz).isoformat(),
            str(row.days_idle),
            row.next_follow_up_on.isoformat() if row.next_follow_up_on else "",
        ]
        if priced:
            cells.append(f"{row.expected_value:.2f}" if row.expected_value is not None else "")
        writer.writerow(cells)
    return out.getvalue()


async def duplicates(ctx: RequestContext, wanted: DuplicateFilter) -> DuplicatesOut:
    ctx.require("leads.view")
    found: dict[UUID, Lead] = {}
    named: list[DuplicateClientOut] = []
    words = rules.name_words(wanted.company_name or "")
    if wanted.company_name and words:
        like = contains(words[0])
        rows = await ctx.db.scalars(
            visible_leads(ctx)
            .where(Lead.company_name.ilike(like, escape="\\"))
            .order_by(Lead.created_at.desc(), Lead.id.desc())
        )
        typed = wanted.company_name
        found |= {row.id: row for row in rows if rules.same_company(typed, row.company_name)}
        named = [
            DuplicateClientOut(
                id=client.id, code=client.code, name=client.name, active=client.active
            )
            for client in await clients_named(ctx, words[0])
            if rules.same_company(typed, client.name)
        ]
    if wanted.email:
        sharing = await ctx.db.scalars(
            visible_leads(ctx)
            .where(
                select(LeadContact.id)
                .where(
                    LeadContact.lead_id == Lead.id,
                    LeadContact.removed_at.is_(None),
                    func.lower(LeadContact.email) == wanted.email.lower(),
                )
                .correlate(Lead)
                .exists()
            )
            .order_by(Lead.created_at.desc(), Lead.id.desc())
        )
        found |= {row.id: row for row in sharing}
    chosen = sorted(found.values(), key=lambda row: (row.created_at, row.id), reverse=True)
    return DuplicatesOut(
        leads=await present_many(ctx, chosen[:DUPLICATE_LIMIT]), clients=named[:DUPLICATE_LIMIT]
    )


async def pipeline(ctx: RequestContext) -> list[PipelineOut]:
    ctx.require("leads.view")
    counted = visible_leads(ctx).subquery()
    rows = await ctx.db.execute(
        select(counted.c.status, func.count(), func.sum(counted.c.expected_value)).group_by(
            counted.c.status
        )
    )
    held: dict[str, tuple[int, Decimal | None]] = {
        status: (count, value) for status, count, value in rows.tuples()
    }
    priced = "pricing" in ctx.capabilities
    return [
        PipelineOut(
            status=status, count=count, value=(value or Decimal("0.00")) if priced else None
        )
        for status in Status
        for count, value in [held.get(status.value, (0, None))]
    ]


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
    query = select(Lead.owner_id, func.count()).where(await _needs_follow_up(ctx))
    rows = await ctx.db.execute(query.group_by(Lead.owner_id))
    return [FollowUps(owner, count) for owner, count in rows.tuples()]
