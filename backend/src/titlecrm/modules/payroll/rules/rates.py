from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

from titlecrm.core.refusal import Refusal, RefusalKind

PF = "pf"
ESI = "esi"
PROFESSIONAL_TAX = "professional_tax"
TDS_NEW = "tds_new"
TDS_OLD = "tds_old"
GRATUITY = "gratuity"
LABOUR_CODE = "labour_code"
OVERTIME = "overtime"
KINDS = (PF, ESI, PROFESSIONAL_TAX, TDS_NEW, TDS_OLD, GRATUITY, LABOUR_CODE, OVERTIME)
MOST_MONEY = Decimal(10) ** 9
MOST_TEXT = 40
MOST_ENTRIES = 30
MONTHS = 12


class Bad(Exception):
    pass


@dataclass(frozen=True, slots=True)
class RateRow:
    kind: str
    state: str | None
    effective_on: date
    settings: Mapping[str, Any]


@dataclass(frozen=True, slots=True)
class PfSpec:
    ceiling: Decimal
    employee_bps: int
    employer_bps: int
    eps_bps: int
    edli_bps: int
    admin_bps: int
    due_day: int


@dataclass(frozen=True, slots=True)
class EsiSpec:
    ceiling: Decimal
    employee_bps: int
    employer_bps: int
    period_starts: tuple[int, ...]
    due_day: int
    include_overtime: bool = False


@dataclass(frozen=True, slots=True)
class PtSlab:
    start: Decimal
    amount: Decimal
    february: Decimal


@dataclass(frozen=True, slots=True)
class PtSpec:
    slabs: tuple[PtSlab, ...]
    due_day: int


@dataclass(frozen=True, slots=True)
class TaxSlab:
    upto: Decimal | None
    rate_bps: int


@dataclass(frozen=True, slots=True)
class TaxSpec:
    standard_deduction: Decimal
    slabs: tuple[TaxSlab, ...]
    rebate_limit: Decimal
    marginal_relief: bool
    cess_bps: int
    allows_declared: bool
    section: str
    return_form: str
    certificate_form: str
    due_day: int


@dataclass(frozen=True, slots=True)
class GratuitySpec:
    min_years: int
    fixed_term_min_years: int
    days_per_year: int
    divisor: int
    ceiling: Decimal
    round_up_after_months: int


@dataclass(frozen=True, slots=True)
class WageSpec:
    floor_bps: int


@dataclass(frozen=True, slots=True)
class OvertimeSpec:
    minimum_bps: int


@dataclass(frozen=True, slots=True)
class Rates:
    pf: PfSpec
    esi: EsiSpec
    professional_tax: PtSpec
    tds_new: TaxSpec
    tds_old: TaxSpec
    wage: WageSpec
    overtime: OvertimeSpec
    sources: tuple[tuple[str, str | None, date], ...]


def _only(settings: Mapping[str, Any], keys: set[str]) -> None:
    extra = set(settings) - keys
    missing = keys - set(settings)
    if extra or missing:
        names = ", ".join(sorted(extra | missing))
        raise Bad(f"these settings are unknown or missing: {names}")


def _whole(settings: Mapping[str, Any], key: str, low: int, high: int) -> int:
    found = settings.get(key)
    if isinstance(found, bool) or not isinstance(found, int) or not low <= found <= high:
        raise Bad(f"{key} is a whole number from {low} to {high}")
    return found


def _money(found: object, key: str) -> Decimal:
    if isinstance(found, bool) or not isinstance(found, int | str):
        raise Bad(f"{key} is an amount in rupees")
    try:
        amount = Decimal(found)
        exact = amount.is_finite() and amount == amount.quantize(Decimal("0.01"))
    except InvalidOperation:
        raise Bad(f"{key} is an amount in rupees") from None
    if not exact:
        raise Bad(f"{key} has at most two decimal places")
    if not 0 <= amount <= MOST_MONEY:
        raise Bad(f"{key} is between 0 and {MOST_MONEY}")
    return amount


def _flag(settings: Mapping[str, Any], key: str) -> bool:
    found = settings.get(key)
    if not isinstance(found, bool):
        raise Bad(f"{key} is true or false")
    return found


def _word(settings: Mapping[str, Any], key: str) -> str:
    found = settings.get(key)
    if not isinstance(found, str) or not 1 <= len(found) <= MOST_TEXT or "\x00" in found:
        raise Bad(f"{key} is a short piece of text")
    return found


def _list(settings: Mapping[str, Any], key: str) -> list[Mapping[str, Any]]:
    found = settings.get(key)
    if not isinstance(found, list) or not 1 <= len(found) <= MOST_ENTRIES:
        raise Bad(f"{key} is a list of 1 to {MOST_ENTRIES} entries")
    if not all(isinstance(item, dict) for item in found):
        raise Bad(f"each entry of {key} is an object")
    return found


def _pf(settings: Mapping[str, Any]) -> PfSpec:
    _only(
        settings,
        {
            "wage_ceiling",
            "employee_bps",
            "employer_bps",
            "eps_bps",
            "edli_bps",
            "admin_bps",
            "due_day",
        },
    )
    spec = PfSpec(
        _money(settings["wage_ceiling"], "wage_ceiling"),
        _whole(settings, "employee_bps", 0, 10000),
        _whole(settings, "employer_bps", 0, 10000),
        _whole(settings, "eps_bps", 0, 10000),
        _whole(settings, "edli_bps", 0, 10000),
        _whole(settings, "admin_bps", 0, 10000),
        _whole(settings, "due_day", 1, 28),
    )
    if spec.ceiling <= 0:
        raise Bad("wage_ceiling is more than zero")
    if spec.eps_bps > spec.employer_bps:
        raise Bad("eps_bps cannot be more than employer_bps")
    return spec


def _esi(settings: Mapping[str, Any]) -> EsiSpec:
    _only(
        {k: v for k, v in settings.items() if k != "include_overtime"},
        {"wage_ceiling", "employee_bps", "employer_bps", "period_starts", "due_day"},
    )
    include = settings.get("include_overtime", False)
    if not isinstance(include, bool):
        raise Bad("include_overtime is true or false")
    starts = settings["period_starts"]
    if (
        not isinstance(starts, list)
        or not starts
        or not all(
            isinstance(m, int) and not isinstance(m, bool) and 1 <= m <= MONTHS for m in starts
        )
        or starts != sorted(set(starts))
    ):
        raise Bad("period_starts is a rising list of month numbers")
    ceiling = _money(settings["wage_ceiling"], "wage_ceiling")
    if ceiling <= 0:
        raise Bad("wage_ceiling is more than zero")
    return EsiSpec(
        ceiling,
        _whole(settings, "employee_bps", 0, 10000),
        _whole(settings, "employer_bps", 0, 10000),
        tuple(starts),
        _whole(settings, "due_day", 1, 28),
        include,
    )


def _professional_tax(settings: Mapping[str, Any]) -> PtSpec:
    _only(settings, {"slabs", "due_day"})
    slabs: list[PtSlab] = []
    for entry in _list(settings, "slabs"):
        if not set(entry) <= {"from", "amount", "february"} or not {"from", "amount"} <= set(entry):
            raise Bad("each slab has from, amount and optionally february")
        amount = _money(entry["amount"], "amount")
        february = _money(entry["february"], "february") if "february" in entry else amount
        slabs.append(PtSlab(_money(entry["from"], "from"), amount, february))
    starts = [slab.start for slab in slabs]
    if starts[0] != 0 or starts != sorted(set(starts)):
        raise Bad("slabs start at 0 and rise")
    return PtSpec(tuple(slabs), _whole(settings, "due_day", 1, 28))


def _tax(settings: Mapping[str, Any]) -> TaxSpec:
    _only(
        settings,
        {
            "standard_deduction",
            "slabs",
            "rebate_limit",
            "marginal_relief",
            "cess_bps",
            "allows_declared",
            "section",
            "return_form",
            "certificate_form",
            "due_day",
        },
    )
    slabs: list[TaxSlab] = []
    for entry in _list(settings, "slabs"):
        if set(entry) != {"upto", "rate_bps"}:
            raise Bad("each slab has upto and rate_bps")
        upto = None if entry["upto"] is None else _money(entry["upto"], "upto")
        slabs.append(TaxSlab(upto, _whole(entry, "rate_bps", 0, 10000)))
    bounds = [slab.upto for slab in slabs[:-1]]
    if (
        slabs[-1].upto is not None
        or any(b is None for b in bounds)
        or [b for b in bounds if b is not None] != sorted({b for b in bounds if b is not None})
    ):
        raise Bad("slab limits rise and the last one is open (null)")
    return TaxSpec(
        _money(settings["standard_deduction"], "standard_deduction"),
        tuple(slabs),
        _money(settings["rebate_limit"], "rebate_limit"),
        _flag(settings, "marginal_relief"),
        _whole(settings, "cess_bps", 0, 10000),
        _flag(settings, "allows_declared"),
        _word(settings, "section"),
        _word(settings, "return_form"),
        _word(settings, "certificate_form"),
        _whole(settings, "due_day", 1, 28),
    )


def _gratuity(settings: Mapping[str, Any]) -> GratuitySpec:
    _only(
        settings,
        {
            "min_years",
            "fixed_term_min_years",
            "days_per_year",
            "divisor",
            "ceiling",
            "round_up_after_months",
        },
    )
    return GratuitySpec(
        _whole(settings, "min_years", 0, 50),
        _whole(settings, "fixed_term_min_years", 0, 50),
        _whole(settings, "days_per_year", 1, 31),
        _whole(settings, "divisor", 1, 31),
        _money(settings["ceiling"], "ceiling"),
        _whole(settings, "round_up_after_months", 1, 12),
    )


def _wage(settings: Mapping[str, Any]) -> WageSpec:
    _only(settings, {"floor_bps"})
    return WageSpec(_whole(settings, "floor_bps", 0, 10000))


def _overtime(settings: Mapping[str, Any]) -> OvertimeSpec:
    _only(settings, {"minimum_bps"})
    return OvertimeSpec(_whole(settings, "minimum_bps", 10000, 100000))


PARSERS: dict[str, Any] = {
    PF: _pf,
    ESI: _esi,
    PROFESSIONAL_TAX: _professional_tax,
    TDS_NEW: _tax,
    TDS_OLD: _tax,
    GRATUITY: _gratuity,
    LABOUR_CODE: _wage,
    OVERTIME: _overtime,
}


def validate(kind: str, state: str | None, settings: Mapping[str, Any]) -> Refusal | None:
    if kind not in PARSERS:
        return Refusal(RefusalKind.INVALID, "payroll.rate_kind", f"{kind} is not a rate table.")
    if (kind == PROFESSIONAL_TAX) != (state is not None):
        return Refusal(
            RefusalKind.INVALID,
            "payroll.rate_state",
            "Professional tax names its state, and no other table does.",
        )
    try:
        PARSERS[kind](settings)
    except Bad as error:
        return Refusal(RefusalKind.INVALID, "payroll.rate_settings", str(error))
    return None


def pick(rows: Sequence[RateRow], kind: str, on: date, state: str | None = None) -> RateRow | None:
    best: RateRow | None = None
    for row in rows:
        if row.kind != kind or row.effective_on > on:
            continue
        if state is not None and (row.state or "").casefold() != state.casefold():
            continue
        if best is None or row.effective_on > best.effective_on:
            best = row
    return best


def _missing(kind: str, on: date, state: str | None = None) -> Refusal:
    where = f" for {state}" if state else ""
    return Refusal(
        RefusalKind.CONFLICT,
        "payroll.rate_missing",
        f"There is no {kind.replace('_', ' ')} rate{where} in force on {on.isoformat()}."
        " Add one under the statutory rates.",
    )


def resolve(rows: Sequence[RateRow], on: date, state: str) -> Rates | Refusal:
    found: dict[str, RateRow] = {}
    for kind in (PF, ESI, TDS_NEW, TDS_OLD, OVERTIME):
        row = pick(rows, kind, on)
        if row is None:
            return _missing(kind, on)
        found[kind] = row
    pt = pick(rows, PROFESSIONAL_TAX, on, state)
    if pt is None:
        return _missing(PROFESSIONAL_TAX, on, state)
    wage = pick(rows, LABOUR_CODE, on)
    try:
        specs = {kind: PARSERS[kind](row.settings) for kind, row in found.items()}
        pt_spec = _professional_tax(pt.settings)
        wage_spec = _wage(wage.settings) if wage else WageSpec(0)
    except Bad as error:
        return Refusal(RefusalKind.CONFLICT, "payroll.rate_settings", str(error))
    used = [*found.values(), pt, *([wage] if wage else [])]
    return Rates(
        specs[PF],
        specs[ESI],
        pt_spec,
        specs[TDS_NEW],
        specs[TDS_OLD],
        wage_spec,
        specs[OVERTIME],
        tuple(sorted((r.kind, r.state, r.effective_on) for r in used)),
    )


def resolve_gratuity(rows: Sequence[RateRow], on: date) -> GratuitySpec | Refusal:
    row = pick(rows, GRATUITY, on)
    if row is None:
        return _missing(GRATUITY, on)
    try:
        return _gratuity(row.settings)
    except Bad as error:
        return Refusal(RefusalKind.CONFLICT, "payroll.rate_settings", str(error))
