from collections.abc import Collection, Sequence
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ColumnElement, func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.database import advisory_lock, get_or_404
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.core.money import ZERO
from titlecrm.modules.company import staff_zone
from titlecrm.modules.loans import rules
from titlecrm.modules.loans.models import Loan, LoanSettings, Recovery
from titlecrm.modules.loans.schemas import (
    LoanOut,
    ScheduleRowOut,
    SettingsOut,
)
from titlecrm.modules.staff import colleagues, member_of_account, payees

MISSING = "There is no such loan or advance."
NO_RECORD = "Your account has no staff record, so it has no loans."
DEFAULTS = SettingsOut(
    advance_bps_of_monthly=5000,
    loan_bps_of_monthly=20000,
    max_months=24,
    benchmark_bps=900,
    perquisite_exempt_below=Decimal(20000),
    benchmark_note="Confirm the benchmark lending rate and the exempt amount with your CA.",
    saved=False,
)


@dataclass(frozen=True, slots=True)
class Deduction:
    loan_id: UUID
    label: str
    amount: Decimal


async def find_member(ctx: RequestContext) -> UUID | None:
    return await member_of_account(ctx, ctx.user_id) if ctx.user_id else None


async def my_member(ctx: RequestContext) -> UUID:
    found = await find_member(ctx)
    if found is None:
        raise Invalid("loans.no_staff_record", NO_RECORD)
    return found


async def lock_person(ctx: RequestContext, member: UUID) -> None:
    await advisory_lock(ctx, f"loans:{ctx.tenant_id}:{member}")


async def settings_row(ctx: RequestContext) -> LoanSettings | None:
    return await ctx.db.scalar(select(LoanSettings))


def settings_out(row: LoanSettings | None) -> SettingsOut:
    if row is None:
        return DEFAULTS
    return SettingsOut(
        advance_bps_of_monthly=row.advance_bps_of_monthly,
        loan_bps_of_monthly=row.loan_bps_of_monthly,
        max_months=row.max_months,
        benchmark_bps=row.benchmark_bps,
        perquisite_exempt_below=row.perquisite_exempt_below,
        benchmark_note=row.benchmark_note,
        saved=True,
    )


async def policy(ctx: RequestContext) -> rules.Policy:
    shown = settings_out(await settings_row(ctx))
    return rules.Policy(
        shown.advance_bps_of_monthly,
        shown.loan_bps_of_monthly,
        shown.max_months,
        shown.benchmark_bps,
        shown.perquisite_exempt_below,
    )


async def annual_ctc(ctx: RequestContext, member: UUID) -> Decimal:
    found = await payees(ctx, [member])
    if not found:
        raise NotFound("loans.person_not_found", "There is no such person here.")
    return found[0].annual_ctc


async def loan_or_404(ctx: RequestContext, loan_id: UUID, lock: bool = False) -> Loan:
    return await get_or_404(ctx, Loan, loan_id, NotFound("loans.not_found", MISSING), lock=lock)


async def recovered_totals(ctx: RequestContext, ids: Sequence[UUID]) -> dict[UUID, Decimal]:
    if not ids:
        return {}
    rows = await ctx.db.execute(
        select(Recovery.loan_id, func.sum(Recovery.amount))
        .where(Recovery.loan_id.in_(ids))
        .group_by(Recovery.loan_id)
    )
    return dict(rows.tuples().all())


async def open_loans(
    ctx: RequestContext,
    members: Collection[UUID],
    *where: ColumnElement[bool],
    lock: bool = False,
) -> list[tuple[Loan, Decimal]]:
    if not members:
        return []
    query = select(Loan).where(Loan.staff_member_id.in_(list(members)), *where).order_by(Loan.id)
    rows = list(await ctx.db.scalars(query.with_for_update() if lock else query))
    totals = await recovered_totals(ctx, [r.id for r in rows])
    return [(r, totals.get(r.id, ZERO)) for r in rows]


async def last_periods(ctx: RequestContext, ids: Sequence[UUID]) -> dict[UUID, str]:
    if not ids:
        return {}
    rows = await ctx.db.execute(
        select(Recovery.loan_id, func.max(Recovery.period))
        .where(Recovery.loan_id.in_(ids))
        .group_by(Recovery.loan_id)
    )
    return dict(rows.tuples().all())


async def recoveries_of(ctx: RequestContext, loan_id: UUID) -> list[Recovery]:
    rows = await ctx.db.scalars(
        select(Recovery).where(Recovery.loan_id == loan_id).order_by(Recovery.period)
    )
    return list(rows)


async def live_kinds(ctx: RequestContext, member: UUID) -> list[rules.Kind]:
    rows = await ctx.db.scalars(
        select(Loan.kind).where(Loan.staff_member_id == member, Loan.status.in_(rules.LIVE))
    )
    return list(rows)


async def loan_outs(
    ctx: RequestContext, rows: Sequence[Loan], can_decide: bool, mine: UUID | None
) -> list[LoanOut]:
    totals = await recovered_totals(ctx, [r.id for r in rows])
    lasts = await last_periods(ctx, [r.id for r in rows])
    today = local_date(ctx.now, zone(await staff_zone(ctx)))
    names = {c.id: c.full_name for c in await colleagues(ctx, {r.staff_member_id for r in rows})}
    return [
        LoanOut(
            id=r.id,
            staff_member_id=r.staff_member_id,
            staff_name=names.get(r.staff_member_id, ""),
            kind=r.kind,
            amount=r.amount,
            emi=r.emi,
            recovered=totals.get(r.id, ZERO),
            outstanding=rules.outstanding(r.amount, totals.get(r.id, ZERO)),
            status=r.status,
            note=r.note,
            requested_at=r.requested_at,
            decided_at=r.decided_at,
            decided_by_id=r.decided_by_id,
            decision_note=r.decision_note,
            taken_on=r.taken_on,
            next_period=rules.next_due(
                r.status,
                r.taken_on,
                [p for p in (lasts.get(r.id), r.last_run_period) if p],
                rules.outstanding(r.amount, totals.get(r.id, ZERO)),
                today,
            ),
            can_decide=can_decide
            and r.status is rules.Status.REQUESTED
            and r.staff_member_id != mine,
        )
        for r in rows
    ]


def schedule_out(rows: Sequence[rules.Row]) -> list[ScheduleRowOut]:
    return [
        ScheduleRowOut(
            seq=r.seq,
            period=r.period,
            amount=r.amount,
            paid=r.paid,
            opening_balance=r.opening,
            perquisite=r.perquisite,
        )
        for r in rows
    ]
