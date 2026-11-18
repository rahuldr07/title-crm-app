import calendar
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

from titlecrm.core.money import INR_RUPEE, ZERO
from titlecrm.modules.payroll.rules import statutory, tax
from titlecrm.modules.payroll.rules.rates import Rates

BPS = Decimal(10000)
ONE = Decimal(1)
HALF = Decimal("0.5")
MONTHS = 12
SCALE = Decimal("0.01")


def text(amount: Decimal) -> str:
    return f"{amount.quantize(SCALE):.2f}"


@dataclass(frozen=True, slots=True)
class StructureSpec:
    basic_bps: int = 5000
    hra_bps_of_basic: int = 4000
    gratuity_bps_of_basic: int = 481
    pf_on_full_basic: bool = False
    salary_credit_day: int = 7


@dataclass(frozen=True, slots=True)
class PaySettings:
    state: str = "Karnataka"
    days_basis: str = "calendar"
    fixed_days: int = 26
    overtime_base: str = "gross"
    standard_day_minutes: int = 480
    encash_leave: bool = True
    encashment_divisor: int = 26


@dataclass(frozen=True, slots=True)
class Structure:
    annual_ctc: Decimal
    monthly: Decimal
    basic: Decimal
    hra: Decimal
    special: Decimal
    gross: Decimal
    employer_pf: Decimal
    gratuity: Decimal
    basic_bps: int
    lifted: bool


@dataclass(frozen=True, slots=True)
class Person:
    staff_id: str
    name: str
    joined_on: date
    left_on: date | None
    annual_ctc: Decimal
    regime: str
    departments: tuple[str, ...] = ()
    employee_code: str | None = None


@dataclass(frozen=True, slots=True)
class LeaveDay:
    day: date
    weight: Decimal
    unpaid: Decimal


@dataclass(frozen=True, slots=True)
class Claim:
    work_on: date
    minutes: int


@dataclass(frozen=True, slots=True)
class Facts:
    present_days: int = 0
    absent_days: frozenset[date] = frozenset()
    missing_punch_days: int = 0
    leave: tuple[LeaveDay, ...] = ()
    claims: tuple[Claim, ...] = ()
    overtime_rate_bps: int = 20000


@dataclass(frozen=True, slots=True)
class Earlier:
    taxable_gross: Decimal = ZERO
    tds: Decimal = ZERO
    esi_covered: bool | None = None


@dataclass(frozen=True, slots=True)
class Entry:
    label: str
    amount: Decimal


@dataclass(frozen=True, slots=True)
class Adjustments:
    arrears: tuple[Entry, ...] = ()
    reimbursements: tuple[Entry, ...] = ()
    deductions: tuple[Entry, ...] = ()
    declared: Decimal = ZERO
    perquisite: Decimal = ZERO


@dataclass(frozen=True, slots=True)
class Inputs:
    person: Person
    month: date
    spec: StructureSpec
    settings: PaySettings
    rates: Rates
    facts: Facts
    earlier: Earlier
    adjustments: Adjustments


@dataclass(frozen=True, slots=True)
class Line:
    code: str
    label: str
    amount: Decimal


@dataclass(frozen=True, slots=True)
class Days:
    calendar: int
    basis: int
    outside: int
    present: int
    paid_leave: Decimal
    unpaid_leave: Decimal
    absent: Decimal
    lop: Decimal
    paid: Decimal
    missing_punch: int


@dataclass(frozen=True, slots=True)
class OvertimeLine:
    minutes: int
    rate_bps: int
    base: str
    hourly: Decimal
    amount: Decimal
    days: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Slip:
    staff_id: str
    name: str
    month: date
    structure: Structure
    days: Days
    factor: Decimal
    earnings: tuple[Line, ...]
    lop_amount: Decimal
    overtime: OvertimeLine
    arrears: tuple[Entry, ...]
    deductions: tuple[Line, ...]
    reimbursements: tuple[Entry, ...]
    employer: tuple[Line, ...]
    gross: Decimal
    fixed_gross: Decimal
    total_deductions: Decimal
    reimbursed: Decimal
    net: Decimal
    pf: statutory.PfResult
    esi: statutory.EsiResult
    esi_period: date
    pt: Decimal
    tds: tax.TdsResult
    regime: str
    rate_section: str
    state: str
    warnings: tuple[str, ...]


def days_in(month: date) -> int:
    return calendar.monthrange(month.year, month.month)[1]


def last_day(month: date) -> date:
    return month.replace(day=days_in(month))


def next_month(month: date) -> date:
    return date(month.year + month.month // 12, month.month % 12 + 1, 1)


def structure_of(
    annual_ctc: Decimal, spec: StructureSpec, rates: Rates, on_full_basic: bool | None = None
) -> Structure:
    monthly = INR_RUPEE(annual_ctc / MONTHS)
    bps = max(spec.basic_bps, rates.wage.floor_bps)
    basic = INR_RUPEE(annual_ctc * bps / BPS / MONTHS)
    hra = INR_RUPEE(basic * spec.hra_bps_of_basic / BPS)
    full = spec.pf_on_full_basic if on_full_basic is None else on_full_basic
    employer_pf = statutory.provident_fund(basic, rates.pf, full).employer_total
    gratuity = INR_RUPEE(basic * spec.gratuity_bps_of_basic / BPS)
    special = max(ZERO, monthly - employer_pf - gratuity - basic - hra)
    return Structure(
        annual_ctc=annual_ctc,
        monthly=monthly,
        basic=basic,
        hra=hra,
        special=special,
        gross=basic + hra + special,
        employer_pf=employer_pf,
        gratuity=gratuity,
        basic_bps=bps,
        lifted=bps > spec.basic_bps,
    )


def employed_days(person: Person, month: date) -> int:
    first, last = month, last_day(month)
    start = max(first, person.joined_on)
    end = min(last, person.left_on) if person.left_on else last
    return max(0, (end - start).days + 1)


def lop_days(
    absent: Collection[date], leave: Sequence[LeaveDay], window: tuple[date, date]
) -> tuple[Decimal, Decimal, Decimal]:
    first, last = window
    by_day: dict[date, tuple[Decimal, Decimal]] = {}
    for item in leave:
        if first <= item.day <= last:
            weight, unpaid = by_day.get(item.day, (ZERO, ZERO))
            by_day[item.day] = (min(ONE, weight + item.weight), min(ONE, unpaid + item.unpaid))
    paid_leave = sum((w - u for w, u in by_day.values()), ZERO)
    unpaid_leave = sum((u for _, u in by_day.values()), ZERO)
    absent_lop = sum(
        (
            max(ZERO, ONE - by_day.get(day, (ZERO, ZERO))[0])
            for day in absent
            if first <= day <= last
        ),
        ZERO,
    )
    return paid_leave, unpaid_leave, absent_lop


def overtime_for(
    structure: Structure,
    settings: PaySettings,
    rates: Rates,
    facts: Facts,
    basis: int,
) -> OvertimeLine:
    minutes = sum(claim.minutes for claim in facts.claims)
    rate = max(facts.overtime_rate_bps, rates.overtime.minimum_bps)
    base = structure.basic if settings.overtime_base == "basic" else structure.gross
    if minutes == 0:
        return OvertimeLine(0, rate, settings.overtime_base, ZERO, ZERO, ())
    hourly = base / basis / (Decimal(settings.standard_day_minutes) / 60)
    amount = INR_RUPEE(hourly * minutes / 60 * rate / BPS)
    return OvertimeLine(
        minutes=minutes,
        rate_bps=rate,
        base=settings.overtime_base,
        hourly=hourly.quantize(Decimal("0.0001")),
        amount=amount,
        days=tuple(sorted(c.work_on.isoformat() for c in facts.claims)),
    )


def compute(inputs: Inputs) -> Slip:
    person, month, spec, settings = inputs.person, inputs.month, inputs.spec, inputs.settings
    rates, facts, earlier, adjustments = (
        inputs.rates,
        inputs.facts,
        inputs.earlier,
        inputs.adjustments,
    )
    structure = structure_of(person.annual_ctc, spec, rates)
    total_days = days_in(month)
    basis = total_days if settings.days_basis == "calendar" else settings.fixed_days
    employed = employed_days(person, month)
    outside = total_days - employed
    start = max(month, person.joined_on)
    end = min(last_day(month), person.left_on) if person.left_on else last_day(month)
    paid_leave, unpaid_leave, absent_lop = lop_days(facts.absent_days, facts.leave, (start, end))
    lop = unpaid_leave + absent_lop
    factor = max(ZERO, ONE - Decimal(outside) / total_days - lop / basis)
    basic = INR_RUPEE(structure.basic * factor)
    hra = INR_RUPEE(structure.hra * factor)
    special = INR_RUPEE(structure.special * factor)
    fixed = basic + hra + special
    arrears = sum((e.amount for e in adjustments.arrears), ZERO)
    overtime = overtime_for(structure, settings, rates, facts, basis)
    gross = fixed + overtime.amount + arrears
    pf = statutory.provident_fund(basic, rates.pf, spec.pf_on_full_basic)
    covered = statutory.esi_covered(earlier.esi_covered, structure.gross, rates.esi)
    wages = gross if rates.esi.include_overtime else gross - overtime.amount
    esi = statutory.employee_state_insurance(wages, covered, rates.esi)
    pt = statutory.professional_tax(gross, month.month, rates.professional_tax)
    regime = rates.tds_old if person.regime == "old" else rates.tds_new
    left = 1 if person.left_on else tax.months_left(month)
    projected = (
        earlier.taxable_gross + gross + structure.gross * (left - 1) + adjustments.perquisite * left
    )
    tds = tax.monthly_tds(projected, earlier.tds, left, regime, adjustments.declared)
    other = sum((e.amount for e in adjustments.deductions), ZERO)
    deductions = (
        Line("pf", "Provident fund (employee)", pf.employee),
        Line("esi", "ESI (employee)", esi.employee),
        Line("pt", f"Professional tax ({settings.state})", pt),
        Line("tds", f"Income tax (TDS, section {regime.section})", tds.monthly),
        *(Line("other", e.label, e.amount) for e in adjustments.deductions),
    )
    total = pf.employee + esi.employee + pt + tds.monthly + other
    reimbursed = sum((e.amount for e in adjustments.reimbursements), ZERO)
    earnings = [
        Line("basic", "Basic", basic),
        Line("hra", "House rent allowance", hra),
        Line("special", "Special allowance", special),
    ]
    if overtime.amount:
        earnings.append(Line("overtime", "Overtime", overtime.amount))
    earnings.extend(Line("arrears", f"Arrears: {e.label}", e.amount) for e in adjustments.arrears)
    gratuity_provision = INR_RUPEE(basic * spec.gratuity_bps_of_basic / BPS)
    employer = (
        Line("epf_employer", "Provident fund (employer)", pf.employer_epf),
        Line("eps_employer", "Pension scheme (employer)", pf.eps),
        Line("edli", "EDLI charges", pf.edli),
        Line("pf_admin", "PF administration charges", pf.admin),
        Line("esi_employer", "ESI (employer)", esi.employer),
        Line("gratuity", "Gratuity provision", gratuity_provision),
    )
    notes: list[str] = []
    if structure.lifted:
        notes.append("basic_lifted_to_wage_floor")
    if facts.missing_punch_days:
        notes.append("missing_punches")
    if person.annual_ctc <= 0:
        notes.append("no_salary_set")
    if gross - total + reimbursed < 0:
        notes.append("negative_net")
    return Slip(
        staff_id=person.staff_id,
        name=person.name,
        month=month,
        structure=structure,
        days=Days(
            calendar=total_days,
            basis=basis,
            outside=outside,
            present=facts.present_days,
            paid_leave=paid_leave,
            unpaid_leave=unpaid_leave,
            absent=absent_lop,
            lop=lop,
            paid=Decimal(total_days - outside) - lop,
            missing_punch=facts.missing_punch_days,
        ),
        factor=factor,
        earnings=tuple(earnings),
        lop_amount=structure.gross - fixed,
        overtime=overtime,
        arrears=adjustments.arrears,
        deductions=deductions,
        reimbursements=adjustments.reimbursements,
        employer=employer,
        gross=gross,
        fixed_gross=fixed,
        total_deductions=total,
        reimbursed=reimbursed,
        net=gross - total + reimbursed,
        pf=pf,
        esi=esi,
        esi_period=statutory.esi_period(month, rates.esi.period_starts)[0],
        pt=pt,
        tds=tds,
        regime=person.regime,
        rate_section=regime.section,
        state=settings.state,
        warnings=tuple(notes),
    )


def lines_record(lines: Sequence[Line]) -> list[dict[str, str]]:
    return [{"code": x.code, "label": x.label, "amount": text(x.amount)} for x in lines]


def entries_record(entries: Sequence[Entry]) -> list[dict[str, str]]:
    return [{"label": e.label, "amount": text(e.amount)} for e in entries]


def outputs(slip: Slip) -> dict[str, Any]:
    d = slip.days
    return {
        "days": {
            "calendar": d.calendar,
            "basis": d.basis,
            "outside": d.outside,
            "present": d.present,
            "paid_leave": text(d.paid_leave),
            "unpaid_leave": text(d.unpaid_leave),
            "absent": text(d.absent),
            "lop": text(d.lop),
            "paid": text(d.paid),
            "missing_punch": d.missing_punch,
        },
        "factor": f"{slip.factor:.6f}",
        "lop_amount": text(slip.lop_amount),
        "earnings": lines_record(slip.earnings),
        "deductions": lines_record(slip.deductions),
        "reimbursements": entries_record(slip.reimbursements),
        "employer": lines_record(slip.employer),
        "totals": {
            "gross": text(slip.gross),
            "fixed_gross": text(slip.fixed_gross),
            "deductions": text(slip.total_deductions),
            "reimbursed": text(slip.reimbursed),
            "net": text(slip.net),
        },
        "structure": structure_record(slip.structure),
        "warnings": list(slip.warnings),
    }


def structure_record(s: Structure) -> dict[str, Any]:
    return {
        "annual_ctc": text(s.annual_ctc),
        "monthly": text(s.monthly),
        "basic": text(s.basic),
        "hra": text(s.hra),
        "special": text(s.special),
        "gross": text(s.gross),
        "employer_pf": text(s.employer_pf),
        "gratuity": text(s.gratuity),
        "basic_bps": s.basic_bps,
        "lifted_to_wage_floor": s.lifted,
    }


def statutory_record(slip: Slip) -> dict[str, Any]:
    pf, esi, tds = slip.pf, slip.esi, slip.tds
    return {
        "pf": {
            "epf_wage": text(pf.epf_wage),
            "eps_wage": text(pf.eps_wage),
            "employee": text(pf.employee),
            "employer_total": text(pf.employer_total),
            "eps": text(pf.eps),
            "employer_epf": text(pf.employer_epf),
            "edli": text(pf.edli),
            "admin": text(pf.admin),
        },
        "esi": {
            "covered": esi.covered,
            "period_start": slip.esi_period.isoformat(),
            "wages": text(esi.wages),
            "employee": text(esi.employee),
            "employer": text(esi.employer),
        },
        "pt": {"state": slip.state, "amount": text(slip.pt)},
        "tds": {
            "section": slip.rate_section,
            "regime": slip.regime,
            "projected": text(tds.projected),
            "taxable_income": text(tds.taxable_income),
            "annual_tax": text(tds.annual_tax),
            "already_deducted": text(tds.already_deducted),
            "months_left": tds.months_left,
            "monthly": text(tds.monthly),
        },
    }


def inputs_record(inputs: Inputs, overtime: OvertimeLine) -> dict[str, Any]:
    person, spec, settings = inputs.person, inputs.spec, inputs.settings
    facts, earlier, adjustments = inputs.facts, inputs.earlier, inputs.adjustments
    return {
        "person": {
            "staff_id": person.staff_id,
            "name": person.name,
            "joined_on": person.joined_on.isoformat(),
            "left_on": person.left_on.isoformat() if person.left_on else None,
            "annual_ctc": text(person.annual_ctc),
            "regime": person.regime,
            "departments": list(person.departments),
            "employee_code": person.employee_code,
        },
        "structure_spec": {
            "basic_bps": spec.basic_bps,
            "hra_bps_of_basic": spec.hra_bps_of_basic,
            "gratuity_bps_of_basic": spec.gratuity_bps_of_basic,
            "pf_on_full_basic": spec.pf_on_full_basic,
            "salary_credit_day": spec.salary_credit_day,
        },
        "settings": settings_record(settings),
        "attendance": {
            "present_days": facts.present_days,
            "absent_days": sorted(d.isoformat() for d in facts.absent_days),
            "missing_punch_days": facts.missing_punch_days,
        },
        "leave": [
            {"day": x.day.isoformat(), "weight": text(x.weight), "unpaid": text(x.unpaid)}
            for x in sorted(facts.leave, key=lambda x: x.day)
        ],
        "overtime": {
            "claims": [
                {"work_on": c.work_on.isoformat(), "minutes": c.minutes}
                for c in sorted(facts.claims, key=lambda c: c.work_on)
            ],
            "minutes": overtime.minutes,
            "rate_bps": overtime.rate_bps,
            "attendance_rate_bps": facts.overtime_rate_bps,
            "base": overtime.base,
            "hourly": f"{overtime.hourly:.4f}",
            "amount": text(overtime.amount),
        },
        "arrears": entries_record(adjustments.arrears),
        "reimbursements": entries_record(adjustments.reimbursements),
        "other_deductions": entries_record(adjustments.deductions),
        "declared": text(adjustments.declared),
        "perquisite": text(adjustments.perquisite),
        "earlier": {
            "taxable_gross": text(earlier.taxable_gross),
            "tds": text(earlier.tds),
            "esi_covered": earlier.esi_covered,
        },
    }


def settings_record(settings: PaySettings) -> dict[str, Any]:
    return {
        "state": settings.state,
        "days_basis": settings.days_basis,
        "fixed_days": settings.fixed_days,
        "overtime_base": settings.overtime_base,
        "standard_day_minutes": settings.standard_day_minutes,
        "encash_leave": settings.encash_leave,
        "encashment_divisor": settings.encashment_divisor,
    }


@dataclass(frozen=True, slots=True)
class Known:
    gross: Decimal
    tds: Decimal
    esi_covered: bool | None = None
    esi_period: date | None = None


def earlier_for(
    inputs: Inputs, known: dict[date, Known], assumed_gross: Decimal
) -> tuple[Earlier, tuple[date, ...]]:
    month = inputs.month
    year = tax.financial_year(month)
    start = max(date(year, tax.FIRST_MONTH, 1), inputs.person.joined_on.replace(day=1))
    gross = ZERO
    deducted = ZERO
    assumed: list[date] = []
    covered: bool | None = None
    period = statutory.esi_period(month, inputs.rates.esi.period_starts)[0]
    day = start
    while day < month:
        found = known.get(day)
        if found is None:
            gross += assumed_gross
            assumed.append(day)
        else:
            gross += found.gross
            deducted += found.tds
            if found.esi_period == period and found.esi_covered is not None:
                covered = found.esi_covered
        day = next_month(day)
    return Earlier(gross, deducted, covered), tuple(assumed)
