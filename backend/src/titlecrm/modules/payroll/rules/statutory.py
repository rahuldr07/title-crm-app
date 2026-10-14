from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from titlecrm.core.money import INR_RUPEE, INR_UP
from titlecrm.modules.payroll.rules.rates import EsiSpec, PfSpec, PtSpec

BPS = Decimal(10000)
ZERO = Decimal(0)
FEBRUARY = 2


@dataclass(frozen=True, slots=True)
class PfResult:
    epf_wage: Decimal
    eps_wage: Decimal
    employee: Decimal
    employer_total: Decimal
    eps: Decimal
    employer_epf: Decimal
    edli: Decimal
    admin: Decimal


@dataclass(frozen=True, slots=True)
class EsiResult:
    covered: bool
    wages: Decimal
    employee: Decimal
    employer: Decimal


def provident_fund(basic: Decimal, spec: PfSpec, on_full_basic: bool) -> PfResult:
    capped = min(basic, spec.ceiling)
    epf_wage = basic if on_full_basic else capped
    employer_total = INR_RUPEE(epf_wage * spec.employer_bps / BPS)
    eps = INR_RUPEE(capped * spec.eps_bps / BPS)
    return PfResult(
        epf_wage=epf_wage,
        eps_wage=capped,
        employee=INR_RUPEE(epf_wage * spec.employee_bps / BPS),
        employer_total=employer_total,
        eps=eps,
        employer_epf=employer_total - eps,
        edli=INR_RUPEE(capped * spec.edli_bps / BPS),
        admin=INR_RUPEE(epf_wage * spec.admin_bps / BPS),
    )


def esi_period(month: date, starts: tuple[int, ...]) -> tuple[date, date]:
    first = max((m for m in starts if m <= month.month), default=starts[-1])
    year = month.year if first <= month.month else month.year - 1
    begin = date(year, first, 1)
    later = [m for m in starts if m > first]
    if later:
        end_year, end_month = year, later[0] - 1
    else:
        end_year, end_month = year + 1, starts[0] - 1
    if end_month == 0:
        end_year, end_month = end_year - 1, 12
    return begin, date(end_year, end_month, 1)


def esi_covered(earlier: bool | None, structure_gross: Decimal, spec: EsiSpec) -> bool:
    if earlier is not None:
        return earlier
    return structure_gross <= spec.ceiling


def employee_state_insurance(wages: Decimal, covered: bool, spec: EsiSpec) -> EsiResult:
    if not covered or wages <= 0:
        return EsiResult(covered, wages, ZERO, ZERO)
    return EsiResult(
        covered,
        wages,
        INR_UP(wages * spec.employee_bps / BPS),
        INR_UP(wages * spec.employer_bps / BPS),
    )


def professional_tax(gross: Decimal, month: int, spec: PtSpec) -> Decimal:
    if gross <= 0:
        return ZERO
    found = spec.slabs[0]
    for slab in spec.slabs:
        if slab.start <= gross:
            found = slab
    return found.february if month == FEBRUARY else found.amount
