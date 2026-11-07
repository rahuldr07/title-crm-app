from collections import defaultdict
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

from sqlalchemy import Select, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Forbidden, NotFound
from titlecrm.modules.company import staff_zone
from titlecrm.modules.leads import rules
from titlecrm.modules.leads.models import (
    Lead,
    LeadActivity,
    LeadContact,
    LeadConversion,
    LeadSettings,
)
from titlecrm.modules.leads.schemas import ActivityOut, ContactOut, LeadDetail, LeadOut
from titlecrm.modules.permissions import covers, scoped

OWN_ONLY = "At your scope you work only the leads you own."


async def thresholds(ctx: RequestContext) -> rules.Thresholds:
    row = await ctx.db.scalar(select(LeadSettings))
    if row is None:
        return rules.Thresholds()
    return rules.Thresholds(row.stale_warn_days, row.stale_bad_days)


def visible_leads(ctx: RequestContext) -> Select[tuple[Lead]]:
    return select(Lead).where(scoped(ctx, "leads.view", own=Lead.owner_id == ctx.user_id))


def keep_own(ctx: RequestContext, owner_id: UUID | None) -> None:
    if not covers(ctx, "leads.manage", own=owner_id is not None and owner_id == ctx.user_id):
        raise Forbidden("leads.not_yours", OWN_ONLY)


async def lock_lead(ctx: RequestContext, lead_id: UUID) -> Lead:
    found = await ctx.db.scalar(
        visible_leads(ctx)
        .where(Lead.id == lead_id)
        .with_for_update(key_share=True, of=Lead)
        .execution_options(populate_existing=True)
    )
    if found is None:
        raise NotFound("leads.not_found", "There is no such lead.")
    keep_own(ctx, found.owner_id)
    return found


async def last_activity(ctx: RequestContext, ids: list[UUID]) -> dict[UUID, datetime]:
    if not ids:
        return {}
    rows = await ctx.db.execute(
        select(LeadActivity.lead_id, func.max(LeadActivity.occurred_at))
        .where(LeadActivity.lead_id.in_(ids))
        .group_by(LeadActivity.lead_id)
    )
    return dict(rows.tuples().all())


async def contacts_of(ctx: RequestContext, ids: list[UUID]) -> dict[UUID, list[LeadContact]]:
    found: dict[UUID, list[LeadContact]] = defaultdict(list)
    if not ids:
        return found
    rows = await ctx.db.scalars(
        select(LeadContact)
        .where(LeadContact.lead_id.in_(ids), LeadContact.removed_at.is_(None))
        .order_by(LeadContact.is_main.desc(), LeadContact.created_at, LeadContact.id)
    )
    for row in rows:
        found[row.lead_id].append(row)
    return found


async def converted_clients(ctx: RequestContext, ids: list[UUID]) -> dict[UUID, UUID]:
    if not ids:
        return {}
    rows = await ctx.db.execute(
        select(LeadConversion.lead_id, LeadConversion.client_id).where(
            LeadConversion.lead_id.in_(ids)
        )
    )
    return dict(rows.tuples().all())


async def today(ctx: RequestContext) -> date:
    return local_date(ctx.now, zone(await staff_zone(ctx)))


@dataclass(frozen=True, slots=True)
class Facts:
    last: datetime
    contacts: list[LeadContact]
    client_id: UUID | None
    limits: rules.Thresholds
    day: date


def shape(ctx: RequestContext, lead: Lead, facts: Facts) -> LeadOut:
    last, contacts, client_id, limits, day = (
        facts.last,
        facts.contacts,
        facts.client_id,
        facts.limits,
        facts.day,
    )
    priced = "pricing" in ctx.capabilities
    idle = rules.days_idle(last, ctx.now)
    main = contacts[0] if contacts else None
    return LeadOut(
        id=lead.id,
        company_name=lead.company_name,
        location_note=lead.location_note,
        status=lead.status,
        owner_id=lead.owner_id,
        expected_value=lead.expected_value if priced else None,
        next_follow_up_on=lead.next_follow_up_on,
        flagged=lead.flagged,
        lost_reason=lead.lost_reason,
        won_at=lead.won_at,
        client_id=client_id,
        last_activity_at=last,
        days_idle=idle,
        staleness=rules.staleness(lead.status, idle, limits),
        needs_follow_up=rules.needs_follow_up(
            rules.Touch(lead.status, lead.flagged, lead.next_follow_up_on, last),
            day,
            ctx.now,
            limits,
        ),
        main_contact=ContactOut.model_validate(main) if main else None,
        created_at=lead.created_at,
    )


async def present_many(ctx: RequestContext, leads: list[Lead]) -> list[LeadOut]:
    ids = [lead.id for lead in leads]
    limits = await thresholds(ctx)
    last = await last_activity(ctx, ids)
    contacts = await contacts_of(ctx, ids)
    clients = await converted_clients(ctx, ids)
    day = await today(ctx)
    return [
        shape(
            ctx,
            lead,
            Facts(
                last.get(lead.id, lead.created_at),
                contacts.get(lead.id, []),
                clients.get(lead.id),
                limits,
                day,
            ),
        )
        for lead in leads
    ]


async def present_detail(ctx: RequestContext, lead: Lead) -> LeadDetail:
    (base,) = await present_many(ctx, [lead])
    contacts = (await contacts_of(ctx, [lead.id])).get(lead.id, [])
    activities = await ctx.db.scalars(
        select(LeadActivity)
        .where(LeadActivity.lead_id == lead.id)
        .order_by(LeadActivity.occurred_at.desc(), LeadActivity.id.desc())
    )
    return LeadDetail(
        **base.model_dump(),
        notes=lead.notes,
        contacts=[ContactOut.model_validate(c) for c in contacts],
        activities=[ActivityOut.model_validate(a) for a in activities],
    )
