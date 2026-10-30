from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.payroll.seeds import rates, rows
from titlecrm.modules.payroll.rules import pay, settlement
from titlecrm.modules.payroll.rules import rates as rate_rules
from titlecrm.modules.payroll.rules.pay import (
    Adjustments,
    Earlier,
    Entry,
    Facts,
    Inputs,
    PaySettings,
    Person,
    StructureSpec,
)
from titlecrm.modules.payroll.rules.settlement import Leaving

D = Decimal
SPEC = rate_rules.resolve_gratuity(rows(), date(2026, 10, 1))
assert isinstance(SPEC, rate_rules.GratuitySpec)


@pytest.mark.parametrize(
    ("joined", "last", "expected"),
    [
        (date(2020, 1, 1), date(2025, 1, 1), (5, 0, 0)),
        (date(2020, 1, 1), date(2024, 12, 31), (4, 11, 30)),
        (date(2020, 1, 31), date(2020, 2, 28), (0, 0, 28)),
        (date(2020, 1, 31), date(2020, 2, 29), (0, 1, 0)),
        (date(2020, 1, 31), date(2020, 3, 1), (0, 1, 1)),
        (date(2020, 3, 15), date(2026, 10, 14), (6, 6, 29)),
        (date(2026, 1, 1), date(2025, 1, 1), (0, 0, 0)),
    ],
)
def test_service_is_counted_in_whole_years_months_and_days(
    joined: date, last: date, expected: tuple[int, int, int]
) -> None:
    found = settlement.service_between(joined, last)
    assert (found.years, found.months, found.days) == expected


def test_no_gratuity_under_five_years() -> None:
    found = settlement.gratuity(D(50000), date(2020, 1, 1), date(2024, 12, 30), SPEC, False)
    assert not found.eligible
    assert found.amount == D(0)
    assert "5 years" in found.reason


def test_the_last_working_day_counts_as_service() -> None:
    found = settlement.gratuity(D(52000), date(2020, 1, 1), date(2024, 12, 31), SPEC, False)
    assert (found.service.years, found.service.months, found.service.days) == (5, 0, 0)
    assert found.eligible
    assert found.amount == D(150000)


def test_gratuity_at_exactly_five_years_is_fifteen_twenty_sixths_per_year() -> None:
    found = settlement.gratuity(D(52000), date(2020, 1, 1), date(2025, 1, 1), SPEC, False)
    assert found.eligible
    assert found.counted_years == 5
    assert found.amount == D(150000)


def test_more_than_six_months_in_the_last_year_rounds_the_year_up() -> None:
    six = settlement.gratuity(D(52000), date(2020, 1, 1), date(2025, 6, 30), SPEC, False)
    over = settlement.gratuity(D(52000), date(2020, 1, 1), date(2025, 7, 1), SPEC, False)
    assert six.counted_years == 5
    assert over.counted_years == 6
    assert over.amount == D(180000)


def test_gratuity_is_capped_at_the_statutory_ceiling() -> None:
    found = settlement.gratuity(D(300000), date(2000, 1, 1), date(2026, 1, 1), SPEC, False)
    assert found.uncapped == D(300000 * 15 / 26 * 26)
    assert found.amount == D(2000000)
    assert found.capped


def test_fixed_term_staff_qualify_after_one_year() -> None:
    ordinary = settlement.gratuity(D(52000), date(2024, 1, 1), date(2025, 2, 1), SPEC, False)
    fixed = settlement.gratuity(D(52000), date(2024, 1, 1), date(2025, 2, 1), SPEC, True)
    assert not ordinary.eligible
    assert fixed.eligible
    assert fixed.amount == D(30000)


def leaving(ctc: str, joined: date, last: date, **changes: Any) -> Leaving:
    person = Person("s1", "Asha Rao", joined, last, D(ctc), "new")
    base = Inputs(
        person,
        last.replace(day=1),
        StructureSpec(),
        PaySettings(),
        rates(last.replace(day=1)),
        Facts(),
        Earlier(),
        Adjustments(),
    )
    values: dict[str, Any] = {
        "inputs": base,
        "gratuity_spec": SPEC,
        "encashable_days": D(0),
        "fixed_term": False,
    }
    return Leaving(**{**values, **changes})


def test_final_settlement_pays_pro_rata_salary_encashment_and_gratuity() -> None:
    found = settlement.settle(
        leaving("1800000", date(2020, 1, 1), date(2026, 10, 14), encashable_days=D("6.5"))
    )
    assert found.slip.days.paid == D(14)
    assert pay.text(found.encashment_rate) == "2884.62"
    assert found.lines[2].amount == D(18750)
    assert found.gratuity.eligible
    assert found.gratuity.counted_years == 7
    assert found.net == sum((x.amount for x in found.lines), D(0))


def test_encashment_can_be_switched_off_in_the_settings() -> None:
    base = leaving("1800000", date(2020, 1, 1), date(2026, 10, 14), encashable_days=D(10))
    off = Leaving(
        pay.Inputs(
            base.inputs.person,
            base.inputs.month,
            base.inputs.spec,
            PaySettings(encash_leave=False),
            base.inputs.rates,
            base.inputs.facts,
            base.inputs.earlier,
            base.inputs.adjustments,
        ),
        SPEC,
        D(10),
        False,
    )
    assert settlement.settle(off).lines[2].amount == D(0)


def test_recoveries_reduce_and_additions_increase_the_amount_payable() -> None:
    base = leaving("1800000", date(2025, 1, 1), date(2026, 10, 14))
    adjustments = Adjustments(
        deductions=(Entry("Advance outstanding", D(20000)),),
        reimbursements=(Entry("Expenses owed", D(500)),),
    )
    changed = Leaving(
        pay.Inputs(
            base.inputs.person,
            base.inputs.month,
            base.inputs.spec,
            base.inputs.settings,
            base.inputs.rates,
            base.inputs.facts,
            base.inputs.earlier,
            adjustments,
        ),
        SPEC,
        D(0),
        False,
    )
    plain = settlement.settle(base)
    found = settlement.settle(changed)
    assert found.net == plain.net - D(20000) + D(500)
    labels = [x.label for x in found.lines]
    assert "Advance outstanding" in labels
    assert found.gratuity.amount == D(0)


def test_a_settlement_without_a_last_day_is_a_programming_error() -> None:
    base = leaving("1800000", date(2020, 1, 1), date(2026, 10, 14))
    person = Person("s1", "Asha Rao", date(2020, 1, 1), None, D(1800000), "new")
    broken = Leaving(
        pay.Inputs(
            person,
            base.inputs.month,
            base.inputs.spec,
            base.inputs.settings,
            base.inputs.rates,
            base.inputs.facts,
            base.inputs.earlier,
            base.inputs.adjustments,
        ),
        SPEC,
        D(0),
        False,
    )
    with pytest.raises(ValueError, match="last working day"):
        settlement.settle(broken)
