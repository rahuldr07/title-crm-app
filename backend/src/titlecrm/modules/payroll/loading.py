import json
from collections import defaultdict
from collections.abc import Callable, Collection, Sequence
from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import func, select

from titlecrm.core.context import RequestContext
from titlecrm.core.database import advisory_lock
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.modules.attendance import MonthFacts, pay_facts
from titlecrm.modules.company import staff_zone
from titlecrm.modules.leave import LeaveOnDay, comp_off_days, pay_leave
from titlecrm.modules.loans import Deduction, deductions_for, perquisites_for
from titlecrm.modules.payroll.models import (
    Adjustment,
    AdjustmentKind,
    Claim,
    Declaration,
    Document,
    Payslip,
    Rate,
    Run,
    Settings,
    Settlement,
    SettlementStatus,
    Structure,
)
from titlecrm.modules.payroll.rules import pay, runs, views
from titlecrm.modules.payroll.rules.claims import ClaimStatus, Settled
from titlecrm.modules.payroll.rules.rates import RateRow, Rates, resolve
from titlecrm.modules.payroll.rules.tax import FIRST_MONTH, financial_year
from titlecrm.modules.staff import Payee, member_of_account, payees

HOME = "Karnataka"
MISSING_RUN = "There is no such pay run."


@dataclass(frozen=True, slots=True)
class StructureRow:
    staff_id: UUID | None
    effective_on: date
    spec: pay.StructureSpec


@dataclass(frozen=True, slots=True)
class Scene:
    month: date
    last: date
    today: date
    rows: tuple[RateRow, ...]
    settings: pay.PaySettings
    structures: tuple[StructureRow, ...]
    people: tuple[Payee, ...]
    facts: dict[UUID, MonthFacts]
    leave: dict[UUID, tuple[LeaveOnDay, ...]]
    adjustments: dict[UUID, pay.Adjustments]
    declared: dict[UUID, Decimal]
    known: dict[UUID, dict[date, pay.Known]]


@dataclass(frozen=True, slots=True)
class Planned:
    payee: Payee
    inputs: pay.Inputs
    slip: pay.Slip
    frame: views.Frame
    assumed: tuple[date, ...]


@dataclass(frozen=True, slots=True)
class Plan:
    scene: Scene
    rates: Rates
    people: tuple[Planned, ...]

    @property
    def totals(self) -> views.Totals:
        return views.totals_of([p.frame for p in self.people])


def month_start(key: str) -> date:
    year, month = key.split("-")
    return date(int(year), int(month), 1)


def month_key(month: date) -> str:
    return f"{month.year:04d}-{month.month:02d}"


def previous_month(month: date) -> date:
    return (month - timedelta(days=1)).replace(day=1)


def rate_rows(rows: Sequence[Rate]) -> tuple[RateRow, ...]:
    return tuple(RateRow(r.kind, r.state_name, r.effective_on, r.settings) for r in rows)


async def all_rates(ctx: RequestContext) -> tuple[RateRow, ...]:
    rows = await ctx.db.scalars(select(Rate).order_by(Rate.kind, Rate.effective_on))
    return rate_rows(list(rows))


async def settings_row(ctx: RequestContext) -> Settings | None:
    return await ctx.db.scalar(select(Settings))


def settings_spec(row: Settings | None, fallback: str = HOME) -> pay.PaySettings:
    if row is None:
        return pay.PaySettings(state=fallback)
    return pay.PaySettings(
        state=row.state,
        days_basis=row.days_basis,
        fixed_days=row.fixed_days,
        overtime_base=row.overtime_base,
        standard_day_minutes=row.standard_day_minutes,
        encash_leave=row.encash_leave,
        encashment_divisor=row.encashment_divisor,
    )


async def current_settings(ctx: RequestContext) -> pay.PaySettings:
    return settings_spec(await settings_row(ctx))


def structure_spec(row: Structure) -> pay.StructureSpec:
    return pay.StructureSpec(
        row.basic_bps,
        row.hra_bps_of_basic,
        row.gratuity_bps_of_basic,
        row.pf_on_full_basic,
        row.salary_credit_day,
    )


async def structure_rows(ctx: RequestContext) -> tuple[StructureRow, ...]:
    rows = await ctx.db.scalars(select(Structure).order_by(Structure.effective_on))
    return tuple(StructureRow(r.staff_member_id, r.effective_on, structure_spec(r)) for r in rows)


def structure_for(
    rows: Sequence[StructureRow], staff: UUID | None, last: date
) -> pay.StructureSpec:
    own: list[StructureRow] = []
    if staff is not None:
        own = [r for r in rows if r.staff_id == staff and r.effective_on <= last]
    company = [r for r in rows if r.staff_id is None and r.effective_on <= last]
    chosen = own or company
    if not chosen:
        return pay.StructureSpec()
    return max(chosen, key=lambda r: r.effective_on).spec


def to_adjustments(
    rows: Sequence[Adjustment],
    declared: Decimal,
    loans: Sequence[Deduction] = (),
    perquisite: Decimal = Decimal(0),
    claims: Sequence[Claim] = (),
) -> pay.Adjustments:
    def pick(kind: AdjustmentKind) -> tuple[pay.Entry, ...]:
        return tuple(pay.Entry(r.label, r.amount) for r in rows if r.kind is kind)

    return pay.Adjustments(
        pick(AdjustmentKind.ARREARS),
        (
            *pick(AdjustmentKind.REIMBURSEMENT),
            *(pay.Entry(f"Claim: {c.label}", c.amount) for c in claims),
        ),
        (*pick(AdjustmentKind.DEDUCTION), *(pay.Entry(d.label, d.amount) for d in loans)),
        declared,
        perquisite,
    )


async def run_by_month(ctx: RequestContext, month: date, lock: bool = False) -> Run | None:
    query = select(Run).where(Run.period_month == month_key(month))
    return await ctx.db.scalar(query.with_for_update() if lock else query)


async def run_states(ctx: RequestContext) -> dict[str, runs.RunStatus]:
    rows = await ctx.db.execute(select(Run.period_month, Run.status))
    return dict(rows.tuples().all())


async def approved_claims(
    ctx: RequestContext, period: str, ids: Collection[UUID] | None = None
) -> dict[UUID, list[Claim]]:
    query = select(Claim).where(Claim.period_month == period, Claim.status == ClaimStatus.APPROVED)
    if ids is not None:
        query = query.where(Claim.staff_member_id.in_(list(ids)))
    found: dict[UUID, list[Claim]] = defaultdict(list)
    for row in await ctx.db.scalars(query.order_by(Claim.filed_at, Claim.id)):
        found[row.staff_member_id].append(row)
    return found


async def extras_of(ctx: RequestContext, period: str, member: UUID) -> Decimal:
    adjusted = await ctx.db.scalar(
        select(func.coalesce(func.sum(Adjustment.amount), 0))
        .join(Run, Run.id == Adjustment.run_id)
        .where(Run.period_month == period, Adjustment.staff_member_id == member)
    )
    claimed = await ctx.db.scalar(
        select(func.coalesce(func.sum(Claim.amount), 0)).where(
            Claim.period_month == period,
            Claim.staff_member_id == member,
            Claim.status == ClaimStatus.APPROVED,
        )
    )
    return Decimal(adjusted or 0) + Decimal(claimed or 0)


async def hold_settling(ctx: RequestContext, member: UUID) -> None:
    await advisory_lock(ctx, f"payroll.settlement:{ctx.tenant_id}:{member}")


async def settled_from(ctx: RequestContext, member: UUID) -> Settled | None:
    await hold_settling(ctx, member)
    found = await ctx.db.scalar(
        select(Settlement).where(Settlement.staff_member_id == member).with_for_update()
    )
    return (await _settled(ctx, [found] if found else [])).get(member)


async def settlements_of(ctx: RequestContext, members: Collection[UUID]) -> dict[UUID, Settled]:
    rows = await ctx.db.scalars(
        select(Settlement).where(Settlement.staff_member_id.in_(list(members)))
    )
    return await _settled(ctx, list(rows))


async def _settled(ctx: RequestContext, rows: Sequence[Settlement]) -> dict[UUID, Settled]:
    final = [r for r in rows if r.status is not SettlementStatus.DRAFT]
    if not final:
        return {}
    left = {p.id: p.left_on for p in await payees(ctx, [r.staff_member_id for r in final])}
    return {
        r.staff_member_id: Settled(
            month_key(r.last_working_on), left.get(r.staff_member_id, r.last_working_on)
        )
        for r in final
    }


async def run_or_404(ctx: RequestContext, run_id: UUID, lock: bool = False) -> Run:
    query = select(Run).where(Run.id == run_id)
    if lock:
        query = query.with_for_update()
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("payroll.run_not_found", MISSING_RUN)
    return found


async def known_slips(
    ctx: RequestContext, ids: Collection[UUID], month: date
) -> dict[UUID, dict[date, pay.Known]]:
    found: dict[UUID, dict[date, pay.Known]] = defaultdict(dict)
    if not ids:
        return found
    year = financial_year(month)
    first = f"{year:04d}-{FIRST_MONTH:02d}"
    rows = await ctx.db.scalars(
        select(Payslip)
        .where(
            Payslip.staff_member_id.in_(list(ids)),
            Payslip.period_month >= first,
            Payslip.period_month < month_key(month),
        )
        .order_by(Payslip.period_month, Payslip.revision)
    )
    for row in rows:
        found[row.staff_member_id][month_start(row.period_month)] = pay.Known(
            row.gross + Decimal(row.inputs.get("perquisite", "0")),
            row.tds,
            row.esi_covered,
            row.esi_period_start,
        )
    return found


def eligible_people(
    people: Sequence[Payee], month: date, leaving_in_settlement: Collection[UUID]
) -> tuple[Payee, ...]:
    return tuple(
        p
        for p in people
        if runs.eligible(p.joined_on, p.left_on, p.annual_ctc, month)
        and p.id not in leaving_in_settlement
    )


async def salary_in_settlement(ctx: RequestContext, month: date) -> set[UUID]:
    rows = await ctx.db.scalars(
        select(Settlement).where(
            Settlement.last_working_on >= month, Settlement.last_working_on <= pay.last_day(month)
        )
    )
    return {r.staff_member_id for r in rows if not r.outputs.get("salary_paid_in_run", False)}


async def own_member(ctx: RequestContext) -> UUID | None:
    return await member_of_account(ctx, ctx.user_id) if ctx.user_id else None


async def deciders_of(ctx: RequestContext) -> list[UUID]:
    if ctx.user_id is None:
        return []
    member = await own_member(ctx)
    return [ctx.user_id, *([member] if member else [])]


async def today_in_staff_zone(ctx: RequestContext) -> date:
    return local_date(ctx.now, zone(await staff_zone(ctx)))


async def load_scene(
    ctx: RequestContext, month: date, staff: Collection[UUID] | None = None
) -> Scene:
    last = pay.last_day(month)
    everyone = await payees(ctx, staff)
    people = eligible_people(everyone, month, await salary_in_settlement(ctx, month))
    ids = [p.id for p in people]
    existing = await run_by_month(ctx, month)
    held = (
        list(await ctx.db.scalars(select(Adjustment).where(Adjustment.run_id == existing.id)))
        if existing is not None
        else []
    )
    wanted = select(Declaration).where(Declaration.financial_year == financial_year(month))
    if staff is not None:
        wanted = wanted.where(Declaration.staff_member_id.in_(list(staff)))
    declared_rows = await ctx.db.scalars(wanted)
    declared = {d.staff_member_id: d.amount for d in declared_rows}
    by_person: dict[UUID, list[Adjustment]] = defaultdict(list)
    for item in held:
        by_person[item.staff_member_id].append(item)
    leave: dict[UUID, list[LeaveOnDay]] = defaultdict(list)
    for item in await pay_leave(ctx, ids, month, last):
        leave[item.staff_member_id].append(item)
    owed = await deductions_for(ctx, month_key(month), ids)
    perqs = await perquisites_for(ctx, month_key(month), ids)
    claimed = await approved_claims(ctx, month_key(month), ids)
    return Scene(
        month=month,
        last=last,
        today=await today_in_staff_zone(ctx),
        rows=await all_rates(ctx),
        settings=await current_settings(ctx),
        structures=await structure_rows(ctx),
        people=people,
        facts=await paid_facts(ctx, ids, month, last),
        leave={k: tuple(v) for k, v in leave.items()},
        adjustments={
            p.id: to_adjustments(
                by_person.get(p.id, []),
                declared.get(p.id, Decimal(0)),
                owed.get(p.id, []),
                perqs.get(p.id, Decimal(0)),
                claimed.get(p.id, []),
            )
            for p in people
        },
        declared=declared,
        known=await known_slips(ctx, ids, month),
    )


async def paid_facts(
    ctx: RequestContext, ids: Sequence[UUID], first: date, last: date
) -> dict[UUID, MonthFacts]:
    taken = await comp_off_days(ctx, ids, first, last)
    return {
        member: replace(found, claims=tuple(c for c in found.claims if (member, c[0]) not in taken))
        for member, found in (await pay_facts(ctx, ids, first, last)).items()
    }


def facts_of(source: MonthFacts | None, leave: Sequence[LeaveOnDay]) -> pay.Facts:
    held = tuple(pay.LeaveDay(x.day, x.weight, x.unpaid) for x in leave)
    if source is None:
        return pay.Facts(leave=held)
    return pay.Facts(
        present_days=source.present_days,
        absent_days=source.absent_days,
        missing_punch_days=source.missing_punch_days,
        leave=held,
        claims=tuple(pay.Claim(day, minutes) for day, minutes in source.claims),
        overtime_rate_bps=source.overtime_rate_bps,
    )


def person_of(p: Payee, left_on: date | None = None) -> pay.Person:
    return pay.Person(
        str(p.id),
        p.full_name,
        p.joined_on,
        left_on if left_on is not None else p.left_on,
        p.annual_ctc,
        p.regime,
        p.department_names,
        p.employee_code,
    )


def plan_scene(
    scene: Scene,
    rows: Sequence[RateRow] | None = None,
    settings: pay.PaySettings | None = None,
    spec_for: Callable[[UUID], pay.StructureSpec] | None = None,
) -> Plan:
    chosen_settings = settings or scene.settings
    found = resolve(rows if rows is not None else scene.rows, scene.last, chosen_settings.state)
    if not isinstance(found, Rates):
        raise refused(found)
    planned: list[Planned] = []
    for p in scene.people:
        spec = (
            spec_for(p.id)
            if spec_for is not None
            else structure_for(scene.structures, p.id, scene.last)
        )
        base = pay.Inputs(
            person_of(p),
            scene.month,
            spec,
            chosen_settings,
            found,
            facts_of(scene.facts.get(p.id), scene.leave.get(p.id, ())),
            pay.Earlier(),
            scene.adjustments.get(p.id, pay.Adjustments()),
        )
        assumed_gross = pay.structure_of(p.annual_ctc, spec, found).gross
        earlier, assumed = pay.earlier_for(base, scene.known.get(p.id, {}), assumed_gross)
        inputs = replace(base, earlier=earlier)
        slip = pay.compute(inputs)
        planned.append(
            Planned(p, inputs, slip, views.frame_of(slip, inputs, p.department_names), assumed)
        )
    return Plan(scene, found, tuple(planned))


def sources_record(found: Rates, rows: Sequence[RateRow] = ()) -> list[dict[str, Any]]:
    values = {(r.kind, r.state, r.effective_on): r.settings for r in rows}
    return [
        {
            "kind": kind,
            "state": state,
            "effective_on": day.isoformat(),
            "settings": values.get((kind, state, day), {}),
        }
        for kind, state, day in found.sources
    ]


async def unconfirmed_sources(ctx: RequestContext, found: Rates) -> list[str]:
    wanted = set(found.sources)
    rows = await ctx.db.scalars(select(Rate).where(Rate.confirm_with_ca.is_(True)))
    return sorted(r.kind for r in rows if (r.kind, r.state_name, r.effective_on) in wanted)


async def rate_in_use(ctx: RequestContext, rate: Rate) -> bool:
    held = await ctx.db.scalars(select(Run.rate_sources).where(Run.rate_sources.is_not(None)))
    mark = (rate.kind, rate.state_name, rate.effective_on.isoformat())
    return any(
        (item.get("kind"), item.get("state"), item.get("effective_on")) == mark
        for sources in held
        for item in (sources or {}).get("rates", [])
    )


def frame_of_row(row: Payslip) -> views.Frame:
    person = row.inputs.get("person", {})
    return views.Frame(
        str(row.staff_member_id),
        person.get("name", ""),
        tuple(person.get("departments", ())),
        person.get("employee_code"),
        month_start(row.period_month),
        row.outputs,
        row.statutory,
        row.inputs,
    )


async def run_frames(ctx: RequestContext, run: Run) -> list[tuple[Payslip, views.Frame]]:
    rows = await ctx.db.scalars(
        select(Payslip).where(Payslip.run_id == run.id).order_by(Payslip.created_at, Payslip.id)
    )
    return [(row, frame_of_row(row)) for row in rows]


async def paid_extras_for(ctx: RequestContext, run: Run) -> list[UUID]:
    rows = await ctx.db.scalars(
        select(Adjustment.staff_member_id).where(
            Adjustment.run_id == run.id,
            Adjustment.kind.in_([AdjustmentKind.ARREARS, AdjustmentKind.REIMBURSEMENT]),
        )
    )
    return [*rows, *(await approved_claims(ctx, run.period_month))]


async def workers_of(ctx: RequestContext, run: Run) -> list[UUID]:
    rows = await ctx.db.scalars(
        select(Adjustment.created_by_id).where(
            Adjustment.run_id == run.id, Adjustment.created_by_id.is_not(None)
        )
    )
    return [
        *([run.created_by_id] if run.created_by_id else []),
        *(r for r in rows if r is not None),
    ]


async def document_states(ctx: RequestContext, run: Run) -> list[runs.DocumentState]:
    rows = await ctx.db.execute(
        select(Payslip.staff_member_id, Payslip.inputs, Document.id)
        .outerjoin(Document, Document.payslip_id == Payslip.id)
        .where(Payslip.run_id == run.id)
    )
    return [
        runs.DocumentState(staff, inputs.get("person", {}).get("name", ""), document is not None)
        for staff, inputs, document in rows
    ]


def must_be_draft(run: Run) -> None:
    refusal = runs.check_editable(run.status)
    if refusal is not None:
        raise refused(refusal)


def conflict_if(found: bool, code: str, detail: str) -> None:
    if found:
        raise Conflict(code, detail)


def dumps(value: object) -> str:
    return json.dumps(value, sort_keys=True, separators=(",", ":"))
