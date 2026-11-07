from decimal import Decimal
from uuid import UUID, uuid7

from sqlalchemy import delete, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Forbidden, Invalid, NotFound, refused
from titlecrm.core.jobs import defer
from titlecrm.modules.loans import close_with_settlement, record_recoveries
from titlecrm.modules.payroll import loading, settling
from titlecrm.modules.payroll.loading import (
    month_start,
    must_be_draft,
    plan_scene,
    run_by_month,
    run_or_404,
)
from titlecrm.modules.payroll.models import (
    Adjustment,
    AdjustmentKind,
    Claim,
    Declaration,
    Payslip,
    Rate,
    Run,
    Settings,
    Settlement,
    SettlementStatus,
    Structure,
)
from titlecrm.modules.payroll.presenting import (
    claim_outs,
    payslip_values,
    rate_out,
    run_out,
    settings_out,
    settlement_out,
    settlement_row,
    structure_out,
)
from titlecrm.modules.payroll.rules import claims, runs, views
from titlecrm.modules.payroll.rules import rates as rate_rules
from titlecrm.modules.payroll.rules.runs import RunStatus
from titlecrm.modules.payroll.schemas import (
    AdjustmentCreate,
    AdjustmentOut,
    ClaimCreate,
    ClaimDecisionCreate,
    ClaimOut,
    DeclarationOut,
    DeclarationSet,
    RateCreate,
    RateOut,
    RateUpdate,
    RunCreate,
    RunOut,
    SettingsOut,
    SettingsUpdate,
    SettlementCreate,
    SettlementOut,
    SettlementPay,
    StructureOut,
    StructureSet,
)
from titlecrm.modules.staff import account_of_member, member_of_account, payees

RENDER = "payroll.render_payslip"
RATE_INDEX = "uq_payroll_rates_tenant_id_kind_state_name_effective_on"
SETTINGS_INDEX = "uq_payroll_settings_tenant_id"
RUN_INDEX = "uq_payroll_runs_tenant_id_period_month"


def _constraint(error: IntegrityError) -> str | None:
    return getattr(getattr(error.orig, "diag", None), "constraint_name", None)


ZERO = Decimal(0)


async def create_rate(ctx: RequestContext, body: RateCreate) -> RateOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.create_rate")
    bad = rate_rules.validate(body.kind, body.state_name, body.settings)
    if bad is not None:
        raise refused(bad)
    made = Rate(
        tenant_id=ctx.tenant_id,
        kind=body.kind,
        state_name=body.state_name,
        effective_on=body.effective_on,
        settings=body.settings,
        source_note=body.source_note,
        edited_by_id=ctx.user_id,
    )
    nested = await ctx.db.begin_nested()
    ctx.db.add(made)
    try:
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        if _constraint(error) != RATE_INDEX:
            raise
        raise Conflict(
            "payroll.rate_exists", "That table already has a row starting on that date."
        ) from error
    await nested.commit()
    return rate_out(made)


async def change_rate(ctx: RequestContext, rate_id: UUID, body: RateUpdate) -> RateOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.change_rate")
    found = await ctx.db.get(Rate, rate_id)
    if found is None:
        raise NotFound("payroll.rate_not_found", "There is no such rate.")
    if await loading.rate_in_use(ctx, found):
        raise Conflict(
            "payroll.rate_in_use",
            "An approved pay run used this row, so it cannot change. Add a new row instead.",
        )
    settings = body.settings if body.settings is not None else found.settings
    bad = rate_rules.validate(found.kind, found.state_name, settings)
    if bad is not None:
        raise refused(bad)
    found.settings = settings
    if body.source_note is not None:
        found.source_note = body.source_note
    found.confirm_with_ca = True
    found.confirmed_at = None
    found.confirmed_by_id = None
    found.edited_by_id = ctx.user_id
    await ctx.db.flush()
    return rate_out(found)


async def confirm_rate(ctx: RequestContext, rate_id: UUID) -> RateOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.confirm_rate")
    found = await ctx.db.get(Rate, rate_id)
    if found is None:
        raise NotFound("payroll.rate_not_found", "There is no such rate.")
    if found.edited_by_id is not None and found.edited_by_id == ctx.user_id:
        raise Forbidden(
            "payroll.rate_own_edit",
            "You were the last to edit this rate, so someone else has to confirm it.",
        )
    found.confirm_with_ca = False
    found.confirmed_at = ctx.now
    found.confirmed_by_id = ctx.user_id
    await ctx.db.flush()
    return rate_out(found)


async def set_structure(ctx: RequestContext, body: StructureSet) -> StructureOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.set_structure")
    if body.staff_member_id is not None and not await payees(ctx, [body.staff_member_id]):
        raise NotFound("payroll.person_not_found", "There is no such person here.")
    values = {
        "basic_bps": body.basic_bps,
        "hra_bps_of_basic": body.hra_bps_of_basic,
        "gratuity_bps_of_basic": body.gratuity_bps_of_basic,
        "pf_on_full_basic": body.pf_on_full_basic,
        "salary_credit_day": body.salary_credit_day,
    }
    result = await ctx.db.execute(
        insert(Structure)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=body.staff_member_id,
            effective_on=body.effective_on,
            **values,
        )
        .on_conflict_do_update(
            index_elements=["tenant_id", "staff_member_id", "effective_on"], set_=values
        )
        .returning(Structure.id)
    )
    made = await ctx.db.get(Structure, result.scalar_one(), populate_existing=True)
    if made is None:
        raise NotFound("payroll.structure_not_found", "That structure could not be saved.")
    return structure_out(made)


async def change_settings(ctx: RequestContext, body: SettingsUpdate) -> SettingsOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.change_settings")
    values = body.model_dump(exclude={"version"})
    stale = Conflict(
        "payroll.settings_stale",
        "Someone else changed the pay settings. Reload them and try again.",
    )
    if body.version == 0:
        made = Settings(tenant_id=ctx.tenant_id, version=1, **values)
        nested = await ctx.db.begin_nested()
        ctx.db.add(made)
        try:
            await ctx.db.flush()
        except IntegrityError as error:
            await nested.rollback()
            if _constraint(error) != SETTINGS_INDEX:
                raise
            raise stale from error
        await nested.commit()
        return settings_out(made, made.state)
    result = await ctx.db.execute(
        update(Settings)
        .where(Settings.version == body.version)
        .values(version=body.version + 1, **values)
    )
    if getattr(result, "rowcount", 0) != 1:
        raise stale
    ctx.db.expire_all()
    row = await loading.settings_row(ctx)
    return settings_out(row, body.state)


async def set_declaration(ctx: RequestContext, body: DeclarationSet) -> DeclarationOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.set_declaration")
    if not await payees(ctx, [body.staff_member_id]):
        raise NotFound("payroll.person_not_found", "There is no such person here.")
    await ctx.db.execute(
        insert(Declaration)
        .values(
            id=uuid7(),
            tenant_id=ctx.tenant_id,
            staff_member_id=body.staff_member_id,
            financial_year=body.financial_year,
            amount=body.amount,
        )
        .on_conflict_do_update(
            index_elements=["tenant_id", "staff_member_id", "financial_year"],
            set_={"amount": body.amount},
        )
    )
    return DeclarationOut(
        staff_member_id=body.staff_member_id,
        financial_year=body.financial_year,
        amount=body.amount,
    )


async def create_run(ctx: RequestContext, body: RunCreate) -> RunOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.create_run")
    month = month_start(body.month)
    refusal = runs.check_month(month, await loading.today_in_staff_zone(ctx))
    if refusal is not None:
        raise refused(refusal)
    exists = Conflict("payroll.run_exists", "There is already a pay run for that month.")
    if await run_by_month(ctx, month) is not None:
        raise exists
    made = Run(
        tenant_id=ctx.tenant_id,
        period_month=body.month,
        status=RunStatus.DRAFT,
        created_by_id=ctx.user_id,
    )
    nested = await ctx.db.begin_nested()
    ctx.db.add(made)
    try:
        await ctx.db.flush()
    except IntegrityError as error:
        await nested.rollback()
        if _constraint(error) != RUN_INDEX:
            raise
        raise exists from error
    await nested.commit()
    return run_out(made)


async def add_adjustment(
    ctx: RequestContext, run_id: UUID, body: AdjustmentCreate
) -> AdjustmentOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.add_adjustment")
    run = await run_or_404(ctx, run_id, lock=True)
    must_be_draft(run)
    if not await payees(ctx, [body.staff_member_id]):
        raise NotFound("payroll.person_not_found", "There is no such person here.")
    held = await loading.extras_of(ctx, run.period_month, body.staff_member_id)
    too_large = runs.check_extras(held, body.amount)
    if too_large is not None:
        raise refused(too_large)
    made = Adjustment(
        tenant_id=ctx.tenant_id,
        run_id=run.id,
        staff_member_id=body.staff_member_id,
        kind=AdjustmentKind(body.kind),
        label=body.label,
        amount=body.amount,
        created_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return AdjustmentOut(
        id=made.id,
        staff_member_id=made.staff_member_id,
        kind=made.kind.value,
        label=made.label,
        amount=made.amount,
    )


async def remove_adjustment(ctx: RequestContext, run_id: UUID, adjustment_id: UUID) -> None:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.remove_adjustment")
    run = await run_or_404(ctx, run_id, lock=True)
    must_be_draft(run)
    result = await ctx.db.execute(
        delete(Adjustment).where(Adjustment.id == adjustment_id, Adjustment.run_id == run.id)
    )
    if getattr(result, "rowcount", 0) != 1:
        raise NotFound("payroll.adjustment_not_found", "There is no such adjustment.")


async def delete_run(ctx: RequestContext, run_id: UUID) -> None:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.delete_run")
    run = await run_or_404(ctx, run_id, lock=True)
    must_be_draft(run)
    await ctx.db.execute(delete(Adjustment).where(Adjustment.run_id == run.id))
    await ctx.db.delete(run)


async def approve_run(ctx: RequestContext, run_id: UUID) -> RunOut:
    ctx.require("payroll.approve")
    ctx.require_step_up()
    await ctx.set_command("payroll.approve_run")
    run = await run_or_404(ctx, run_id, lock=True)
    moved = runs.check_move(run.status, RunStatus.APPROVED)
    if moved is not None:
        raise refused(moved)
    month = month_start(run.period_month)
    scene = await loading.load_scene(ctx, month)
    empty = runs.check_nonempty(len(scene.people))
    if empty is not None:
        raise refused(empty)
    plan = plan_scene(scene)
    waiting = await loading.unconfirmed_sources(ctx, plan.rates)
    if waiting:
        raise Conflict(
            "payroll.rates_unconfirmed",
            f"Confirm these rates with the CA before approving: {', '.join(waiting)}.",
        )
    own = runs.check_approver(
        ctx.user_id or UUID(int=0),
        await member_of_account(ctx, ctx.user_id) if ctx.user_id else None,
        await loading.paid_extras_for(ctx, run),
        await loading.workers_of(ctx, run),
    )
    if own is not None:
        raise refused(own)
    made: list[UUID] = []
    for item in plan.people:
        slip_id, values = payslip_values(ctx, run, item)
        made.append(slip_id)
        await ctx.db.execute(insert(Payslip).values(**values))
    totals = views.totals_record(plan.totals)
    await record_recoveries(ctx, run.period_month, run.id, [p.payee.id for p in plan.people])
    run.status = RunStatus.APPROVED
    run.approved_at = ctx.now
    run.approved_by_id = ctx.user_id
    run.rate_sources = {"rates": loading.sources_record(plan.rates, scene.rows)}
    run.settings_used = loading.settings_record(scene.settings)
    run.totals = totals
    run.payslip_count = len(made)
    await ctx.db.flush()
    for slip_id in made:
        await defer(ctx, RENDER, queueing_lock=f"{RENDER}:{slip_id}", payslip_id=slip_id)
    return run_out(run)


async def publish_run(ctx: RequestContext, run_id: UUID) -> RunOut:
    ctx.require("payroll.publish")
    ctx.require_step_up()
    await ctx.set_command("payroll.publish_run")
    run = await run_or_404(ctx, run_id, lock=True)
    moved = runs.check_move(run.status, RunStatus.PUBLISHED)
    if moved is not None:
        raise refused(moved)
    held = await loading.document_states(ctx, run)
    pending = runs.check_documents(held)
    if pending is not None:
        raise refused(pending)
    run.status = RunStatus.PUBLISHED
    run.published_at = ctx.now
    run.published_by_id = ctx.user_id
    await ctx.db.flush()
    return run_out(run, documents_ready=len(held))


async def create_settlement(ctx: RequestContext, body: SettlementCreate) -> SettlementOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.create_settlement")
    if await ctx.db.scalar(
        select(Settlement.id).where(Settlement.staff_member_id == body.staff_member_id)
    ):
        raise Conflict("payroll.settlement_exists", "This person already has a settlement.")
    done, inputs, in_run, extra = await settling.build_settlement(ctx, body)
    made = Settlement(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        staff_member_id=body.staff_member_id,
        last_working_on=body.last_working_on,
        status=SettlementStatus.DRAFT,
        inputs=inputs,
        lines=settling.lines_record(done),
        outputs=settling.settlement_outputs(done, in_run),
        net_amount=done.net,
        created_by_id=ctx.user_id,
        created_at=ctx.now,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    return settlement_out(made, extra["name"])


async def discard_settlement(ctx: RequestContext, settlement_id: UUID) -> None:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.discard_settlement")
    found = await settlement_row(ctx, settlement_id)
    if found.status is not SettlementStatus.DRAFT:
        raise Conflict("payroll.settlement_state", "Only a draft settlement can be discarded.")
    month_run = await run_by_month(ctx, month_start(loading.month_key(found.last_working_on)))
    if (
        month_run is not None
        and month_run.status is not RunStatus.DRAFT
        and not found.outputs.get("salary_paid_in_run", False)
    ):
        raise Conflict(
            "payroll.settlement_needed",
            "That month's pay run was approved without this person, so this settlement carries"
            " their salary and cannot be discarded.",
        )
    await ctx.db.delete(found)


async def approve_settlement(ctx: RequestContext, settlement_id: UUID) -> None:
    ctx.require("payroll.approve")
    ctx.require_step_up()
    await ctx.set_command("payroll.approve_settlement")
    member = await ctx.db.scalar(
        select(Settlement.staff_member_id).where(Settlement.id == settlement_id)
    )
    if member is not None:
        await loading.hold_settling(ctx, member)
    found = await settlement_row(ctx, settlement_id)
    if found.status is not SettlementStatus.DRAFT:
        raise Conflict(
            "payroll.settlement_state",
            f"This settlement is {found.status.value}; only a draft can be approved.",
        )
    own = runs.check_approver(
        ctx.user_id or UUID(int=0),
        await member_of_account(ctx, ctx.user_id) if ctx.user_id else None,
        [found.staff_member_id],
    )
    if own is not None:
        raise refused(own)
    again = await settling.build_settlement(ctx, settling.body_of(found), for_update=True)
    if again[0].net != found.net_amount or again[2] != found.outputs.get("salary_paid_in_run"):
        raise Conflict(
            "payroll.settlement_stale",
            "Pay, leave or loans changed since this settlement was drafted. Discard it and"
            " draft it again.",
        )
    await close_with_settlement(
        ctx, found.staff_member_id, loading.month_key(found.last_working_on), None
    )
    found.status = SettlementStatus.APPROVED
    found.approved_at = ctx.now
    found.approved_by_id = ctx.user_id
    await ctx.db.flush()


async def pay_settlement(ctx: RequestContext, settlement_id: UUID, body: SettlementPay) -> None:
    ctx.require("payroll.approve")
    ctx.require_step_up()
    await ctx.set_command("payroll.pay_settlement")
    found = await settlement_row(ctx, settlement_id)
    if found.status is not SettlementStatus.APPROVED:
        raise Conflict(
            "payroll.settlement_state",
            f"This settlement is {found.status.value}; only an approved one can be paid.",
        )
    own = runs.check_approver(
        ctx.user_id or UUID(int=0),
        await member_of_account(ctx, ctx.user_id) if ctx.user_id else None,
        [found.staff_member_id],
    )
    if own is not None:
        raise refused(own)
    found.status = SettlementStatus.PAID
    found.paid_on = body.paid_on
    found.paid_by_id = ctx.user_id
    await ctx.db.flush()


async def _deciders(ctx: RequestContext) -> list[UUID]:
    if ctx.user_id is None:
        return []
    member = await member_of_account(ctx, ctx.user_id)
    return [ctx.user_id, *([member] if member else [])]


async def file_claim(ctx: RequestContext, body: ClaimCreate) -> ClaimOut:
    ctx.require("payslips.own")
    await ctx.set_command("payroll.file_claim")
    mine = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    if mine is None:
        raise Invalid(
            "payroll.no_staff_record", "Your account has no staff record, so it cannot claim."
        )
    month = claims.claim_month(
        await loading.today_in_staff_zone(ctx), await loading.run_states(ctx)
    )
    made = Claim(
        tenant_id=ctx.tenant_id,
        staff_member_id=mine,
        period_month=month,
        label=body.label,
        amount=body.amount,
        status=claims.ClaimStatus.WAITING,
        filed_at=ctx.now,
        filed_by_id=ctx.user_id,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    [shown] = await claim_outs(ctx, [made], [])
    return shown


async def decide_claim(ctx: RequestContext, claim_id: UUID, body: ClaimDecisionCreate) -> ClaimOut:
    ctx.require("payroll.manage")
    await ctx.set_command("payroll.decide_claim", body.note)
    found = await ctx.db.scalar(select(Claim).where(Claim.id == claim_id).with_for_update())
    if found is None:
        raise NotFound("payroll.claim_not_found", "There is no such claim.")
    run = await ctx.db.scalar(
        select(Run).where(Run.period_month == found.period_month).with_for_update()
    )
    account = await account_of_member(ctx, found.staff_member_id)
    deciders = await _deciders(ctx)
    problem = claims.check_decide(
        deciders,
        [found.staff_member_id, *([account] if account else [])],
        found.status,
        run.status if run else None,
        found.period_month,
    )
    if problem is None and body.decision is claims.ClaimDecision.APPROVED:
        settled = await loading.settled_from(ctx, found.staff_member_id)
        problem = claims.check_payable(found.period_month, settled)
    if problem is None and body.decision is claims.ClaimDecision.APPROVED:
        held = await loading.extras_of(ctx, found.period_month, found.staff_member_id)
        problem = runs.check_extras(held, found.amount)
    if problem is not None:
        raise refused(problem)
    found.status = claims.ClaimStatus(body.decision.value)
    found.decided_at = ctx.now
    found.decided_by_id = ctx.user_id
    found.decision_note = body.note
    await ctx.db.flush()
    [shown] = await claim_outs(ctx, [found], deciders)
    return shown
