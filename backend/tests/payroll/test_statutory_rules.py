from datetime import date
from decimal import Decimal

import pytest

from tests.payroll.seeds import rates
from titlecrm.modules.payroll.rules import statutory, tax

D = Decimal
OCT = date(2026, 10, 1)


def test_pf_is_capped_at_the_ceiling_in_force() -> None:
    old = rates(date(2026, 8, 1)).pf
    new = rates(OCT).pf
    assert statutory.provident_fund(D(20000), old, False).employee == D(1800)
    assert statutory.provident_fund(D(20000), new, False).employee == D(2400)
    assert statutory.provident_fund(D(30000), new, False).employee == D(3000)


def test_pf_on_full_basic_ignores_the_ceiling() -> None:
    new = rates(OCT).pf
    assert statutory.provident_fund(D(40000), new, True).employee == D(4800)


def test_pf_boundary_at_exactly_the_ceiling() -> None:
    new = rates(OCT).pf
    assert statutory.provident_fund(D(25000), new, False).employee == D(3000)
    assert statutory.provident_fund(D("25000.01"), new, False).employee == D(3000)


def test_epf_rounds_to_the_nearest_rupee_half_up() -> None:
    new = rates(OCT).pf
    assert statutory.provident_fund(D("1000.00"), new, False).employee == D(120)
    assert statutory.provident_fund(D("1004.16"), new, False).employee == D(120)
    assert statutory.provident_fund(D("1004.17"), new, False).employee == D(121)
    assert statutory.provident_fund(D("1012.50"), new, False).employee == D(122)


def test_pf_employer_share_splits_into_pension_and_epf() -> None:
    result = statutory.provident_fund(D(15000), rates(date(2026, 8, 1)).pf, False)
    assert result.employer_total == D(1800)
    assert result.eps == D(1250)
    assert result.employer_epf == D(550)
    assert result.edli == D(75)
    assert result.admin == D(75)


def test_pension_is_on_the_capped_wage_even_when_pf_is_on_full_basic() -> None:
    result = statutory.provident_fund(D(40000), rates(OCT).pf, True)
    assert result.eps == D(2083)
    assert result.employer_total == D(4800)
    assert result.employer_epf == D(4800) - D(2083)


@pytest.mark.parametrize(
    ("month", "begin", "end"),
    [
        (date(2026, 4, 1), date(2026, 4, 1), date(2026, 9, 1)),
        (date(2026, 9, 1), date(2026, 4, 1), date(2026, 9, 1)),
        (date(2026, 10, 1), date(2026, 10, 1), date(2027, 3, 1)),
        (date(2027, 1, 1), date(2026, 10, 1), date(2027, 3, 1)),
        (date(2027, 3, 1), date(2026, 10, 1), date(2027, 3, 1)),
        (date(2027, 4, 1), date(2027, 4, 1), date(2027, 9, 1)),
    ],
)
def test_esi_contribution_periods_are_april_to_september_and_october_to_march(
    month: date, begin: date, end: date
) -> None:
    assert statutory.esi_period(month, (4, 10)) == (begin, end)


def test_esi_ceiling_boundary_at_21000_for_a_new_period() -> None:
    spec = rates(OCT).esi
    assert statutory.esi_covered(None, D(21000), spec)
    assert not statutory.esi_covered(None, D("21000.01"), spec)


def test_esi_coverage_is_fixed_for_the_period_once_decided() -> None:
    spec = rates(OCT).esi
    assert statutory.esi_covered(True, D(30000), spec)
    assert not statutory.esi_covered(False, D(15000), spec)


def test_esi_rounds_up_to_the_next_rupee_for_both_shares() -> None:
    spec = rates(OCT).esi
    one = statutory.employee_state_insurance(D(20000), True, spec)
    assert (one.employee, one.employer) == (D(150), D(650))
    odd = statutory.employee_state_insurance(D(19001), True, spec)
    assert odd.employee == D(143)
    assert odd.employer == D(618)
    tiny = statutory.employee_state_insurance(D("1.00"), True, spec)
    assert tiny.employee == D(1)


def test_esi_is_nil_when_not_covered_or_nothing_earned() -> None:
    spec = rates(OCT).esi
    assert statutory.employee_state_insurance(D(20000), False, spec).employee == D(0)
    assert statutory.employee_state_insurance(D(0), True, spec).employee == D(0)


@pytest.mark.parametrize(
    ("gross", "month", "expected"),
    [
        (D(0), 10, D(0)),
        (D("24999.99"), 10, D(0)),
        (D(25000), 10, D(200)),
        (D(80000), 10, D(200)),
        (D(25000), 2, D(300)),
        (D("24999.99"), 2, D(0)),
    ],
)
def test_karnataka_professional_tax_exempts_under_25000(
    gross: Decimal, month: int, expected: Decimal
) -> None:
    spec = rates(OCT).professional_tax
    assert statutory.professional_tax(gross, month, spec) == expected


@pytest.mark.parametrize(
    ("gross", "expected"),
    [
        (D("15000"), D(0)),
        (D("15000.01"), D(150)),
        (D("20000"), D(150)),
        (D("20000.01"), D(200)),
    ],
)
def test_telangana_professional_tax_slab_edges(gross: Decimal, expected: Decimal) -> None:
    spec = rates(OCT, "Telangana").professional_tax
    assert statutory.professional_tax(gross, 6, spec) == expected


def test_a_month_has_the_right_quarter_and_months_left() -> None:
    assert [tax.months_left(date(2026, m, 1)) for m in (4, 5, 12, 1, 3)] == [12, 11, 4, 3, 1]
    assert [tax.quarter_of(date(2026, m, 1)) for m in (4, 6, 7, 10, 12, 1, 3)] == [
        1,
        1,
        2,
        3,
        3,
        4,
        4,
    ]
    assert tax.quarter_months(2026, 4) == (date(2027, 1, 1), date(2027, 2, 1), date(2027, 3, 1))
    assert tax.financial_year(date(2027, 3, 1)) == 2026
    assert tax.financial_year(date(2026, 4, 1)) == 2026


def test_new_regime_slabs_and_cess_on_a_mid_income() -> None:
    spec = rates(OCT).tds_new
    assert tax.slab_tax(D(1000000), spec) == D(40000)
    assert tax.annual_tax(D(1000000), spec) == D(0)
    assert tax.annual_tax(D(1500000), spec) == D(109200)
    assert tax.annual_tax(D(1600000), spec) == D(124800)


def test_new_regime_rebate_boundary_at_twelve_lakh() -> None:
    spec = rates(OCT).tds_new
    assert tax.annual_tax(D(1200000), spec) == D(0)
    assert tax.annual_tax(D(1200010), spec) == D(10)
    assert tax.annual_tax(D(1210000), spec) == D(10400)
    assert tax.annual_tax(D(1300000), spec) == D(78000)


def test_old_regime_slabs_rebate_and_no_marginal_relief() -> None:
    spec = rates(OCT).tds_old
    assert tax.annual_tax(D(500000), spec) == D(0)
    assert tax.annual_tax(D(500010), spec) == D(13002)
    assert tax.annual_tax(D(600000), spec) == D(33800)
    assert tax.annual_tax(D(1200000), spec) == D(179400)


def test_taxable_income_rounds_to_the_nearest_ten_after_deductions() -> None:
    new = rates(OCT).tds_new
    old = rates(OCT).tds_old
    assert tax.taxable_income(D(1000004), new, D(0)) == D(925000)
    assert tax.taxable_income(D(1000005), new, D(0)) == D(925010)
    assert tax.taxable_income(D(1000000), new, D(0)) == D(925000)
    assert tax.taxable_income(D(1000000), old, D(150000)) == D(800000)
    assert tax.taxable_income(D(1000000), new, D(150000)) == D(925000)
    assert tax.taxable_income(D(50000), new, D(0)) == D(0)
    assert tax.taxable_income(D(925004), old, D(0)) == D(875000)


def test_tax_rounds_to_the_nearest_rupee() -> None:
    spec = rates(OCT).tds_old
    assert tax.annual_tax(D(520010), spec) == D(17162)


def test_monthly_tds_spreads_what_is_left_over_the_months_left() -> None:
    spec = rates(OCT).tds_new
    first = tax.monthly_tds(D(1800000), D(0), 12, spec, D(0))
    assert first.taxable_income == D(1725000)
    assert first.annual_tax == tax.annual_tax(D(1725000), spec)
    assert first.monthly == (first.annual_tax / 12).quantize(D(1), rounding="ROUND_HALF_UP")
    later = tax.monthly_tds(D(1800000), first.annual_tax / 2, 6, spec, D(0))
    assert later.monthly == ((first.annual_tax / 2) / 6).quantize(D(1), rounding="ROUND_HALF_UP")


def test_monthly_tds_never_goes_negative_after_over_deduction() -> None:
    spec = rates(OCT).tds_new
    result = tax.monthly_tds(D(500000), D(99999), 3, spec, D(0))
    assert result.monthly == D(0)


def test_declared_investments_count_only_in_the_old_regime() -> None:
    new, old = rates(OCT).tds_new, rates(OCT).tds_old
    assert tax.taxable_income(D(1000000), new, D(100000)) == D(925000)
    assert tax.taxable_income(D(1000000), old, D(100000)) == D(850000)
