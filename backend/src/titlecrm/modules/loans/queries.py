from uuid import UUID

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Forbidden, NotFound
from titlecrm.core.orm import paged
from titlecrm.modules.company import staff_zone
from titlecrm.modules.loans import rules
from titlecrm.modules.loans.loading import (
    annual_ctc,
    find_member,
    live_kinds,
    loan_or_404,
    loan_outs,
    my_member,
    policy,
    recoveries_of,
    schedule_out,
    settings_out,
    settings_row,
)
from titlecrm.modules.loans.models import Loan, LoanEvent
from titlecrm.modules.loans.schemas import (
    EventOut,
    LimitOut,
    LoanDetailOut,
    LoanFilter,
    LoanOut,
    PreviewCreate,
    PreviewOut,
    ProblemItem,
    RecoveryOut,
    SettingsOut,
)

OTHERS = "You can see only your own loans and advances."


async def _target(ctx: RequestContext, wanted: UUID | None) -> UUID:
    mine = await my_member(ctx)
    if wanted is not None and wanted != mine:
        ctx.require("loans.view")
        return wanted
    return mine


async def limit(ctx: RequestContext, kind: rules.Kind, wanted: UUID | None) -> LimitOut:
    ctx.require("loans.request")
    member = await _target(ctx, wanted)
    pay = await annual_ctc(ctx, member)
    found = rules.limit_for(kind, pay, await policy(ctx))
    return LimitOut(
        kind=kind, monthly_pay=found.monthly, limit=found.limit, annual_ctc_known=pay > 0
    )


async def preview(ctx: RequestContext, body: PreviewCreate) -> PreviewOut:
    ctx.require("loans.request")
    member = await _target(ctx, body.staff_member_id)
    pay = await annual_ctc(ctx, member)
    rule = await policy(ctx)
    terms = rules.Terms(body.kind, body.amount, body.emi)
    problems = rules.check_request(terms, pay, await live_kinds(ctx, member), rule)
    found = rules.limit_for(body.kind, pay, rule)
    rows = (
        []
        if problems or rules.months_needed(body.amount, body.emi) > min(rule.max_months, 120)
        else rules.schedule(terms, local_date(ctx.now, zone(await staff_zone(ctx))), [], None, rule)
    )
    return PreviewOut(
        allowed=not problems,
        problems=[ProblemItem(code=p.code, detail=p.detail) for p in problems],
        limit=LimitOut(
            kind=body.kind, monthly_pay=found.monthly, limit=found.limit, annual_ctc_known=pay > 0
        ),
        months=len(rows),
        schedule=schedule_out(rows),
        perquisite_total=sum((r.perquisite for r in rows), rules.ZERO),
    )


async def loans(ctx: RequestContext, wanted: LoanFilter) -> list[LoanOut]:
    ctx.require("loans.request")
    sees_all = "loans.view" in ctx.capabilities or "loans.approve" in ctx.capabilities
    mine = await (find_member(ctx) if sees_all else my_member(ctx))
    query = select(Loan)
    if not sees_all:
        if wanted.staff_member_id not in (None, mine):
            raise Forbidden("loans.not_yours_to_see", OTHERS)
        query = query.where(Loan.staff_member_id == mine)
    elif wanted.staff_member_id is not None:
        query = query.where(Loan.staff_member_id == wanted.staff_member_id)
    if wanted.status is not None:
        query = query.where(Loan.status == wanted.status)
    if wanted.open_only:
        query = query.where(Loan.status.in_(rules.OPEN))
    rows = list(
        await ctx.db.scalars(paged(query, Loan.requested_at, Loan.id, wanted.cursor, wanted.limit))
    )
    return await loan_outs(ctx, rows, "loans.approve" in ctx.capabilities, mine)


async def detail(ctx: RequestContext, loan_id: UUID) -> LoanDetailOut:
    ctx.require("loans.request")
    mine = await my_member(ctx)
    found = await loan_or_404(ctx, loan_id)
    sees_all = "loans.view" in ctx.capabilities or "loans.approve" in ctx.capabilities
    if found.staff_member_id != mine and not sees_all:
        raise NotFound("loans.not_found", "There is no such loan or advance.")
    [shown] = await loan_outs(ctx, [found], "loans.approve" in ctx.capabilities, mine)
    events = await ctx.db.scalars(
        select(LoanEvent).where(LoanEvent.loan_id == found.id).order_by(LoanEvent.occurred_at)
    )
    paid = await recoveries_of(ctx, found.id)
    rows = (
        rules.schedule(
            rules.Terms(found.kind, found.amount, found.emi),
            found.taken_on,
            [(r.period, r.amount) for r in paid],
            found.last_run_period,
            await policy(ctx),
        )
        if found.taken_on is not None and found.status in (*rules.OPEN, rules.Status.CLOSED)
        else []
    )
    return LoanDetailOut(
        loan=shown,
        events=[
            EventOut(action=e.action, at=e.occurred_at, actor_id=e.actor_id, note=e.note)
            for e in events
        ],
        recoveries=[
            RecoveryOut(
                period=r.period, amount=r.amount, run_id=r.run_id, recovered_at=r.recovered_at
            )
            for r in paid
        ],
        schedule=schedule_out(rows),
        perquisite_total=sum((r.perquisite for r in rows), rules.ZERO),
    )


async def settings(ctx: RequestContext) -> SettingsOut:
    ctx.require("loans.request")
    return settings_out(await settings_row(ctx))
