import json
from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.payroll.seeds import SEEDS, rates, rows
from titlecrm.core.refusal import Refusal, RefusalKind
from titlecrm.modules.payroll.rules import rates as rate_rules
from titlecrm.modules.payroll.rules.rates import RateRow

D = Decimal


def test_every_seeded_table_passes_its_own_validation() -> None:
    for kind, state, _, body, note in SEEDS:
        assert rate_rules.validate(kind, state, json.loads(body)) is None, (kind, state)
        assert note


def test_the_pf_ceiling_is_fifteen_thousand_until_17_september_2026() -> None:
    assert rates(date(2026, 9, 16)).pf.ceiling == D(15000)
    assert rates(date(2026, 9, 17)).pf.ceiling == D(25000)
    assert rates(date(2026, 10, 1)).pf.ceiling == D(25000)


def test_esi_seed_has_the_ceiling_rates_and_contribution_periods() -> None:
    esi = rates(date(2026, 10, 1)).esi
    assert (esi.ceiling, esi.employee_bps, esi.employer_bps, esi.period_starts) == (
        D(21000),
        75,
        325,
        (4, 10),
    )


def test_tds_naming_moves_to_section_392_from_1_april_2026() -> None:
    before, after = rates(date(2026, 3, 31)), rates(date(2026, 4, 1))
    assert (before.tds_new.section, before.tds_new.return_form) == ("192", "Form 24Q")
    assert (after.tds_new.section, after.tds_new.return_form, after.tds_new.certificate_form) == (
        "392",
        "Form 138",
        "Form 130",
    )
    assert after.tds_old.section == "392"


def test_wage_floor_and_overtime_minimum_are_seeded() -> None:
    found = rates(date(2026, 10, 1))
    assert found.wage.floor_bps == 5000
    assert found.overtime.minimum_bps == 20000


def test_a_date_before_any_row_is_refused_with_the_table_named() -> None:
    found = rate_rules.resolve(rows(), date(1999, 1, 1), "Karnataka")
    assert isinstance(found, Refusal)
    assert found.kind is RefusalKind.CONFLICT
    assert found.code == "payroll.rate_missing"


def test_an_unseeded_state_is_refused_naming_the_state() -> None:
    found = rate_rules.resolve(rows(), date(2026, 10, 1), "Goa")
    assert isinstance(found, Refusal)
    assert "Goa" in found.detail


def test_state_names_match_without_regard_to_case() -> None:
    assert rates(date(2026, 10, 1), "karnataka").professional_tax.slabs


def test_the_latest_row_in_force_wins() -> None:
    extra = [
        *rows(),
        RateRow("labour_code", None, date(2027, 1, 1), {"floor_bps": 6000}),
    ]
    now = rate_rules.resolve(extra, date(2026, 12, 31), "Karnataka")
    later = rate_rules.resolve(extra, date(2027, 1, 1), "Karnataka")
    assert isinstance(now, rate_rules.Rates)
    assert isinstance(later, rate_rules.Rates)
    assert (now.wage.floor_bps, later.wage.floor_bps) == (5000, 6000)


@pytest.mark.parametrize(
    ("kind", "state", "settings"),
    [
        ("nonsense", None, {}),
        ("pf", "Karnataka", {}),
        ("professional_tax", None, {"slabs": [{"from": "0", "amount": "0"}], "due_day": 10}),
        ("overtime", None, {"minimum_bps": 9999}),
        (
            "gratuity",
            None,
            {
                "min_years": 5,
                "fixed_term_min_years": 1,
                "days_per_year": 15,
                "divisor": 26,
                "ceiling": "1e999",
                "round_up_after_months": 6,
            },
        ),
        (
            "gratuity",
            None,
            {
                "min_years": 5,
                "fixed_term_min_years": 1,
                "days_per_year": 15,
                "divisor": 26,
                "ceiling": 10**40,
                "round_up_after_months": 6,
            },
        ),
        (
            "gratuity",
            None,
            {
                "min_years": 5,
                "fixed_term_min_years": 1,
                "days_per_year": 15,
                "divisor": 26,
                "ceiling": "NaN",
                "round_up_after_months": 6,
            },
        ),
        ("labour_code", None, {"floor_bps": True}),
        ("labour_code", None, {"floor_bps": 5000, "extra": 1}),
        ("gratuity", None, {"min_years": 5}),
        (
            "professional_tax",
            "Goa",
            {"slabs": [{"from": "10", "amount": "0"}], "due_day": 10},
        ),
        (
            "esi",
            None,
            {
                "wage_ceiling": "21000",
                "employee_bps": 75,
                "employer_bps": 325,
                "period_starts": [10, 4],
                "due_day": 15,
            },
        ),
    ],
)
def test_malformed_tables_are_refused(
    kind: str, state: str | None, settings: dict[str, Any]
) -> None:
    found = rate_rules.validate(kind, state, settings)
    assert isinstance(found, Refusal)
    assert found.kind is RefusalKind.INVALID
