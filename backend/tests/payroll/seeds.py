import json
from datetime import date
from importlib import import_module

from titlecrm.modules.payroll.rules.rates import RateRow, Rates, resolve

SEEDS = import_module("migrations.versions.0037_payroll").SEEDS


def rows() -> list[RateRow]:
    return [
        RateRow(kind, state, date.fromisoformat(day), json.loads(body))
        for kind, state, day, body, _ in SEEDS
    ]


def rates(on: date, state: str = "Karnataka") -> Rates:
    found = resolve(rows(), on, state)
    assert isinstance(found, Rates), found
    return found
