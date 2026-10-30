from dataclasses import dataclass, replace
from datetime import date, timedelta
from decimal import Decimal

from titlecrm.core.money import INR_RUPEE
from titlecrm.modules.payroll.rules import pay
from titlecrm.modules.payroll.rules.rates import GratuitySpec

ZERO = Decimal(0)


@dataclass(frozen=True, slots=True)
class Service:
    years: int
    months: int
    days: int


@dataclass(frozen=True, slots=True)
class GratuityResult:
    service: Service
    eligible: bool
    counted_years: int
    uncapped: Decimal
    amount: Decimal
    capped: bool
    reason: str


@dataclass(frozen=True, slots=True)
class Settlement:
    slip: pay.Slip
    lines: tuple[pay.Line, ...]
    gratuity: GratuityResult
    encashed_days: Decimal
    encashment_rate: Decimal
    net: Decimal


def service_between(joined: date, last: date) -> Service:
    if last < joined:
        return Service(0, 0, 0)
    months = (last.year - joined.year) * 12 + last.month - joined.month
    anchor = _shift(joined, months)
    if anchor > last:
        months -= 1
        anchor = _shift(joined, months)
    return Service(months // 12, months % 12, (last - anchor).days)


def _shift(day: date, months: int) -> date:
    index = day.year * 12 + day.month - 1 + months
    year, month = divmod(index, 12)
    month += 1
    for dom in range(day.day, 0, -1):
        try:
            return date(year, month, dom)
        except ValueError:
            continue
    raise AssertionError


def gratuity(
    basic: Decimal, joined: date, last: date, spec: GratuitySpec, fixed_term: bool
) -> GratuityResult:
    served = service_between(joined, last + timedelta(days=1))
    need = spec.fixed_term_min_years if fixed_term else spec.min_years
    if served.years < need:
        return GratuityResult(served, False, 0, ZERO, ZERO, False, f"under {need} years of service")
    over = served.months > spec.round_up_after_months or (
        served.months == spec.round_up_after_months and served.days > 0
    )
    counted = served.years + (1 if over else 0)
    raw = INR_RUPEE(basic * spec.days_per_year / spec.divisor * counted)
    amount = min(raw, spec.ceiling)
    return GratuityResult(served, True, counted, raw, amount, raw > spec.ceiling, "")


@dataclass(frozen=True, slots=True)
class Leaving:
    inputs: pay.Inputs
    gratuity_spec: GratuitySpec
    encashable_days: Decimal
    fixed_term: bool
    salary_paid: bool = False


def settle(found: Leaving) -> Settlement:
    base = found.inputs
    person = base.person
    last_working_on = person.left_on
    if last_working_on is None:
        raise ValueError("a settlement needs the last working day")
    stripped = replace(base.adjustments, deductions=(), reimbursements=())
    slip = pay.compute(replace(base, adjustments=stripped))
    settings = base.settings
    rate = (
        INR_RUPEE(slip.structure.basic / settings.encashment_divisor)
        if settings.encashment_divisor
        else ZERO
    )
    days = found.encashable_days if settings.encash_leave else ZERO
    encashment = INR_RUPEE(rate * days)
    grat = gratuity(
        slip.structure.basic,
        person.joined_on,
        last_working_on,
        found.gratuity_spec,
        found.fixed_term,
    )
    adjustments = base.adjustments
    lines = (
        pay.Line(
            "salary",
            "Salary to the last working day"
            + (" (paid in the pay run)" if found.salary_paid else ""),
            ZERO if found.salary_paid else slip.gross,
        ),
        pay.Line(
            "deductions",
            "Deductions on that salary",
            ZERO if found.salary_paid else -slip.total_deductions,
        ),
        pay.Line("encashment", "Leave encashment", encashment),
        pay.Line("gratuity", "Gratuity", grat.amount),
        *(pay.Line("recovery", e.label, -e.amount) for e in adjustments.deductions),
        *(pay.Line("reimbursement", e.label, e.amount) for e in adjustments.reimbursements),
    )
    return Settlement(slip, lines, grat, days, rate, sum((x.amount for x in lines), ZERO))
