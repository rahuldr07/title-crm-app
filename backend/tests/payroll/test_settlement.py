from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import Someone
from tests.leave.conftest import type_ids
from tests.payroll.conftest import (
    PAYROLL,
    Payroll,
    Served,
    ctx_for,
    make_run,
    problem,
    sign_in,
    staff_person,
)
from titlecrm.core.database import transaction
from titlecrm.modules.staff import service as staff_service
from titlecrm.modules.staff.models import StaffMember
from titlecrm.modules.staff.schemas import NoticeCreate

D = Decimal
pytestmark = pytest.mark.usefixtures("jobs")
SETTLE = f"{PAYROLL}/settlements"


async def set_joined(
    engine: AsyncEngine, tenant: UUID, who: Someone, joined: date, admin: Someone
) -> None:
    async with transaction(engine, ctx_for(tenant, admin)) as ctx:
        member = await ctx.db.get(StaffMember, who.member)
        assert member is not None
        member.joined_on = joined


async def leaver(
    engine: AsyncEngine, tenant: UUID, payroll: Payroll, joined: date, name: str = "Leo Leaver"
):
    who = await staff_person(engine, tenant, payroll.admin, name, "1800000")
    await set_joined(engine, tenant, who, joined, payroll.admin)
    async with transaction(engine, ctx_for(tenant, payroll.admin)) as ctx:
        await staff_service.put_on_notice(ctx, who.member, NoticeCreate(reason="Resigned"))
    return who


def body(who: Someone, last: str = "2026-10-14", **extra: Any) -> dict[str, Any]:
    return {"staff_member_id": str(who.member), "last_working_on": last, **extra}


async def test_final_settlement_pays_pro_rata_salary_encashment_and_gratuity_over_five_years(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    kinds = await type_ids(company_engine, tenant, payroll.admin)
    assert kinds["paid"].encashable
    sign_in(app, tenant, payroll.admin)
    shown = http.post(f"{SETTLE}/preview", json=body(who))
    assert shown.status_code == 200, shown.text
    out = shown.json()
    lines = {x["code"]: D(x["amount"]) for x in out["lines"]}
    assert out["status"] == "preview"
    assert lines["gratuity"] == D(302885)
    assert out["gratuity"]["eligible"] is True
    assert out["gratuity"]["counted_years"] == 7
    assert lines["salary"] > 0
    assert D(out["net"]) == sum(lines.values())
    assert out["leave"]["encashed_days"] != "0.00"
    exact = D(out["leave"]["encashed_days"]) * D(out["leave"]["per_day"])
    assert abs(lines["encashment"] - exact) < 1
    assert (out["leave"]["encashed_days"], lines["encashment"]) == ("30.00", D(86538))


async def test_no_gratuity_under_five_years_and_the_boundary_day(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    just_under = await leaver(company_engine, tenant, payroll, date(2021, 10, 16), "Under Five")
    exactly = await leaver(company_engine, tenant, payroll, date(2021, 10, 14), "Exactly Five")
    under = http.post(f"{SETTLE}/preview", json=body(just_under)).json()
    five = http.post(f"{SETTLE}/preview", json=body(exactly)).json()
    assert under["gratuity"]["eligible"] is False
    assert "5 years" in under["gratuity"]["reason"]
    assert next(x for x in under["lines"] if x["code"] == "gratuity")["amount"] == "0.00"
    assert five["gratuity"]["eligible"] is True
    assert five["gratuity"]["counted_years"] == 5
    assert D(next(x for x in five["lines"] if x["code"] == "gratuity")["amount"]) == D(216346)


async def test_fixed_term_staff_qualify_for_gratuity_after_one_year(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    who = await leaver(company_engine, tenant, payroll, date(2024, 1, 1))
    plain = http.post(f"{SETTLE}/preview", json=body(who)).json()
    fixed = http.post(f"{SETTLE}/preview", json=body(who, fixed_term=True)).json()
    assert plain["gratuity"]["eligible"] is False
    assert fixed["gratuity"]["eligible"] is True


async def test_gratuity_is_capped_at_the_statutory_ceiling(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    who = await staff_person(company_engine, tenant, payroll.admin, "Big Basic", "60000000")
    await set_joined(company_engine, tenant, who, date(2000, 1, 1), payroll.admin)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin)) as ctx:
        await staff_service.put_on_notice(ctx, who.member, NoticeCreate(reason="Retired"))
    out = http.post(f"{SETTLE}/preview", json=body(who)).json()
    assert out["gratuity"]["capped"] is True
    assert next(x for x in out["lines"] if x["code"] == "gratuity")["amount"] == "2000000.00"


async def test_recoveries_reduce_the_payable_and_additions_increase_it(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    who = await leaver(company_engine, tenant, payroll, date(2025, 1, 1))
    plain = http.post(f"{SETTLE}/preview", json=body(who)).json()
    changed = http.post(
        f"{SETTLE}/preview",
        json=body(
            who,
            recoveries=[{"label": "Advance outstanding", "amount": "20000.00"}],
            additions=[{"label": "Expenses owed", "amount": "500.00"}],
        ),
    ).json()
    assert D(changed["net"]) == D(plain["net"]) - D(20000) + D(500)
    labels = [x["label"] for x in changed["lines"]]
    assert "Advance outstanding" in labels
    assert "Expenses owed" in labels


async def test_leave_encashment_follows_the_company_setting(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    who = await leaver(company_engine, tenant, payroll, date(2025, 1, 1))
    await type_ids(company_engine, tenant, payroll.admin)
    on = http.post(f"{SETTLE}/preview", json=body(who)).json()
    current = http.get(f"{PAYROLL}/settings").json()
    http.post(f"{PAYROLL}/settings/change", json={**current, "encash_leave": False})
    off = http.post(f"{SETTLE}/preview", json=body(who)).json()
    assert next(x for x in on["lines"] if x["code"] == "encashment")["amount"] != "0.00"
    assert next(x for x in off["lines"] if x["code"] == "encashment")["amount"] == "0.00"


async def test_a_settlement_is_drafted_approved_with_step_up_by_someone_else_and_paid(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll, owner: Engine
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    sign_in(app, tenant, payroll.admin)
    made = http.post(f"{SETTLE}/add", json=body(who))
    assert made.status_code == 201, made.text
    settlement = made.json()["id"]
    assert made.json()["status"] == "draft"
    assert problem(http.post(f"{SETTLE}/add", json=body(who))) == (409, "payroll.settlement_exists")
    sign_in(app, tenant, payroll.second, step_up=False)
    assert problem(http.post(f"{SETTLE}/{settlement}/approve")) == (401, "auth.step_up_required")
    assert problem(http.post(f"{SETTLE}/{settlement}/pay", json={"paid_on": "2026-10-20"})) == (
        401,
        "auth.step_up_required",
    )
    sign_in(app, tenant, payroll.second)
    assert problem(http.post(f"{SETTLE}/{settlement}/pay", json={"paid_on": "2026-10-20"})) == (
        409,
        "payroll.settlement_state",
    )
    assert http.post(f"{SETTLE}/{settlement}/approve").status_code == 204
    assert problem(http.post(f"{SETTLE}/{settlement}/approve")) == (409, "payroll.settlement_state")
    assert problem(http.post(f"{SETTLE}/{settlement}/discard")) == (409, "payroll.settlement_state")
    assert (
        http.post(f"{SETTLE}/{settlement}/pay", json={"paid_on": "2026-10-20"}).status_code == 204
    )
    listed = http.get(SETTLE).json()
    assert [(s["status"], s["paid_on"]) for s in listed] == [("paid", "2026-10-20")]
    with owner.connect() as db:
        for sql in (
            "UPDATE payroll_settlements SET net_amount = 1 WHERE id = :i",
            "DELETE FROM payroll_settlements WHERE id = :i",
        ):
            with pytest.raises(Exception, match="frozen"):
                db.execute(text(sql), {"i": settlement})
            db.rollback()


async def test_nobody_approves_their_own_settlement(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    async with transaction(company_engine, ctx_for(tenant, payroll.admin)) as ctx:
        await staff_service.put_on_notice(ctx, payroll.second.member, NoticeCreate(reason="Moving"))
    made = http.post(f"{SETTLE}/add", json=body(payroll.second))
    assert made.status_code == 201, made.text
    sign_in(app, tenant, payroll.second)
    assert problem(http.post(f"{SETTLE}/{made.json()['id']}/approve")) == (
        403,
        "permissions.own_request",
    )


async def test_an_active_person_cannot_be_settled_and_a_draft_can_be_discarded(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    sign_in(app, tenant, payroll.admin)
    assert problem(http.post(f"{SETTLE}/add", json=body(payroll.asha))) == (
        409,
        "payroll.not_leaving",
    )
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    early = http.post(f"{SETTLE}/preview", json=body(who, last="2019-01-01"))
    assert problem(early) == (422, "payroll.settlement_dates")
    made = http.post(f"{SETTLE}/add", json=body(who)).json()["id"]
    assert http.post(f"{SETTLE}/{made}/discard").status_code == 204
    assert http.get(SETTLE).json() == []


async def test_the_settlement_list_pages_by_a_cursor(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    early = await leaver(company_engine, tenant, payroll, date(2020, 1, 1), "Early Leaver")
    late = await leaver(company_engine, tenant, payroll, date(2021, 1, 1), "Late Leaver")
    sign_in(app, tenant, payroll.admin)
    for who in (early, late):
        assert http.post(f"{SETTLE}/add", json=body(who)).status_code == 201
    first = http.get(SETTLE, params={"limit": 1}).json()
    cursor = {"before_at": first[0]["created_at"], "before_id": first[0]["id"]}
    rest = http.get(SETTLE, params=cursor).json()
    assert [x["name"] for x in first + rest] == ["Late Leaver", "Early Leaver"]
    assert problem(http.get(SETTLE, params={"before_at": first[0]["created_at"]}))[0] == 422


async def test_a_leaver_is_left_out_of_the_pay_run_once_their_settlement_pays_the_salary(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    before = http.get(f"{PAYROLL}/runs/{run}").json()
    assert any(p["staff_member_id"] == str(who.member) for p in before["people"])
    assert http.post(f"{SETTLE}/add", json=body(who)).status_code == 201
    after = http.get(f"{PAYROLL}/runs/{run}").json()
    assert all(p["staff_member_id"] != str(who.member) for p in after["people"])


async def test_a_settlement_after_the_month_was_paid_does_not_pay_the_salary_twice(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await leaver(company_engine, tenant, payroll, date(2020, 1, 1))
    sign_in(app, tenant, payroll.admin)
    run = make_run(http)["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    sign_in(app, tenant, payroll.admin)
    out = http.post(f"{SETTLE}/preview", json=body(who)).json()
    lines = {x["code"]: D(x["amount"]) for x in out["lines"]}
    assert out["salary_in_run"] is True
    assert lines["salary"] == 0
    assert lines["deductions"] == 0
    assert lines["gratuity"] > 0


async def test_a_settlement_is_approved_for_someone_paid_earlier_in_the_year(
    served: Served, company_engine: AsyncEngine, tenant: UUID, payroll: Payroll
) -> None:
    app, http = served
    who = await staff_person(company_engine, tenant, payroll.admin, "High Earner", "6000000")
    async with transaction(company_engine, ctx_for(tenant, payroll.admin)) as ctx:
        await staff_service.put_on_notice(ctx, who.member, NoticeCreate(reason="Resigned"))
    sign_in(app, tenant, payroll.admin)
    run = make_run(http, "2026-09")["id"]
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{PAYROLL}/runs/{run}/approve").status_code == 200
    sign_in(app, tenant, payroll.admin)
    made = http.post(f"{SETTLE}/add", json=body(who))
    assert made.status_code == 201, made.text
    sign_in(app, tenant, payroll.second)
    assert http.post(f"{SETTLE}/{made.json()['id']}/approve").status_code == 204
