from decimal import Decimal
from typing import cast

import pytest

from titlecrm.core.money import INR_RUPEE, INR_TEN, INR_UP, USD_CENTS, Rounding


@pytest.mark.parametrize(
    ("rule", "amount", "expected"),
    [
        (USD_CENTS, "1.005", "1.01"),
        (USD_CENTS, "-1.005", "-1.01"),
        (USD_CENTS, "13945.9", "13945.90"),
        (USD_CENTS, "-0.001", "0.00"),
        (INR_RUPEE, "2.5", "3"),
        (INR_RUPEE, "-2.5", "-3"),
        (INR_RUPEE, "2.49", "2"),
        (INR_UP, "812.01", "813"),
        (INR_UP, "812", "812"),
        (INR_TEN, "123455", "123460"),
        (INR_TEN, "123454.99", "123450"),
    ],
)
def test_rounding_rules(rule: Rounding, amount: str, expected: str) -> None:
    assert str(rule(Decimal(amount))) == expected


@pytest.mark.parametrize("amount", [1.005, 3, Decimal("NaN"), Decimal("Infinity")])
def test_rounding_refuses_anything_but_a_finite_decimal(amount: object) -> None:
    with pytest.raises(TypeError):
        USD_CENTS(cast("Decimal", amount))
