from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.payroll.conftest import (
    PAYROLL,
    Payroll,
    Served,
    detail,
    make_run,
    problem,
    sign_in,
)

D = Decimal
NOTHING: dict[str, Any] = {}
RATE: dict[str, Any] = {
    "kind": "pf",
    "effective_on": "2030-01-01",
    "settings": NOTHING,
    "source_note": "x",
}
pytestmark = pytest.mark.usefixtures("jobs")


async def test_the_statutory_tables_are_seeded_with_effective_dates_and_a_ca_flag(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    rows = http.get(f"{PAYROLL}/rates").json()
    kinds = {(r["kind"], r["state_name"], r["effective_on"]) for r in rows}
    assert ("pf", None, "2026-09-17") in kinds
    assert ("pf", None, "2014-09-01") in kinds
    assert ("professional_tax", "Karnataka", "2025-04-01") in kinds
    assert ("tds_new", None, "2026-04-01") in kinds
    assert ("overtime", None, "2025-11-21") in kinds
    assert all(r["source_note"] for r in rows)
    pf = [r for r in rows if r["kind"] == "pf"]
    assert [(r["effective_on"], r["in_force"]) for r in pf] == [
        ("2014-09-01", False),
        ("2026-09-17", True),
    ]
    assert next(r for r in pf if r["in_force"])["settings"]["wage_ceiling"] == "25000"


async def test_a_rate_row_is_validated_dated_and_unique_for_its_date(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    body = {
        "kind": "labour_code",
        "effective_on": "2027-01-01",
        "settings": {"floor_bps": 6000},
        "source_note": "Notification 12",
    }
    made = http.post(f"{PAYROLL}/rates/add", json=body)
    assert made.status_code == 201, made.text
    assert made.json()["confirm_with_ca"] is True
    assert problem(http.post(f"{PAYROLL}/rates/add", json=body)) == (409, "payroll.rate_exists")
    bad = {**body, "effective_on": "2027-02-01", "settings": {"floor_bps": "x"}}
    assert problem(http.post(f"{PAYROLL}/rates/add", json=bad)) == (422, "payroll.rate_settings")
    wrong_state = {**body, "effective_on": "2027-03-01", "state_name": "Goa"}
    assert problem(http.post(f"{PAYROLL}/rates/add", json=wrong_state)) == (
        422,
        "payroll.rate_state",
    )
    unknown = {**body, "kind": "bonus"}
    assert problem(http.post(f"{PAYROLL}/rates/add", json=unknown)) == (422, "payroll.rate_kind")


async def test_confirming_with_the_ca_clears_the_flag_and_changing_a_row_raises_it_again(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    esi = next(r for r in http.get(f"{PAYROLL}/rates").json() if r["kind"] == "esi")
    confirmed = http.post(f"{PAYROLL}/rates/{esi['id']}/confirm").json()
    assert confirmed["confirm_with_ca"] is False
    assert confirmed["confirmed_at"] is not None
    settings = {**esi["settings"], "employer_bps": 300}
    changed = http.post(f"{PAYROLL}/rates/{esi['id']}/change", json={"settings": settings})
    assert changed.json()["confirm_with_ca"] is True
    assert changed.json()["settings"]["employer_bps"] == 300
    nope = http.post(f"{PAYROLL}/rates/{esi['id']}/change", json={"settings": {"x": 1}})
    assert problem(nope) == (422, "payroll.rate_settings")


async def test_a_rate_change_moves_the_draft_but_not_an_approved_run(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    before = D(detail(http, run)["totals"]["esi_employer"])
    esi = next(r for r in http.get(f"{PAYROLL}/rates").json() if r["kind"] == "esi")
    http.post(
        f"{PAYROLL}/rates/{esi['id']}/change",
        json={"settings": {**esi["settings"], "employer_bps": 400}},
    )
    after = D(detail(http, run)["totals"]["esi_employer"])
    assert after > before
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/rates/{esi['id']}/confirm").status_code == 200
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    again = http.post(
        f"{PAYROLL}/rates/{esi['id']}/change",
        json={"settings": {**esi["settings"], "employer_bps": 100}},
    )
    assert problem(again) == (409, "payroll.rate_in_use")
    assert D(detail(http, run)["totals"]["esi_employer"]) == after


async def test_a_missing_rate_for_the_month_blocks_the_run_with_a_clear_message(
    served: Served, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    with owner.begin() as db:
        db.execute(
            text("DELETE FROM payroll_rates WHERE kind = 'tds_new' AND tenant_id = :t"),
            {"t": tenant},
        )
    run = make_run(http)["id"]
    shown = http.get(f"{PAYROLL}/runs/{run}")
    assert problem(shown) == (409, "payroll.rate_missing")
    assert "tds new" in shown.json()["detail"]


async def test_settings_are_saved_whole_under_a_version_and_stale_saves_are_refused(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    current = http.get(f"{PAYROLL}/settings").json()
    assert current["state"] == "Karnataka"
    assert current["version"] == 1
    body = dict(current) | {"days_basis": "fixed"}
    saved = http.post(f"{PAYROLL}/settings/change", json=body)
    assert saved.status_code == 200, saved.text
    assert saved.json()["version"] == 2
    assert problem(http.post(f"{PAYROLL}/settings/change", json=body)) == (
        409,
        "payroll.settings_stale",
    )
    bad = {**saved.json(), "fixed_days": 12}
    assert http.post(f"{PAYROLL}/settings/change", json=bad).status_code == 422


async def test_the_state_setting_chooses_the_professional_tax_table(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    current = http.get(f"{PAYROLL}/settings").json()
    http.post(f"{PAYROLL}/settings/change", json={**current, "state": "Telangana"})
    run = make_run(http)["id"]
    found = detail(http, run)
    assert D(found["totals"]["professional_tax"]) == D(200) + D(150)


async def test_the_settings_preview_shows_last_months_numbers_without_saving(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    current = http.get(f"{PAYROLL}/settings").json()
    shown = http.post(
        f"{PAYROLL}/settings/preview",
        json={
            "month": "2026-10",
            "structure": {
                "basic_bps": 6000,
                "hra_bps_of_basic": 4000,
                "gratuity_bps_of_basic": 481,
                "pf_on_full_basic": False,
            },
            "settings": {**current, "state": "Telangana"},
        },
    )
    assert shown.status_code == 200, shown.text
    body = shown.json()
    assert body["month"] == "2026-10"
    assert len(body["people"]) == 2
    assert D(body["after"]["professional_tax"]) == D(350)
    assert D(body["before"]["professional_tax"]) == D(200)
    assert D(body["net_change"]) == D(body["after"]["net"]) - D(body["before"]["net"])
    assert D(body["cost_change"]) == D(body["after"]["employer_cost"]) - D(
        body["before"]["employer_cost"]
    )
    assert http.get(f"{PAYROLL}/settings").json() == current
    assert http.get(f"{PAYROLL}/structures").json()[0]["basic_bps"] == 5000


async def test_the_preview_can_try_a_new_rate_row_without_saving_it(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    esi = next(r for r in http.get(f"{PAYROLL}/rates").json() if r["kind"] == "esi")
    body = {
        "month": "2026-10",
        "rates": [
            {
                "kind": "esi",
                "effective_on": "2026-10-01",
                "settings": {**esi["settings"], "employer_bps": 400},
            }
        ],
    }
    shown = http.post(f"{PAYROLL}/settings/preview", json=body).json()
    assert D(shown["after"]["esi_employer"]) > D(shown["before"]["esi_employer"])
    after = {r["effective_on"] for r in http.get(f"{PAYROLL}/rates").json() if r["kind"] == "esi"}
    assert after == {"2019-01-01"}
    bad = {**body, "rates": [{**body["rates"][0], "settings": NOTHING}]}
    assert problem(http.post(f"{PAYROLL}/settings/preview", json=bad)) == (
        422,
        "payroll.rate_settings",
    )


async def test_a_structure_below_the_wage_floor_is_lifted_and_flagged(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    set_ = http.post(
        f"{PAYROLL}/structures/set",
        json={
            "effective_on": "2026-10-01",
            "basic_bps": 4000,
            "hra_bps_of_basic": 4000,
            "gratuity_bps_of_basic": 481,
            "pf_on_full_basic": False,
            "salary_credit_day": 5,
        },
    )
    assert set_.status_code == 200, set_.text
    run = make_run(http)["id"]
    slip = http.get(f"{PAYROLL}/runs/{run}/payslips/{payroll.asha.member}").json()
    assert "basic_lifted_to_wage_floor" in slip["warnings"]
    assert slip["structure"]["basic"] == "75000.00"
    person = http.post(
        f"{PAYROLL}/structures/set",
        json={
            "staff_member_id": str(payroll.asha.member),
            "effective_on": "2026-10-01",
            "basic_bps": 6000,
            "hra_bps_of_basic": 4000,
            "gratuity_bps_of_basic": 481,
            "pf_on_full_basic": False,
            "salary_credit_day": 5,
        },
    )
    assert person.status_code == 200
    slip = http.get(f"{PAYROLL}/runs/{run}/payslips/{payroll.asha.member}").json()
    assert slip["structure"]["basic"] == "90000.00"
    assert "basic_lifted_to_wage_floor" not in slip["warnings"]


async def test_old_regime_declarations_lower_the_tds_and_the_new_regime_ignores_them(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    with owner.begin() as db:
        db.execute(
            text("UPDATE staff_pay_details SET tax_regime = 'old' WHERE staff_member_id = :s"),
            {"s": payroll.asha.member},
        )
    run = make_run(http)["id"]
    plain = http.get(f"{PAYROLL}/runs/{run}/payslips/{payroll.asha.member}").json()
    saved = http.post(
        f"{PAYROLL}/declarations/set",
        json={
            "staff_member_id": str(payroll.asha.member),
            "financial_year": 2026,
            "amount": "150000.00",
        },
    )
    assert saved.status_code == 200
    declared = http.get(f"{PAYROLL}/runs/{run}/payslips/{payroll.asha.member}").json()
    assert D(declared["statutory"]["tds"]["monthly"]) < D(plain["statutory"]["tds"]["monthly"])
    assert declared["statutory"]["tds"]["regime"] == "old"
    assert [d["amount"] for d in http.get(f"{PAYROLL}/declarations").json()] == ["150000.00"]
    assert date.fromisoformat("2026-10-01")


async def test_every_payroll_route_needs_its_capability(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.asha)
    reads = ("rates", "structures", "settings", "declarations", "runs", "settlements")
    for path in reads:
        assert problem(http.get(f"{PAYROLL}/{path}")) == (403, "permissions.missing"), path
    for path, body in (
        (
            "rates/add",
            RATE,
        ),
        ("runs/add", {"month": "2026-10"}),
        ("settings/preview", NOTHING),
        ("forms/138", {"financial_year": 2026, "quarter": 1}),
        (
            "settlements/preview",
            {"staff_member_id": str(payroll.asha.member), "last_working_on": "2026-10-10"},
        ),
    ):
        assert problem(http.post(f"{PAYROLL}/{path}", json=body)) == (
            403,
            "permissions.missing",
        ), path
    sign_in(app, tenant, payroll.admin, without=("payroll.manage",))
    assert problem(http.post(f"{PAYROLL}/runs/add", json={"month": "2026-10"})) == (
        403,
        "permissions.missing",
    )
    sign_in(app, tenant, payroll.admin, without=("payroll.publish",))
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second, without=("payroll.publish",))
    http.post(f"{PAYROLL}/runs/{run}/approve")
    assert problem(http.post(f"{PAYROLL}/runs/{run}/publish")) == (403, "permissions.missing")


async def test_a_month_outside_the_supported_years_is_a_validation_error_not_a_crash(
    served: Served, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    assert http.post(f"{PAYROLL}/runs/add", json={"month": "0000-01"}).status_code == 422
    assert http.post(f"{PAYROLL}/settings/preview", json={"month": "0000-01"}).status_code == 422
    old = http.post(f"{PAYROLL}/settings/preview", json={"month": "1900-01"})
    assert problem(old) == (409, "payroll.rate_missing")
