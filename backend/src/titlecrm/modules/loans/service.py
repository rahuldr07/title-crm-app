from collections.abc import Collection
from decimal import Decimal
from uuid import UUID

from sqlalchemy import or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Conflict, Forbidden, NotFound, refused
from titlecrm.modules.company import staff_zone
from titlecrm.modules.loans import rules
from titlecrm.modules.loans.loading import (
    Deduction,
    annual_ctc,
    live_kinds,
    loan_or_404,
    loan_outs,
    lock_person,
    my_member,
    policy,
    recovered_totals,
    settings_out,
    settings_row,
)
from titlecrm.modules.loans.models import Loan, LoanEvent, LoanSettings, Recovery
from titlecrm.modules.loans.schemas import (
    LoanOut,
    MoveCreate,
    RequestCreate,
    SettingsOut,
    SettingsUpdate,
)
from titlecrm.modules.staff import account_of_member, member_of_account

OTHERS = "You can ask for a loan or advance only for yourself."
OPEN_INDEX = "uq_loans_open_kind"


def _constraint(error: IntegrityError) -> str | None:
    return getattr(getattr(error.orig, "diag", None), "constraint_name", None)


async def _event(
    ctx: RequestContext, loan: UUID, action: rules.Action, note: str | None = None
) -> None:
    ctx.db.add(
        LoanEvent(
            tenant_id=ctx.tenant_id,
            loan_id=loan,
            action=action,
            actor_id=ctx.user_id,
            note=note,
            occurred_at=ctx.now,
        )
    )
    await ctx.db.flush()


async def create_request(ctx: RequestContext, body: RequestCreate) -> LoanOut:
    ctx.require("loans.request")
    await ctx.set_command("loans.create_request")
    mine = await my_member(ctx)
    if body.staff_member_id is not None and body.staff_member_id != mine:
        raise Forbidden("loans.not_yours", OTHERS)
    await lock_person(ctx, mine)
    problems = rules.check_request(
        rules.Terms(body.kind, body.amount, body.emi),
        await annual_ctc(ctx, mine),
        await live_kinds(ctx, mine),
        await policy(ctx),
    )
    if problems:
        raise refused(problems[0])
    made = Loan(
        tenant_id=ctx.tenant_id,
        staff_member_id=mine,
        kind=body.kind,
        amount=body.amount,
        emi=body.emi,
        note=body.note,
        status=rules.Status.REQUESTED,
        requested_at=ctx.now,
        requested_by_id=ctx.user_id,
    )
    nested = await ctx.db.begin_nested()
    try:
        ctx.db.add(made)
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        if _constraint(error) != OPEN_INDEX:
            raise
        raise Conflict("loans.already_open", "One of each kind at a time.") from error
    await nested.commit()
    await _event(ctx, made.id, rules.Action.REQUESTED)
    [shown] = await loan_outs(ctx, [made], "loans.approve" in ctx.capabilities, mine)
    return shown


async def move_loan(ctx: RequestContext, loan_id: UUID, body: MoveCreate) -> None:
    ctx.require("loans.approve")
    await _move(ctx, loan_id, body)


async def withdraw_loan(ctx: RequestContext, loan_id: UUID, body: MoveCreate) -> None:
    ctx.require("loans.request")
    await _move(ctx, loan_id, body)


async def _move(ctx: RequestContext, loan_id: UUID, body: MoveCreate) -> None:
    deciding = body.move in (rules.Move.APPROVE, rules.Move.REJECT)
    guarded = body.move is not rules.Move.CANCEL
    await ctx.set_command("loans.move_loan")
    found = await loan_or_404(ctx, loan_id, lock=True)
    if body.move is rules.Move.CANCEL and found.staff_member_id != await my_member(ctx):
        raise NotFound("loans.not_found", "There is no such loan or advance.")
    problem = rules.check_move(body.move, found.status, found.kind)
    if problem is not None:
        raise refused(problem)
    if guarded:
        parties = [found.staff_member_id]
        account = await account_of_member(ctx, found.staff_member_id)
        if account is not None:
            parties.append(account)
        own = rules.check_decider(body.move, ctx.user_id or UUID(int=0), parties)
        if own is None and ctx.user_id is not None:
            own = rules.check_decider(
                body.move, await member_of_account(ctx, ctx.user_id) or UUID(int=0), parties
            )
        if own is not None:
            raise refused(own)
    _, end, action = rules.MOVES[body.move]
    if body.move is rules.Move.APPROVE:
        tz = zone(await staff_zone(ctx))
        found.taken_on = local_date(ctx.now, tz)
    found.status = end
    if deciding:
        found.decided_at = ctx.now
        found.decided_by_id = ctx.user_id
        found.decision_note = body.note
    await ctx.db.flush()
    await _event(ctx, found.id, action, body.note)


async def change_settings(ctx: RequestContext, body: SettingsUpdate) -> SettingsOut:
    ctx.require("loans.manage")
    await ctx.set_command("loans.change_settings")
    row = await settings_row(ctx)
    values = {
        "advance_bps_of_monthly": body.advance_bps_of_monthly,
        "loan_bps_of_monthly": body.loan_bps_of_monthly,
        "max_months": body.max_months,
        "benchmark_bps": body.benchmark_bps,
        "perquisite_exempt_below": body.perquisite_exempt_below,
        "benchmark_note": body.benchmark_note,
    }
    if row is None:
        row = LoanSettings(tenant_id=ctx.tenant_id, **values)
        ctx.db.add(row)
    else:
        for name, value in values.items():
            setattr(row, name, value)
    await ctx.db.flush()
    return settings_out(row)


async def deductions_for(
    ctx: RequestContext, period: str, members: Collection[UUID]
) -> dict[UUID, list[Deduction]]:
    found: dict[UUID, list[Deduction]] = {}
    if not members:
        return found
    ids = list(members)
    made = await ctx.db.execute(
        select(Recovery.loan_id, Recovery.staff_member_id, Recovery.amount, Loan.kind)
        .join(Loan, Loan.id == Recovery.loan_id)
        .where(Recovery.period == period, Recovery.staff_member_id.in_(ids))
    )
    settled: set[UUID] = set()
    for loan_id, member, amount, kind in made:
        settled.add(loan_id)
        found.setdefault(member, []).append(Deduction(loan_id, _label_of(kind), amount))
    open_ = await ctx.db.scalars(
        select(Loan).where(Loan.staff_member_id.in_(ids), Loan.status == rules.Status.ACTIVE)
    )
    rows = [r for r in open_ if r.id not in settled and r.taken_on is not None]
    totals = await recovered_totals(ctx, [r.id for r in rows])
    for loan in rows:
        if loan.taken_on is None or not rules.is_due(loan.taken_on, period):
            continue
        amount = rules.due_amount(loan.emi, loan.amount, totals.get(loan.id, Decimal(0)))
        if amount > 0:
            found.setdefault(loan.staff_member_id, []).append(
                Deduction(loan.id, _label_of(loan.kind), amount)
            )
    return found


def _label_of(kind: rules.Kind) -> str:
    return "Loan instalment" if kind is rules.Kind.LOAN else "Salary advance recovery"


async def _lock_open(ctx: RequestContext, members: Collection[UUID]) -> None:
    if not members:
        return
    await ctx.db.execute(
        select(Loan.id)
        .where(Loan.staff_member_id.in_(list(members)), Loan.status.in_(rules.OPEN))
        .order_by(Loan.id)
        .with_for_update()
    )


async def open_balance(
    ctx: RequestContext, member: UUID, lock: bool = False
) -> dict[UUID, tuple[str, Decimal]]:
    if lock:
        await _lock_open(ctx, [member])
    rows = list(
        await ctx.db.scalars(
            select(Loan).where(Loan.staff_member_id == member, Loan.status.in_(rules.OPEN))
        )
    )
    totals = await recovered_totals(ctx, [r.id for r in rows])
    found: dict[UUID, tuple[str, Decimal]] = {}
    for loan in rows:
        left = rules.outstanding(loan.amount, totals.get(loan.id, Decimal(0)))
        if left > 0:
            found[loan.id] = (_label_of(loan.kind), left)
    return found


async def close_with_settlement(
    ctx: RequestContext, member: UUID, period: str, run_id: UUID | None
) -> int:
    closed = 0
    for loan_id, (_, left) in (await open_balance(ctx, member, lock=True)).items():
        taken = set(
            await ctx.db.scalars(select(Recovery.period).where(Recovery.loan_id == loan_id))
        )
        booked = period
        while booked in taken:
            booked = rules.next_period(booked)
        await ctx.db.execute(
            insert(Recovery)
            .values(
                tenant_id=ctx.tenant_id,
                loan_id=loan_id,
                staff_member_id=member,
                period=booked,
                amount=left,
                run_id=run_id,
                recovered_at=ctx.now,
            )
            .on_conflict_do_nothing(index_elements=["tenant_id", "loan_id", "period"])
        )
        loan = await loan_or_404(ctx, loan_id, lock=True)
        total = (await recovered_totals(ctx, [loan_id])).get(loan_id, Decimal(0))
        if total >= loan.amount:
            loan.status = rules.Status.CLOSED
            loan.closed_at = ctx.now
            await ctx.db.flush()
            await _event(ctx, loan.id, rules.Action.CLOSED, "Recovered in full and final")
            closed += 1
    return closed


async def record_recoveries(
    ctx: RequestContext, period: str, run_id: UUID, members: Collection[UUID]
) -> int:
    await _lock_open(ctx, members)
    await ctx.db.execute(
        update(Loan)
        .where(
            Loan.staff_member_id.in_(list(members)),
            Loan.status.in_(rules.OPEN),
            or_(Loan.last_run_period.is_(None), Loan.last_run_period < period),
        )
        .values(last_run_period=period)
    )
    wanted = await deductions_for(ctx, period, members)
    taken = 0
    for member, items in wanted.items():
        for item in items:
            loan = await loan_or_404(ctx, item.loan_id, lock=True)
            already = (await recovered_totals(ctx, [loan.id])).get(loan.id, Decimal(0))
            amount = min(item.amount, rules.outstanding(loan.amount, already))
            if amount <= 0:
                continue
            done = await ctx.db.execute(
                insert(Recovery)
                .values(
                    tenant_id=ctx.tenant_id,
                    loan_id=item.loan_id,
                    staff_member_id=member,
                    period=period,
                    amount=amount,
                    run_id=run_id,
                    recovered_at=ctx.now,
                )
                .on_conflict_do_nothing(index_elements=["tenant_id", "loan_id", "period"])
                .returning(Recovery.id)
            )
            if done.scalar_one_or_none() is None:
                continue
            taken += 1
            total = (await recovered_totals(ctx, [loan.id])).get(loan.id, Decimal(0))
            if total >= loan.amount and loan.status is not rules.Status.CLOSED:
                loan.status = rules.Status.CLOSED
                loan.closed_at = ctx.now
                await ctx.db.flush()
                await _event(ctx, loan.id, rules.Action.CLOSED, "Fully repaid")
    return taken


async def perquisites_for(
    ctx: RequestContext, period: str, members: Collection[UUID]
) -> dict[UUID, Decimal]:
    found: dict[UUID, Decimal] = {}
    if not members:
        return found
    rows = list(
        await ctx.db.scalars(
            select(Loan).where(
                Loan.staff_member_id.in_(list(members)),
                Loan.status.in_(rules.OPEN),
                Loan.kind == rules.Kind.LOAN,
            )
        )
    )
    totals = await recovered_totals(ctx, [r.id for r in rows])
    rule = await policy(ctx)
    for loan in rows:
        if loan.taken_on is None or rules.period_of(loan.taken_on) > period:
            continue
        opening = rules.outstanding(loan.amount, totals.get(loan.id, Decimal(0)))
        value = rules.monthly_perquisite(loan.kind, loan.amount, opening, rule)
        if value > 0:
            found[loan.staff_member_id] = found.get(loan.staff_member_id, Decimal(0)) + value
    return found
