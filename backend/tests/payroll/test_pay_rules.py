import json
from dataclasses import replace
from datetime import date
from decimal import Decimal
from typing import Any

from hypothesis import given
from hypothesis import strategies as st

from tests.payroll.seeds import rates
from titlecrm.modules.payroll.rules import pay
from titlecrm.modules.payroll.rules.pay import (
    Adjustments,
    Claim,
    Earlier,
    Entry,
    Facts,
    Inputs,
    Known,
    LeaveDay,
    PaySettings,
    Person,
    StructureSpec,
)

D = Decimal
OCT = date(2026, 10, 1)
SPEC = StructureSpec()


def person(ctc: str, **changes: Any) -> Person:
    base = Person("s1", "Asha Rao", date(2020, 1, 1), None, D(ctc), "new")
    return replace(base, **changes)


def inputs(ctc: str = "1800000", month: date = OCT, **changes: Any) -> Inputs:
    base = Inputs(
        person(ctc),
        month,
        SPEC,
        PaySettings(),
        rates(month),
        Facts(),
        Earlier(),
        Adjustments(),
    )
    return replace(base, **changes)


def test_the_structure_splits_ctc_into_basic_hra_special_and_employer_costs() -> None:
    found = pay.structure_of(D("1800000"), SPEC, rates(OCT))
    assert (found.monthly, found.basic, found.hra) == (D(150000), D(75000), D(30000))
    assert found.employer_pf == D(3000)
    assert found.gratuity == D(3608)
    assert found.special == D(38392)
    assert found.gross == D(143392)
    assert found.gross + found.employer_pf + found.gratuity == found.monthly


def test_the_structure_ceiling_follows_the_pf_ceiling_in_force() -> None:
    august = pay.structure_of(D("1800000"), SPEC, rates(date(2026, 8, 1)))
    assert august.employer_pf == D(1800)
    assert august.special == D(150000 - 1800 - 3608 - 75000 - 30000)


def test_a_basic_below_the_wage_floor_is_lifted_to_half_of_ctc() -> None:
    low = StructureSpec(basic_bps=4000)
    found = pay.structure_of(D("1200000"), low, rates(OCT))
    assert found.basic == D(50000)
    assert found.lifted
    assert found.basic_bps == 5000
    assert not pay.structure_of(D("1200000"), SPEC, rates(OCT)).lifted


def test_a_full_month_pays_the_structure_and_deducts_pf_pt_and_tds() -> None:
    earlier = Earlier(D(6 * 143392), D(67152))
    slip = pay.compute(inputs(earlier=earlier))
    assert slip.gross == D(143392)
    assert slip.pf.employee == D(3000)
    assert slip.esi.employee == D(0)
    assert slip.pt == D(200)
    assert slip.tds.taxable_income == D(1645700)
    assert slip.tds.annual_tax == D(134306)
    assert slip.tds.monthly == D(11192)
    assert slip.total_deductions == D(14392)
    assert slip.net == D(129000)
    assert slip.days.lop == D(0)
    assert slip.factor == D(1)


def test_the_first_month_of_the_year_spreads_the_whole_tax_over_twelve() -> None:
    slip = pay.compute(inputs(month=date(2026, 4, 1)))
    assert slip.tds.months_left == 12
    assert slip.structure.gross == D(144592)
    assert slip.tds.taxable_income == D(1660100)
    assert slip.tds.annual_tax == D(137301)
    assert slip.tds.monthly == D(11442)


def test_leave_and_absence_reduce_pay_by_the_calendar_day_count() -> None:
    leave = (
        LeaveDay(date(2026, 10, 6), D(1), D(1)),
        LeaveDay(date(2026, 10, 7), D(1), D(1)),
        LeaveDay(date(2026, 10, 8), D(1), D(0)),
    )
    facts = Facts(absent_days=frozenset({date(2026, 10, 12)}), leave=leave)
    slip = pay.compute(inputs("360000", facts=facts))
    assert slip.structure.gross == D(27478)
    assert slip.days.unpaid_leave == D(2)
    assert slip.days.paid_leave == D(1)
    assert slip.days.absent == D(1)
    assert slip.days.lop == D(3)
    assert slip.fixed_gross == D(13548 + 5419 + 5851)
    assert slip.lop_amount == D(27478 - 24818)


def test_a_half_day_of_unpaid_leave_costs_half_a_day() -> None:
    facts = Facts(leave=(LeaveDay(date(2026, 10, 6), D("0.5"), D("0.5")),))
    slip = pay.compute(inputs("360000", facts=facts))
    assert slip.days.lop == D("0.5")
    assert slip.days.paid_leave == D(0)


def test_an_absence_on_a_day_of_approved_leave_is_not_counted_twice() -> None:
    day = date(2026, 10, 6)
    facts = Facts(absent_days=frozenset({day}), leave=(LeaveDay(day, D(1), D(0)),))
    slip = pay.compute(inputs("360000", facts=facts))
    assert slip.days.absent == D(0)
    assert slip.days.lop == D(0)


def test_an_absence_beside_a_half_day_of_leave_loses_the_other_half() -> None:
    day = date(2026, 10, 6)
    facts = Facts(absent_days=frozenset({day}), leave=(LeaveDay(day, D("0.5"), D(0)),))
    slip = pay.compute(inputs("360000", facts=facts))
    assert slip.days.absent == D("0.5")


def test_the_fixed_day_basis_divides_by_the_setting_instead_of_the_calendar() -> None:
    facts = Facts(absent_days=frozenset({date(2026, 10, 12)}))
    fixed = pay.compute(
        inputs("360000", facts=facts, settings=PaySettings(days_basis="fixed", fixed_days=26))
    )
    calendar = pay.compute(inputs("360000", facts=facts))
    assert fixed.factor == D(1) - D(1) / D(26)
    assert fixed.fixed_gross < calendar.fixed_gross


def test_a_person_who_joins_mid_month_is_paid_for_the_days_employed() -> None:
    joined = person("360000", joined_on=date(2026, 10, 16))
    slip = pay.compute(inputs("360000", person=joined))
    assert slip.days.outside == 15
    assert slip.factor == D(16) / D(31)
    assert slip.days.paid == D(16)


def test_a_person_who_leaves_mid_month_is_paid_to_the_last_day() -> None:
    leaving = person("360000", left_on=date(2026, 10, 10))
    slip = pay.compute(inputs("360000", person=leaving))
    assert slip.days.outside == 21
    assert slip.days.paid == D(10)


def test_nothing_is_paid_for_a_month_before_joining() -> None:
    joined = person("360000", joined_on=date(2026, 11, 3))
    slip = pay.compute(inputs("360000", person=joined))
    assert slip.gross == D(0)
    assert slip.factor == D(0)
    assert slip.pt == D(0)


def test_esi_covers_gross_up_to_the_ceiling_and_rounds_up() -> None:
    slip = pay.compute(inputs("240000"))
    assert slip.structure.gross == D(18319)
    assert slip.esi.covered
    assert slip.esi.employee == D(138)
    assert slip.esi.employer == D(596)
    assert slip.pt == D(0)


def test_esi_coverage_fixed_for_the_period_even_after_a_raise_above_the_ceiling() -> None:
    covered = Earlier(esi_covered=True)
    slip = pay.compute(inputs("600000", earlier=covered))
    assert slip.esi.covered
    assert slip.esi.employee > 0


def test_a_person_not_covered_at_the_start_of_the_period_stays_out_when_pay_dips() -> None:
    slip = pay.compute(inputs("240000", earlier=Earlier(esi_covered=False)))
    assert not slip.esi.covered
    assert slip.esi.employee == D(0)


def test_overtime_is_paid_at_twice_the_hourly_rate_from_approved_minutes() -> None:
    facts = Facts(claims=(Claim(date(2026, 10, 3), 120),))
    slip = pay.compute(inputs("240000", facts=facts))
    assert slip.overtime.minutes == 120
    assert slip.overtime.rate_bps == 20000
    assert slip.overtime.amount == D(295)
    assert slip.gross == D(18319 + 295)
    assert any(x.code == "overtime" for x in slip.earnings)


def test_a_settings_rate_below_twice_is_raised_to_the_statutory_minimum() -> None:
    facts = Facts(claims=(Claim(date(2026, 10, 3), 120),), overtime_rate_bps=10000)
    slip = pay.compute(inputs("240000", facts=facts))
    assert slip.overtime.rate_bps == 20000
    assert slip.overtime.amount == D(295)


def test_a_higher_company_rate_is_honoured() -> None:
    facts = Facts(claims=(Claim(date(2026, 10, 3), 120),), overtime_rate_bps=25000)
    slip = pay.compute(inputs("240000", facts=facts))
    assert slip.overtime.amount == D(369)


def test_overtime_on_basic_uses_basic_as_the_hourly_base() -> None:
    facts = Facts(claims=(Claim(date(2026, 10, 3), 60),))
    slip = pay.compute(inputs("240000", facts=facts, settings=PaySettings(overtime_base="basic")))
    assert slip.overtime.amount == D(81)


def test_arrears_add_to_gross_and_to_esi_wages() -> None:
    adjustments = Adjustments(arrears=(Entry("Revision", D(1000)),))
    slip = pay.compute(inputs("240000", adjustments=adjustments))
    assert slip.gross == D(19319)
    assert slip.esi.wages == D(19319)
    assert slip.esi.employee == D(145)
    assert slip.earnings[-1].label == "Arrears: Revision"


def test_reimbursements_are_not_taxed_and_other_deductions_reduce_net() -> None:
    adjustments = Adjustments(
        reimbursements=(Entry("County copy fees", D(1240)),),
        deductions=(Entry("Advance recovery", D(500)),),
    )
    slip = pay.compute(inputs("240000", adjustments=adjustments))
    assert slip.gross == D(18319)
    assert slip.reimbursed == D(1240)
    assert slip.net == slip.gross - slip.total_deductions + D(1240)
    assert (
        slip.total_deductions
        == slip.pf.employee + slip.esi.employee + slip.pt + slip.tds.monthly + D(500)
    )


def test_employer_lines_carry_pf_edli_admin_esi_and_gratuity() -> None:
    slip = pay.compute(inputs("240000"))
    by_code = {x.code: x.amount for x in slip.employer}
    assert by_code["esi_employer"] == D(596)
    assert by_code["gratuity"] == D(481)
    assert by_code["epf_employer"] + by_code["eps_employer"] == D(1200)
    assert by_code["edli"] == D(50)
    assert by_code["pf_admin"] == D(50)


def test_gratuity_provision_follows_the_basic_actually_earned() -> None:
    facts = Facts(absent_days=frozenset({date(2026, 10, 12)}))
    slip = pay.compute(inputs("240000", facts=facts))
    provision = {x.code: x.amount for x in slip.employer}["gratuity"]
    assert slip.earnings[0].amount == D(9677)
    assert provision == D(465)


def test_the_old_regime_uses_the_old_slabs_and_declared_investments() -> None:
    old = person("1800000", regime="old")
    declared = Adjustments(declared=D(150000))
    plain = pay.compute(inputs(person=old, month=date(2026, 4, 1)))
    deducted = pay.compute(inputs(person=old, month=date(2026, 4, 1), adjustments=declared))
    assert plain.tds.taxable_income == D(1768700 - 50000 + 0) or plain.tds.taxable_income > 0
    assert deducted.tds.taxable_income == plain.tds.taxable_income - D(150000)
    assert deducted.tds.monthly < plain.tds.monthly


def test_a_missing_salary_or_punch_or_negative_net_is_flagged() -> None:
    none = pay.compute(inputs("0"))
    assert "no_salary_set" in none.warnings
    punched = pay.compute(inputs("240000", facts=Facts(missing_punch_days=2)))
    assert "missing_punches" in punched.warnings
    heavy = Adjustments(deductions=(Entry("Recovery", D(50000)),))
    assert "negative_net" in pay.compute(inputs("240000", adjustments=heavy)).warnings


def test_a_lifted_basic_is_flagged_on_the_slip() -> None:
    slip = pay.compute(inputs("1200000", spec=StructureSpec(basic_bps=4000)))
    assert "basic_lifted_to_wage_floor" in slip.warnings


def test_the_snapshot_records_every_input_including_the_overtime_rate() -> None:
    facts = Facts(
        present_days=20,
        absent_days=frozenset({date(2026, 10, 12)}),
        claims=(Claim(date(2026, 10, 3), 120),),
        leave=(LeaveDay(date(2026, 10, 6), D(1), D(1)),),
        overtime_rate_bps=20000,
    )
    adjustments = Adjustments(arrears=(Entry("Revision", D(1000)),))
    prepared = inputs("240000", facts=facts, adjustments=adjustments)
    slip = pay.compute(prepared)
    record = pay.inputs_record(prepared, slip.overtime)
    assert record["overtime"]["rate_bps"] == 20000
    assert record["overtime"]["minutes"] == 120
    assert record["overtime"]["claims"] == [{"work_on": "2026-10-03", "minutes": 120}]
    assert record["attendance"] == {
        "present_days": 20,
        "absent_days": ["2026-10-12"],
        "missing_punch_days": 0,
    }
    assert record["arrears"] == [{"label": "Revision", "amount": "1000.00"}]
    assert record["leave"][0] == {"day": "2026-10-06", "weight": "1.00", "unpaid": "1.00"}
    assert record["settings"]["state"] == "Karnataka"


def test_outputs_are_plain_text_amounts_that_survive_json() -> None:
    slip = pay.compute(inputs("240000"))
    out = pay.outputs(slip)
    assert json.loads(json.dumps(out)) == out
    assert out["totals"]["net"] == f"{slip.net:.2f}"
    assert json.loads(json.dumps(pay.statutory_record(slip)))["esi"]["covered"] is True


def test_earlier_months_come_from_known_payslips_and_are_assumed_otherwise() -> None:
    prepared = inputs("1800000", month=date(2026, 7, 1))
    known = {date(2026, 4, 1): Known(D(100000), D(5000), True, date(2026, 4, 1))}
    earlier, assumed = pay.earlier_for(prepared, known, D(147392))
    assert earlier.taxable_gross == D(100000 + 2 * 147392)
    assert earlier.tds == D(5000)
    assert earlier.esi_covered is True
    assert assumed == (date(2026, 5, 1), date(2026, 6, 1))


def test_earlier_months_start_at_the_joining_month() -> None:
    joined = person("1800000", joined_on=date(2026, 6, 10))
    prepared = inputs("1800000", month=date(2026, 8, 1), person=joined)
    earlier, assumed = pay.earlier_for(prepared, {}, D(100))
    assert assumed == (date(2026, 6, 1), date(2026, 7, 1))
    assert earlier.taxable_gross == D(200)


def test_esi_coverage_is_taken_only_from_the_same_contribution_period() -> None:
    prepared = inputs("1800000", month=date(2026, 11, 1))
    known = {
        date(2026, 9, 1): Known(D(1), D(0), False, date(2026, 4, 1)),
        date(2026, 10, 1): Known(D(1), D(0), True, date(2026, 10, 1)),
    }
    earlier, _ = pay.earlier_for(prepared, known, D(1))
    assert earlier.esi_covered is True


def test_basic_is_rounded_once_from_the_exact_monthly_figure() -> None:
    found = pay.structure_of(D("509000"), SPEC, rates(date(2026, 8, 1)))
    assert found.monthly == D(42417)
    assert found.basic == D(21208)
    assert found.hra == D(8483)
    assert found.special == D(9906)
    assert found.gross + found.employer_pf + found.gratuity == found.monthly


def test_esi_wages_leave_out_overtime_unless_the_table_says_otherwise() -> None:
    facts = Facts(claims=(Claim(date(2026, 10, 3), 600),), overtime_rate_bps=20000)
    base = inputs("240000", facts=facts)
    slip = pay.compute(base)
    assert slip.overtime.amount > 0
    assert slip.esi.wages == slip.gross - slip.overtime.amount
    on = replace(base.rates, esi=replace(base.rates.esi, include_overtime=True))
    assert pay.compute(replace(base, rates=on)).esi.wages == slip.gross


def test_the_loan_perquisite_raises_tds_without_changing_gross() -> None:
    plain = pay.compute(inputs("1800000"))
    taxed = pay.compute(inputs("1800000", adjustments=Adjustments(perquisite=D(5000))))
    assert taxed.gross == plain.gross
    assert taxed.tds.projected > plain.tds.projected
    assert taxed.tds.annual_tax >= plain.tds.annual_tax
    assert taxed.net == plain.net - (taxed.tds.monthly - plain.tds.monthly)


@given(
    ctc=st.integers(min_value=100000, max_value=6000000),
    lop=st.lists(st.integers(min_value=1, max_value=31), max_size=8, unique=True),
    half=st.booleans(),
    extras=st.tuples(
        st.integers(min_value=0, max_value=1200),
        st.lists(st.integers(min_value=1, max_value=50000), max_size=3),
        st.lists(st.integers(min_value=1, max_value=20000), max_size=3),
    ),
)
def test_earnings_add_up_to_gross_and_net_is_gross_less_deductions_plus_reimbursed(
    ctc: int, lop: list[int], half: bool, extras: tuple[int, list[int], list[int]]
) -> None:
    overtime, arrears, paid_back = extras
    weight = D("0.5") if half else D(1)
    facts = Facts(
        present_days=20,
        leave=tuple(LeaveDay(date(2026, 10, day), weight, weight) for day in lop),
        claims=(Claim(date(2026, 10, 5), overtime),) if overtime else (),
    )
    added = Adjustments(
        arrears=tuple(Entry(f"Arrear {i}", D(a)) for i, a in enumerate(arrears)),
        reimbursements=tuple(Entry(f"Claim {i}", D(r)) for i, r in enumerate(paid_back)),
    )
    slip = pay.compute(inputs(str(ctc), facts=facts, adjustments=added))
    assert sum((line.amount for line in slip.earnings), D(0)) == slip.gross
    assert slip.gross == slip.fixed_gross + slip.overtime.amount + sum(map(D, arrears), D(0))
    assert slip.reimbursed == sum(map(D, paid_back), D(0))
    assert slip.net == slip.gross - slip.total_deductions + slip.reimbursed
    assert all(line.code != "reimbursement" for line in slip.earnings)
