from dataclasses import dataclass
from decimal import ROUND_CEILING, ROUND_HALF_UP, Decimal


@dataclass(frozen=True, slots=True)
class Rounding:
    step: Decimal
    mode: str

    def __call__(self, amount: Decimal) -> Decimal:
        if not isinstance(amount, Decimal) or not amount.is_finite():
            raise TypeError(f"expected a finite Decimal, got {amount!r}")
        rounded = (amount / self.step).quantize(Decimal(1), rounding=self.mode) * self.step
        return rounded.copy_abs() if rounded.is_zero() else rounded


USD_CENTS = Rounding(Decimal("0.01"), ROUND_HALF_UP)
INR_RUPEE = Rounding(Decimal(1), ROUND_HALF_UP)
INR_UP = Rounding(Decimal(1), ROUND_CEILING)
INR_TEN = Rounding(Decimal(10), ROUND_HALF_UP)
ZERO = Decimal(0)
