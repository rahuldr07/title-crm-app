from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7

from sqlalchemy import select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import NotFound
from titlecrm.modules.payroll import loading
from titlecrm.modules.payroll.loading import month_start, plan_scene, run_frames
from titlecrm.modules.payroll.models import (
    Claim,
    Document,
    Payslip,
    Rate,
    Run,
    Settings,
    Settlement,
    Structure,
)
from titlecrm.modules.payroll.rules import claims, files, views, words
from titlecrm.modules.payroll.rules import rates as rate_rules
from titlecrm.modules.payroll.rules.runs import RunStatus
from titlecrm.modules.payroll.rules.tax import financial_year
from titlecrm.modules.payroll.schemas import (
    CheckOut,
    ClaimOut,
    LineOut,
    PayslipOut,
    RateOut,
    RunOut,
    SettingsOut,
    SettlementOut,
    SlipSummaryOut,
    StructureOut,
    TotalsOut,
    YearToDateOut,
)
from titlecrm.modules.staff import colleagues, payees

ZERO = Decimal(0)

WARNINGS = {
    "basic_lifted_to_wage_floor": "Basic was raised to half the pay for the Labour Code floor.",
    "missing_punches": "Some days have an unpaired punch and were counted as worked.",
    "no_salary_set": "No salary is set.",
    "negative_net": "Deductions are more than the pay, so net pay is below zero.",
}


def totals_out(t: views.Totals) -> TotalsOut:
    return TotalsOut(**{name: getattr(t, name) for name in t.__dataclass_fields__})


def line_out(row: dict[str, str]) -> LineOut:
    return LineOut(code=row.get("code", ""), label=row["label"], amount=Decimal(row["amount"]))


def money(frame: views.Frame, *path: str) -> Decimal:
    return views.amount(frame.outputs, *path)


def checks_of(plan: loading.Plan, banks: dict[UUID, bool]) -> list[CheckOut]:
    out: list[CheckOut] = []
    for item in plan.people:
        who = item.payee
        if not banks.get(who.id, False):
            out.append(
                CheckOut(
                    code="no_bank_details",
                    staff_member_id=who.id,
                    name=who.full_name,
                    detail="No bank account or IFSC on file; left out of the bank file",
                    blocks_bank_file=True,
                )
            )
        for note in item.slip.warnings:
            out.append(
                CheckOut(
                    code=note,
                    staff_member_id=who.id,
                    name=who.full_name,
                    detail=WARNINGS.get(note, note),
                    blocks_bank_file=False,
                )
            )
        if item.slip.esi.covered and not who.has_esic_number:
            out.append(
                CheckOut(
                    code="no_esic_number",
                    staff_member_id=who.id,
                    name=who.full_name,
                    detail="Covered by ESI but no ESIC number is on file.",
                    blocks_bank_file=False,
                )
            )
        if views.covered_by_pf(item.frame) and not who.has_uan:
            out.append(
                CheckOut(
                    code="no_uan",
                    staff_member_id=who.id,
                    name=who.full_name,
                    detail="Covered by provident fund but no UAN is on file.",
                    blocks_bank_file=False,
                )
            )
    return out


WARNINGS = {
    "basic_lifted_to_wage_floor": "Basic was raised to half the pay for the Labour Code floor.",
    "missing_punches": "Some days have an unpaired punch and were counted as worked.",
    "no_salary_set": "No salary is set.",
    "negative_net": "Deductions are more than the pay, so net pay is below zero.",
}


def summary_of(item: loading.Planned, slip_id: UUID | None, has_document: bool) -> SlipSummaryOut:
    return SlipSummaryOut(
        staff_member_id=item.payee.id,
        name=item.payee.full_name,
        departments=list(item.payee.department_names),
        payslip_id=slip_id,
        has_document=has_document,
        lop_days=item.slip.days.lop,
        gross=item.slip.gross,
        deductions=item.slip.total_deductions,
        net=item.slip.net,
        tds=item.slip.tds.monthly,
        warnings=list(item.slip.warnings),
    )


async def bank_flags(ctx: RequestContext, ids: list[UUID]) -> dict[UUID, bool]:
    return {p.id: p.has_bank_account and bool(p.bank_ifsc) for p in await payees(ctx, ids)}


def due_date(month: date, day: int | None) -> date | None:
    if day is None:
        return None
    following = loading.next_month(month)
    return following.replace(day=day)


async def rate_rows_for(ctx: RequestContext, run: Run, frames: list[views.Frame]) -> dict[str, int]:
    rows = await loading.all_rates(ctx)
    last = loading.last_of(month_start(run.period_month))
    state = (frames[0].inputs["settings"]["state"] if frames else None) or loading.HOME
    found = rate_rules.resolve(rows, last, state)
    if not isinstance(found, rate_rules.Rates):
        return {}
    return {
        "pf": found.pf.due_day,
        "esi": found.esi.due_day,
        "professional_tax": found.professional_tax.due_day,
        "tds": found.tds_new.due_day,
    }


def year_to_date(rows: list[Payslip], upto: str) -> YearToDateOut:
    first = f"{financial_year(month_start(upto)):04d}-04"
    taken = [r for r in rows if first <= r.period_month <= upto]
    return YearToDateOut(
        gross=sum((r.gross for r in taken), ZERO),
        deductions=sum((r.total_deductions for r in taken), ZERO),
        net=sum((r.net_pay for r in taken), ZERO),
        tds=sum((r.tds for r in taken), ZERO),
        months=len(taken),
    )


def settlement_out(row: Settlement, name: str) -> SettlementOut:
    lines = [
        LineOut(code=x["code"], label=x["label"], amount=Decimal(x["amount"]))
        for x in row.lines["lines"]
    ]
    return SettlementOut(
        id=row.id,
        staff_member_id=row.staff_member_id,
        name=name,
        status=row.status.value,
        last_working_on=row.last_working_on,
        lines=lines,
        net=row.net_amount,
        gratuity=row.outputs["gratuity"],
        leave=row.outputs["leave"],
        salary_in_run=bool(row.outputs.get("salary_paid_in_run", False)),
        approved_at=row.approved_at,
        paid_on=row.paid_on,
        created_at=row.created_at,
    )


async def form_names(ctx: RequestContext, month: date) -> files.Names:
    rows = await loading.all_rates(ctx)
    picked = rate_rules.pick(rows, rate_rules.TDS_NEW, loading.last_of(month))
    if picked is None:
        return files.Names("392", "Form 138", "Form 130")
    s = picked.settings
    return files.Names(str(s["section"]), str(s["return_form"]), str(s["certificate_form"]))


def rate_out(row: Rate, today: date | None = None) -> RateOut:
    return RateOut(
        id=row.id,
        kind=row.kind,
        state_name=row.state_name,
        effective_on=row.effective_on,
        settings=row.settings,
        source_note=row.source_note,
        confirm_with_ca=row.confirm_with_ca,
        confirmed_at=row.confirmed_at,
        in_force=False,
    )


def structure_out(row: Structure) -> StructureOut:
    return StructureOut(
        id=row.id,
        staff_member_id=row.staff_member_id,
        effective_on=row.effective_on,
        basic_bps=row.basic_bps,
        hra_bps_of_basic=row.hra_bps_of_basic,
        gratuity_bps_of_basic=row.gratuity_bps_of_basic,
        pf_on_full_basic=row.pf_on_full_basic,
        salary_credit_day=row.salary_credit_day,
    )


def settings_out(row: Settings | None, state: str) -> SettingsOut:
    spec = loading.settings_spec(row, state)
    return SettingsOut(
        version=row.version if row else 0,
        state=spec.state,
        days_basis=spec.days_basis,
        fixed_days=spec.fixed_days,
        overtime_base=spec.overtime_base,
        standard_day_minutes=spec.standard_day_minutes,
        encash_leave=spec.encash_leave,
        encashment_divisor=spec.encashment_divisor,
    )


def run_out(row: Run, documents_ready: int = 0) -> RunOut:
    return RunOut(
        id=row.id,
        month=row.period_month,
        status=row.status.value,
        approved_at=row.approved_at,
        approved_by_id=row.approved_by_id,
        published_at=row.published_at,
        payslip_count=row.payslip_count,
        documents_ready=documents_ready,
        created_at=row.created_at,
    )


def payslip_values(
    ctx: RequestContext, run: Run, item: loading.Planned
) -> tuple[UUID, dict[str, Any]]:
    slip = item.slip
    made = uuid7()
    inputs = dict(item.frame.inputs)
    inputs["earlier"] = {
        **inputs["earlier"],
        "assumed_months": [d.isoformat() for d in item.assumed],
    }
    return made, {
        "id": made,
        "tenant_id": ctx.tenant_id,
        "run_id": run.id,
        "staff_member_id": item.payee.id,
        "revision": 1,
        "period_month": run.period_month,
        "lop_days": slip.days.lop,
        "gross": slip.gross,
        "total_deductions": slip.total_deductions,
        "reimbursed": slip.reimbursed,
        "net_pay": slip.net,
        "tds": slip.tds.monthly,
        "employer_cost": views.employer_cost(item.frame),
        "esi_covered": slip.esi.covered,
        "esi_period_start": slip.esi_period,
        "inputs": inputs,
        "outputs": item.frame.outputs,
        "statutory": item.frame.statutory,
        "created_by_id": ctx.user_id,
        "occurred_at": ctx.now,
    }


async def slip_frames(ctx: RequestContext, run: Run) -> list[tuple[Payslip | None, views.Frame]]:
    if run.status is RunStatus.DRAFT:
        scene = await loading.load_scene(ctx, month_start(run.period_month))
        return [(None, p.frame) for p in plan_scene(scene).people]
    return list(await run_frames(ctx, run))


async def payslip_view(
    ctx: RequestContext, run: Run, staff: UUID, row: Payslip | None, frame: views.Frame
) -> PayslipOut:
    history = list(
        await ctx.db.scalars(
            select(Payslip).where(Payslip.staff_member_id == staff).order_by(Payslip.period_month)
        )
    )
    shown = [r for r in history if r.id != (row.id if row else None)]
    if row is not None:
        shown.append(row)
    o, s = frame.outputs, frame.statutory
    has_document = (
        row is not None
        and await ctx.db.scalar(select(Document.id).where(Document.payslip_id == row.id))
        is not None
    )
    net = money(frame, "totals", "net")
    return PayslipOut(
        payslip_id=row.id if row else None,
        run_id=run.id,
        staff_member_id=staff,
        name=frame.name,
        employee_code=frame.employee_code,
        departments=list(frame.departments),
        month=run.period_month,
        live=row is None,
        status=run.status.value,
        days=o["days"],
        earnings=[line_out(x) for x in o["earnings"]],
        deductions=[line_out(x) for x in o["deductions"]],
        reimbursements=[line_out(x) for x in o["reimbursements"]],
        employer=[line_out(x) for x in o["employer"]],
        gross=money(frame, "totals", "gross"),
        total_deductions=money(frame, "totals", "deductions"),
        reimbursed=money(frame, "totals", "reimbursed"),
        net=net,
        net_in_words=words.in_words(int(net.to_integral_value(rounding="ROUND_HALF_UP"))),
        structure=o["structure"],
        statutory=s,
        inputs=frame.inputs if row is not None else None,
        year_to_date=year_to_date(shown, run.period_month),
        has_document=has_document,
        warnings=list(o.get("warnings", [])),
        occurred_at=row.occurred_at if row else None,
    )


async def settlement_row(ctx: RequestContext, settlement_id: UUID) -> Settlement:
    found = await ctx.db.scalar(
        select(Settlement).where(Settlement.id == settlement_id).with_for_update()
    )
    if found is None:
        raise NotFound("payroll.settlement_not_found", "There is no such settlement.")
    return found


async def claim_outs(
    ctx: RequestContext, rows: list[Claim], deciders: list[UUID]
) -> list[ClaimOut]:
    members = {r.staff_member_id for r in rows}
    found = await colleagues(ctx, members)
    people = {c.id: c for c in found}
    states = await loading.run_states(ctx) if deciders else {}
    settled = await loading.settlements_of(ctx, members) if deciders else {}
    shown: list[ClaimOut] = []
    for row in rows:
        who = people.get(row.staff_member_id)
        parties = [row.staff_member_id, *([who.account_id] if who and who.account_id else [])]
        problem = claims.check_decide(
            deciders, parties, row.status, states.get(row.period_month), row.period_month
        )
        payable = claims.check_payable(row.period_month, settled.get(row.staff_member_id))
        shown.append(
            ClaimOut(
                id=row.id,
                staff_member_id=row.staff_member_id,
                staff_name=who.full_name if who else "",
                month=row.period_month,
                label=row.label,
                amount=row.amount,
                status=row.status,
                filed_at=row.filed_at,
                decided_at=row.decided_at,
                decided_by_id=row.decided_by_id,
                decision_note=row.decision_note,
                can_decide=bool(deciders) and problem is None,
                can_approve=bool(deciders) and problem is None and payable is None,
            )
        )
    return shown
