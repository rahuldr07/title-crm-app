from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from titlecrm.core.money import INR_RUPEE, INR_TEN
from titlecrm.modules.payroll.rules.rates import TaxSpec

BPS = Decimal(10000)
ZERO = Decimal(0)
FIRST_MONTH = 4


@dataclass(frozen=True, slots=True)
class TdsResult:
    projected: Decimal
    taxable_income: Decimal
    annual_tax: Decimal
    already_deducted: Decimal
    months_left: int
    monthly: Decimal


def financial_year(month: date) -> int:
    return month.year if month.month >= FIRST_MONTH else month.year - 1


def months_left(month: date) -> int:
    return 12 - ((month.month - FIRST_MONTH) % 12)


def quarter_of(month: date) -> int:
    return ((month.month - FIRST_MONTH) % 12) // 3 + 1


def quarter_months(year: int, quarter: int) -> tuple[date, ...]:
    first = 3 * (quarter - 1) + FIRST_MONTH
    return tuple(date(year + (m - 1) // 12, (m - 1) % 12 + 1, 1) for m in range(first, first + 3))


def slab_tax(income: Decimal, spec: TaxSpec) -> Decimal:
    tax = ZERO
    floor = ZERO
    for slab in spec.slabs:
        top = income if slab.upto is None else min(income, slab.upto)
        if top > floor:
            tax += (top - floor) * slab.rate_bps / BPS
        if slab.upto is None or income <= slab.upto:
            break
        floor = slab.upto
    return tax


def annual_tax(taxable_income: Decimal, spec: TaxSpec) -> Decimal:
    tax = slab_tax(taxable_income, spec)
    if taxable_income <= spec.rebate_limit:
        tax = ZERO
    elif spec.marginal_relief:
        tax = min(tax, taxable_income - spec.rebate_limit)
    return INR_RUPEE(tax + tax * spec.cess_bps / BPS)


def taxable_income(projected: Decimal, spec: TaxSpec, declared: Decimal) -> Decimal:
    reduction = spec.standard_deduction + (declared if spec.allows_declared else ZERO)
    return INR_TEN(max(ZERO, projected - reduction))


def monthly_tds(
    projected: Decimal, already_deducted: Decimal, left: int, spec: TaxSpec, declared: Decimal
) -> TdsResult:
    income = taxable_income(projected, spec, declared)
    tax = annual_tax(income, spec)
    return TdsResult(
        projected=projected,
        taxable_income=income,
        annual_tax=tax,
        already_deducted=already_deducted,
        months_left=left,
        monthly=max(ZERO, INR_RUPEE((tax - already_deducted) / left)),
    )
