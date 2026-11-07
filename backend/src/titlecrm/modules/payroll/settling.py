from dataclasses import replace
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, Invalid, NotFound, refused
from titlecrm.modules.attendance import pay_facts
from titlecrm.modules.leave import encashable_days, pay_leave
from titlecrm.modules.loans import open_balance
from titlecrm.modules.payroll import loading
from titlecrm.modules.payroll.loading import run_by_month
from titlecrm.modules.payroll.models import Claim, Payslip, Settlement
from titlecrm.modules.payroll.rules import pay, settlement
from titlecrm.modules.payroll.rules import rates as rate_rules
from titlecrm.modules.payroll.rules.claims import ClaimStatus, following
from titlecrm.modules.payroll.rules.runs import RunStatus
from titlecrm.modules.payroll.schemas import MoneyEntry, SettlementCreate
from titlecrm.modules.staff import payees

NOT_LEAVING = "Full and final is for someone who is on notice or has left."
ZERO = Decimal(0)
D = Decimal


def settlement_inputs(
    base: pay.Inputs, found: settlement.Leaving, body: SettlementCreate
) -> dict[str, Any]:
    record_ = pay.inputs_record(
        base,
        pay.overtime_for(
            pay.structure_of(base.person.annual_ctc, base.spec, base.rates),
            base.settings,
            base.rates,
            base.facts,
            pay.days_in(base.month)
            if base.settings.days_basis == "calendar"
            else base.settings.fixed_days,
        ),
    )
    record_["settlement"] = {
        "fixed_term": body.fixed_term,
        "encashable_days": pay.text(found.encashable_days),
        "recoveries": pay.entries_record([pay.Entry(e.label, e.amount) for e in body.recoveries]),
        "additions": pay.entries_record([pay.Entry(e.label, e.amount) for e in body.additions]),
    }
    return record_


def body_of(row: Settlement) -> SettlementCreate:
    held = row.inputs.get("settlement", {})
    return SettlementCreate(
        staff_member_id=row.staff_member_id,
        last_working_on=row.last_working_on.isoformat(),
        recoveries=[
            MoneyEntry(label=e["label"], amount=e["amount"]) for e in held.get("recoveries", [])
        ],
        additions=[
            MoneyEntry(label=e["label"], amount=e["amount"]) for e in held.get("additions", [])
        ],
        fixed_term=held.get("fixed_term", False),
    )


def settlement_outputs(done: settlement.Settlement, salary_paid: bool) -> dict[str, Any]:
    grat = done.gratuity
    return {
        **pay.outputs(done.slip),
        "salary_paid_in_run": salary_paid,
        "gratuity": {
            "eligible": grat.eligible,
            "years": grat.service.years,
            "months": grat.service.months,
            "days": grat.service.days,
            "counted_years": grat.counted_years,
            "uncapped": pay.text(grat.uncapped),
            "amount": pay.text(grat.amount),
            "capped": grat.capped,
            "reason": grat.reason,
        },
        "leave": {
            "encashed_days": pay.text(done.encashed_days),
            "per_day": pay.text(done.encashment_rate),
        },
    }


def lines_record(done: settlement.Settlement) -> dict[str, Any]:
    return {"lines": pay.lines_record(done.lines)}


async def build_settlement(
    ctx: RequestContext, body: SettlementCreate, for_update: bool = False
) -> tuple[settlement.Settlement, dict[str, Any], bool, dict[str, Any]]:
    people = await payees(ctx, [body.staff_member_id])
    if not people:
        raise NotFound("payroll.person_not_found", "There is no such person here.")
    who = people[0]
    if who.status == "active":
        raise Conflict("payroll.not_leaving", NOT_LEAVING)
    if body.last_working_on < who.joined_on:
        raise Invalid("payroll.settlement_dates", "The last day is before the joining date.")
    month = body.last_working_on.replace(day=1)
    scene = await loading.load_scene(ctx, month, [who.id])
    resolved = rate_rules.resolve(scene.rows, body.last_working_on, scene.settings.state)
    if not isinstance(resolved, rate_rules.Rates):
        raise refused(resolved)
    gratuity_spec = rate_rules.resolve_gratuity(scene.rows, body.last_working_on)
    if not isinstance(gratuity_spec, rate_rules.GratuitySpec):
        raise refused(gratuity_spec)
    facts_all = await pay_facts(ctx, [who.id], month, body.last_working_on)
    leave_all = await pay_leave(ctx, [who.id], month, body.last_working_on)
    spec = loading.structure_for(scene.structures, who.id, body.last_working_on)
    owed = await open_balance(ctx, who.id, lock=for_update)
    run = await run_by_month(ctx, month)
    in_run = False
    if run is not None and run.status is not RunStatus.DRAFT:
        in_run = bool(
            await ctx.db.scalar(
                select(func.count())
                .select_from(Payslip)
                .where(Payslip.run_id == run.id, Payslip.staff_member_id == who.id)
            )
        )
    key = loading.month_key(month)
    claimed = await ctx.db.scalars(
        select(Claim)
        .where(
            Claim.staff_member_id == who.id,
            Claim.status == ClaimStatus.APPROVED,
            Claim.period_month >= (following(key) if in_run else key),
        )
        .order_by(Claim.period_month, Claim.filed_at, Claim.id)
    )
    adjustments = pay.Adjustments(
        deductions=(
            *(pay.Entry(e.label, e.amount) for e in body.recoveries),
            *(pay.Entry(label, left) for label, left in owed.values()),
        ),
        reimbursements=(
            *(pay.Entry(e.label, e.amount) for e in body.additions),
            *(pay.Entry(f"Claim: {c.label}", c.amount) for c in claimed),
        ),
        declared=scene.declared.get(who.id, ZERO),
    )
    base = pay.Inputs(
        loading.person_of(who, body.last_working_on),
        month,
        spec,
        scene.settings,
        resolved,
        loading.facts_of(
            facts_all.get(who.id), [x for x in leave_all if x.day <= body.last_working_on]
        ),
        pay.Earlier(),
        adjustments,
    )
    assumed_gross = pay.structure_of(who.annual_ctc, spec, resolved).gross
    known = await loading.known_slips(ctx, [who.id], month)
    earlier, assumed = pay.earlier_for(base, known.get(who.id, {}), assumed_gross)
    base = replace(base, earlier=earlier)
    days = await encashable_days(ctx, who.id, body.last_working_on)
    found = settlement.Leaving(base, gratuity_spec, days, body.fixed_term, in_run)
    done = settlement.settle(found)
    return (
        done,
        settlement_inputs(base, found, body) | {"assumed_months": [d.isoformat() for d in assumed]},
        in_run,
        {"name": who.full_name},
    )
