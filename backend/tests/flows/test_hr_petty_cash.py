from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.flows.hr import DENIED, HR, hr_fixture, ok, problem

__all__ = ["hr_fixture"]

D = Decimal
PETTY = "/api/petty-cash"
pytestmark = pytest.mark.usefixtures("jobs")


def entry(hr: HR, who: str, box: str, kind: str, amount: str, **extra: Any) -> Any:
    body = {"kind": kind, "what": extra.pop("what", "Courier"), "amount": amount, **extra}
    return hr.act(who).post(f"{PETTY}/boxes/{box}/entries/add", json=body)


def open_box(hr: HR) -> str:
    box = {
        "name": "Front desk",
        "custodian_staff_id": hr.member("asha"),
        "float_amount": "5000.00",
        "entry_limit": "1000.00",
    }
    assert problem(hr.act("asha").post(f"{PETTY}/boxes/add", json=box)) == DENIED
    made = ok(hr.act("admin").post(f"{PETTY}/boxes/add", json=box), 201)
    assert (made["custodian_name"], made["balance"], made["last_counted_on"]) == (
        "Asha Rao",
        "0.00",
        None,
    )
    assert problem(hr.act("admin").post(f"{PETTY}/boxes/add", json=box)) == (
        409,
        "petty_cash.name_taken",
    )
    return made["id"]


def record_the_week(hr: HR, box: str) -> None:
    hr.clock.set(date(2026, 10, 12), 10)
    assert problem(entry(hr, "asha", box, "credit", "900.00")) == DENIED
    ok(entry(hr, "admin", box, "credit", "1000.00", what="Top-up"), 201)
    ok(entry(hr, "admin", box, "credit", "1000.00", what="Top-up"), 201)
    assert problem(entry(hr, "admin", box, "credit", "3000.01"))[1] == "petty_cash.over_float"
    assert problem(entry(hr, "admin", box, "debit", "1000.01"))[1] == "petty_cash.over_limit"
    ok(entry(hr, "admin", box, "debit", "450.00", party="Blue Dart", receipt=True), 201)
    ok(entry(hr, "admin", box, "debit", "120.50", what="Tea"), 201)
    before = entry(hr, "admin", box, "debit", "10.00", occurred_on="2026-10-09")
    assert problem(before)[1] == "petty_cash.overdrawn_then"
    too_old = entry(hr, "admin", box, "debit", "10.00", occurred_on="2026-10-01")
    assert problem(too_old)[1] == "petty_cash.too_old"
    ahead = entry(hr, "admin", box, "debit", "10.00", occurred_on="2026-10-13")
    assert problem(ahead)[1] == "petty_cash.future"
    ledger = ok(hr.act("admin").get(f"{PETTY}/boxes/{box}/ledger"))
    rows = sorted(ledger, key=lambda r: r["voucher"])
    assert [(r["what"], r["balance_before"], r["balance_after"]) for r in rows] == [
        ("Top-up", "0.00", "1000.00"),
        ("Top-up", "1000.00", "2000.00"),
        ("Courier", "2000.00", "1550.00"),
        ("Tea", "1550.00", "1429.50"),
    ]
    shown = ok(hr.act("admin").get(f"{PETTY}/boxes/{box}"))
    assert (shown["balance"], shown["unvouched"]) == ("1429.50", 1)


async def test_a_box_records_vouchers_and_is_counted_blind_by_someone_other_than_the_custodian(
    hr: HR,
) -> None:
    box = open_box(hr)
    record_the_week(hr, box)
    hr.clock.set(date(2026, 10, 13), 17)
    keeper = hr.act("asha", "petty_cash.count").post(
        f"{PETTY}/boxes/{box}/counts/add", json={"counted": "1400.00"}
    )
    assert problem(keeper) == (403, "permissions.own_box")
    blind = hr.act("ben", "petty_cash.count").post(
        f"{PETTY}/boxes/{box}/counts/add", json={"counted": "1400.00", "note": "Coins short"}
    )
    counted = ok(blind, 201)
    assert (counted["expected"], counted["variance"], counted["counted_by_name"]) == (
        None,
        None,
        "Ben Thomas",
    )
    [seen] = ok(hr.act("admin").get(f"{PETTY}/boxes/{box}/counts"))
    assert (seen["expected"], seen["variance"], seen["counted_by_name"]) == (
        "1429.50",
        "-29.50",
        "Ben Thomas",
    )
    shown = ok(hr.act("admin").get(f"{PETTY}/boxes/{box}"))
    assert (shown["last_counted_on"], shown["last_counted_by_name"], shown["count_due"]) == (
        "2026-10-13",
        "Ben Thomas",
        False,
    )
    assert problem(hr.act("ben").get(f"{PETTY}/boxes")) == DENIED
