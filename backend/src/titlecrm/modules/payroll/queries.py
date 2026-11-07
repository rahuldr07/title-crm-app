from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound, refused
from titlecrm.core.orm import paged
from titlecrm.core.schemas import Page
from titlecrm.modules.payroll import loading, settling
from titlecrm.modules.payroll.loading import (
    month_key,
    month_start,
    plan_scene,
    run_frames,
    run_or_404,
)
from titlecrm.modules.payroll.models import (
    Adjustment,
    Claim,
    Declaration,
    Document,
    Payslip,
    Rate,
    Run,
    Settlement,
    Structure,
)
from titlecrm.modules.payroll.presenting import (
    bank_flags,
    checks_of,
    claim_outs,
    due_date,
    payslip_view,
    rate_out,
    rate_rows_for,
    run_out,
    settings_out,
    settlement_out,
    slip_frames,
    structure_out,
    summary_of,
    totals_out,
)
from titlecrm.modules.payroll.rules import files, pay, views
from titlecrm.modules.payroll.rules import rates as rate_rules
from titlecrm.modules.payroll.rules.runs import RunStatus
from titlecrm.modules.payroll.schemas import (
    AdjustmentOut,
    ClaimFilter,
    ClaimOut,
    CostOut,
    DeclarationFilter,
    DeclarationOut,
    LineOut,
    MyPayslipOut,
    PayslipOut,
    PreviewPersonOut,
    RateOut,
    RegisterOut,
    RegisterRowOut,
    RemitOut,
    RunDetailOut,
    RunFilter,
    RunOut,
    SettingsOut,
    SettingsPreviewCreate,
    SettingsPreviewOut,
    SettlementCreate,
    SettlementOut,
    SlipSummaryOut,
    StructureOut,
)
from titlecrm.modules.staff import member_of_account, payees

ZERO = Decimal(0)
OTHERS = "You can see only your own payslips."
DRAFT_NOTE = "These figures are live and change until the run is approved."


async def rates(ctx: RequestContext) -> list[RateOut]:
    ctx.require("payroll.view")
    today = await loading.today_in_staff_zone(ctx)
    rows = list(
        await ctx.db.scalars(select(Rate).order_by(Rate.kind, Rate.state_name, Rate.effective_on))
    )
    newest: dict[tuple[str, str | None], date] = {}
    for r in rows:
        if r.effective_on <= today:
            key = (r.kind, r.state_name)
            newest[key] = max(newest.get(key, r.effective_on), r.effective_on)
    out = []
    for r in rows:
        shown = rate_out(r)
        out.append(
            shown.model_copy(
                update={"in_force": newest.get((r.kind, r.state_name)) == r.effective_on}
            )
        )
    return out


async def structures(ctx: RequestContext) -> list[StructureOut]:
    ctx.require("payroll.view")
    rows = await ctx.db.scalars(
        select(Structure).order_by(Structure.staff_member_id.nulls_first(), Structure.effective_on)
    )
    return [structure_out(r) for r in rows]


async def settings(ctx: RequestContext) -> SettingsOut:
    ctx.require("payroll.view")
    row = await loading.settings_row(ctx)
    return settings_out(row, loading.HOME)


async def declarations(ctx: RequestContext, wanted: DeclarationFilter) -> list[DeclarationOut]:
    ctx.require("payroll.view")
    query = select(Declaration).order_by(Declaration.financial_year, Declaration.staff_member_id)
    if wanted.financial_year is not None:
        query = query.where(Declaration.financial_year == wanted.financial_year)
    return [
        DeclarationOut(
            staff_member_id=d.staff_member_id, financial_year=d.financial_year, amount=d.amount
        )
        for d in await ctx.db.scalars(query)
    ]


async def run_list(ctx: RequestContext, wanted: RunFilter) -> list[RunOut]:
    ctx.require("payroll.view")
    query = select(Run).order_by(Run.period_month.desc())
    if wanted.status is not None:
        query = query.where(Run.status == RunStatus(wanted.status))
    found = list(await ctx.db.scalars(query))
    ready = dict(
        (
            await ctx.db.execute(
                select(Payslip.run_id, func.count())
                .join(Document, Document.payslip_id == Payslip.id)
                .group_by(Payslip.run_id)
            )
        )
        .tuples()
        .all()
    )
    return [run_out(r, ready.get(r.id, 0)) for r in found]


async def run_detail(ctx: RequestContext, run_id: UUID) -> RunDetailOut:
    ctx.require("payroll.view")
    run = await run_or_404(ctx, run_id)
    adjustments = list(await ctx.db.scalars(select(Adjustment).where(Adjustment.run_id == run.id)))
    held = [
        AdjustmentOut(
            id=a.id,
            staff_member_id=a.staff_member_id,
            kind=a.kind.value,
            label=a.label,
            amount=a.amount,
        )
        for a in adjustments
    ]
    if run.status is RunStatus.DRAFT:
        scene = await loading.load_scene(ctx, month_start(run.period_month))
        plan = plan_scene(scene)
        ids = [p.payee.id for p in plan.people]
        return RunDetailOut(
            run=run_out(run),
            live=True,
            totals=totals_out(plan.totals),
            people=[summary_of(p, None, False) for p in plan.people],
            checks=checks_of(plan, await bank_flags(ctx, ids)),
            adjustments=held,
        )
    frames = await run_frames(ctx, run)
    documents = set(
        await ctx.db.scalars(
            select(Document.payslip_id).where(
                Document.payslip_id.in_([row.id for row, _ in frames])
            )
        )
    )
    people = [
        SlipSummaryOut(
            staff_member_id=row.staff_member_id,
            name=frame.name,
            departments=list(frame.departments),
            payslip_id=row.id,
            has_document=row.id in documents,
            lop_days=row.lop_days,
            gross=row.gross,
            deductions=row.total_deductions,
            net=row.net_pay,
            tds=row.tds,
            warnings=list(frame.outputs.get("warnings", [])),
        )
        for row, frame in frames
    ]
    return RunDetailOut(
        run=run_out(run, len(documents)),
        live=False,
        totals=totals_out(views.totals_of([f for _, f in frames])),
        people=people,
        checks=[],
        adjustments=held,
    )


async def register(ctx: RequestContext, run_id: UUID) -> RegisterOut:
    ctx.require("payroll.view")
    run = await run_or_404(ctx, run_id)
    pairs = await slip_frames(ctx, run)
    frames = [f for _, f in pairs]
    lines = [views.register_line(f) for f in frames]
    return RegisterOut(
        month=run.period_month,
        rows=[
            RegisterRowOut(
                staff_member_id=UUID(f.staff_id),
                name=x.name,
                department=x.department,
                lop_days=x.lop_days,
                gross=x.gross,
                pf=x.pf,
                esi=x.esi,
                pt=x.pt,
                tds=x.tds,
                other=x.other,
                net=x.net,
            )
            for f, x in zip(frames, lines, strict=True)
        ],
        totals=totals_out(views.totals_of(frames)),
    )


async def register_csv(ctx: RequestContext, run_id: UUID) -> str:
    ctx.require("payroll.view")
    run = await run_or_404(ctx, run_id)
    return files.register([views.register_line(f) for _, f in await slip_frames(ctx, run)])


async def cost(ctx: RequestContext, run_id: UUID) -> CostOut:
    ctx.require("payroll.view")
    run = await run_or_404(ctx, run_id)
    frames = [f for _, f in await slip_frames(ctx, run)]
    totals = views.totals_of(frames)
    rates_used = await rate_rows_for(ctx, run, frames)
    month = month_start(run.period_month)
    due = rates_used
    lines = [
        LineOut(code=c, label=label, amount=amount) for c, label, amount in views.cost_lines(totals)
    ]
    total = sum((line.amount for line in lines), ZERO)
    return CostOut(
        month=run.period_month,
        lines=lines,
        total=total,
        net_pay=totals.net,
        remit=[
            RemitOut(
                label="Provident fund: employee, employer, EDLI and administration",
                amount=totals.pf_employee + totals.pf_employer + totals.edli + totals.pf_admin,
                due_on=due_date(month, due.get("pf")),
            ),
            RemitOut(
                label="ESI: employee and employer",
                amount=totals.esi_employee + totals.esi_employer,
                due_on=due_date(month, due.get("esi")),
            ),
            RemitOut(
                label="Professional tax",
                amount=totals.professional_tax,
                due_on=due_date(month, due.get("professional_tax")),
            ),
            RemitOut(
                label="TDS on salary",
                amount=totals.tds,
                due_on=due_date(month, due.get("tds")),
            ),
        ],
    )


async def payslip(ctx: RequestContext, run_id: UUID, staff_id: UUID) -> PayslipOut:
    ctx.require("payroll.view")
    run = await run_or_404(ctx, run_id)
    if run.status is RunStatus.DRAFT:
        for row, frame in await slip_frames(ctx, run):
            if frame.staff_id == str(staff_id):
                return await payslip_view(ctx, run, staff_id, row, frame)
        raise NotFound("payroll.payslip_not_found", "That person is not in this run.")
    found = await ctx.db.scalar(
        select(Payslip).where(Payslip.run_id == run.id, Payslip.staff_member_id == staff_id)
    )
    if found is None:
        raise NotFound("payroll.payslip_not_found", "That person is not in this run.")
    return await payslip_view(ctx, run, staff_id, found, loading.frame_of_row(found))


async def my_payslips(ctx: RequestContext) -> list[MyPayslipOut]:
    ctx.require("payslips.own")
    mine = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    if mine is None:
        return []
    rows = await ctx.db.execute(
        select(Payslip, Run)
        .join(Run, Run.id == Payslip.run_id)
        .where(Payslip.staff_member_id == mine, Run.status == RunStatus.PUBLISHED)
        .order_by(Payslip.period_month.desc())
    )
    return [
        MyPayslipOut(
            payslip_id=p.id,
            month=p.period_month,
            gross=p.gross,
            deductions=p.total_deductions,
            net=p.net_pay,
            published_at=r.published_at,
        )
        for p, r in rows
    ]


async def my_payslip(ctx: RequestContext, payslip_id: UUID) -> PayslipOut:
    ctx.require("payslips.own")
    mine = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    found = await ctx.db.scalar(select(Payslip).where(Payslip.id == payslip_id))
    run = await ctx.db.get(Run, found.run_id) if found else None
    if found is None or run is None or mine is None or found.staff_member_id != mine:
        raise NotFound("payroll.payslip_not_found", "There is no such payslip.")
    if run.status is not RunStatus.PUBLISHED:
        raise NotFound("payroll.payslip_not_found", "There is no such payslip.")
    return await payslip_view(ctx, run, mine, found, loading.frame_of_row(found))


async def settlements(ctx: RequestContext, wanted: Page) -> list[SettlementOut]:
    ctx.require("payroll.view")
    query = select(Settlement)
    rows = list(
        await ctx.db.scalars(
            paged(query, Settlement.created_at, Settlement.id, wanted.cursor, wanted.limit)
        )
    )
    names = {p.id: p.full_name for p in await payees(ctx, [r.staff_member_id for r in rows])}
    return [settlement_out(r, names.get(r.staff_member_id, "")) for r in rows]


async def settlement_preview(ctx: RequestContext, body: SettlementCreate) -> SettlementOut:
    ctx.require("payroll.manage")
    done, _, in_run, extra = await settling.build_settlement(ctx, body)
    lines = [LineOut(code=x.code, label=x.label, amount=x.amount) for x in done.lines]
    out = settling.settlement_outputs(done, in_run)
    return SettlementOut(
        id=None,
        staff_member_id=body.staff_member_id,
        name=extra["name"],
        status="preview",
        last_working_on=body.last_working_on,
        lines=lines,
        net=done.net,
        gratuity=out["gratuity"],
        leave=out["leave"],
        salary_in_run=in_run,
        approved_at=None,
        paid_on=None,
        created_at=None,
    )


async def settings_preview(ctx: RequestContext, body: SettingsPreviewCreate) -> SettingsPreviewOut:
    ctx.require("payroll.manage")
    month = (
        month_start(body.month)
        if body.month
        else loading.previous_month((await loading.today_in_staff_zone(ctx)).replace(day=1))
    )
    scene = await loading.load_scene(ctx, month)
    before = plan_scene(scene)
    settings_new = scene.settings
    if body.settings is not None:
        settings_new = pay.PaySettings(
            state=body.settings.state,
            days_basis=body.settings.days_basis,
            fixed_days=body.settings.fixed_days,
            overtime_base=body.settings.overtime_base,
            standard_day_minutes=body.settings.standard_day_minutes,
            encash_leave=body.settings.encash_leave,
            encashment_divisor=body.settings.encashment_divisor,
        )
    rows = list(scene.rows)
    for proposed in body.rates:
        refusal = rate_rules.validate(proposed.kind, proposed.state_name, proposed.settings)
        if refusal is not None:
            raise refused(refusal)
        rows = [
            r
            for r in rows
            if not (
                r.kind == proposed.kind
                and r.state == proposed.state_name
                and r.effective_on == proposed.effective_on
            )
        ]
        rows.append(
            rate_rules.RateRow(
                proposed.kind, proposed.state_name, proposed.effective_on, proposed.settings
            )
        )
    override = body.structure

    def spec_for(person: UUID) -> pay.StructureSpec:
        current = loading.structure_for(scene.structures, person, scene.last)
        if override is None:
            return current
        return pay.StructureSpec(
            override.basic_bps,
            override.hra_bps_of_basic,
            override.gratuity_bps_of_basic,
            override.pf_on_full_basic,
            current.salary_credit_day,
        )

    after = plan_scene(scene, rows, settings_new, spec_for)
    changes = []
    for old, new in zip(before.people, after.people, strict=True):
        changes.append(
            PreviewPersonOut(
                staff_member_id=old.payee.id,
                name=old.payee.full_name,
                before_net=old.slip.net,
                after_net=new.slip.net,
                before_gross=old.slip.gross,
                after_gross=new.slip.gross,
                before_employer_cost=views.employer_cost(old.frame),
                after_employer_cost=views.employer_cost(new.frame),
                change=new.slip.net - old.slip.net,
            )
        )
    return SettingsPreviewOut(
        month=month_key(month),
        people=changes,
        before=totals_out(before.totals),
        after=totals_out(after.totals),
        net_change=after.totals.net - before.totals.net,
        cost_change=after.totals.employer_cost - before.totals.employer_cost,
    )


async def my_claims(ctx: RequestContext) -> list[ClaimOut]:
    ctx.require("payslips.own")
    mine = await member_of_account(ctx, ctx.user_id) if ctx.user_id else None
    if mine is None:
        return []
    rows = await ctx.db.scalars(
        select(Claim)
        .where(Claim.staff_member_id == mine)
        .order_by(Claim.filed_at.desc(), Claim.id.desc())
    )
    return await claim_outs(ctx, list(rows), [])


async def claim_list(ctx: RequestContext, wanted: ClaimFilter) -> list[ClaimOut]:
    ctx.require("payroll.view")
    query = select(Claim)
    if wanted.month is not None:
        query = query.where(Claim.period_month == wanted.month)
    if wanted.status is not None:
        query = query.where(Claim.status == wanted.status)
    rows = list(
        await ctx.db.scalars(paged(query, Claim.filed_at, Claim.id, wanted.cursor, wanted.limit))
    )
    deciders: list[UUID] = []
    if "payroll.manage" in ctx.capabilities and ctx.user_id is not None:
        member = await member_of_account(ctx, ctx.user_id)
        deciders = [ctx.user_id, *([member] if member else [])]
    return await claim_outs(ctx, rows, deciders)
