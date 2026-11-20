from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from tests.auth.conftest import client
from tests.flows.access import ACCESS, MISSING, ROLES, Company, company_fixture, ok, problem
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["client", "company_fixture"]

LEAVE = "/api/leave"
ATTEND = "/api/attendance"
IST = ZoneInfo("Asia/Kolkata")
OTHER = (403, "leave.other_department")


def weekday(offset: int) -> date:
    found = datetime.now(IST).date()
    step = 1 if offset >= 0 else -1
    left = abs(offset)
    while left or found.weekday() >= 5:
        found += timedelta(days=step)
        if found.weekday() < 5 and left:
            left -= 1
    return found


def file(company: Company, who: str, kind: str, day: date) -> dict[str, Any]:
    body = {
        "leave_type_id": kind,
        "starts_on": day.isoformat(),
        "ends_on": day.isoformat(),
        "reason": "Family event",
        "cover_reason": "Omar covers the desk",
    }
    return ok(company.post(who, f"{LEAVE}/requests/add", body), 201)


def decide(company: Company, who: str, request: str) -> Any:
    return company.post(who, f"{LEAVE}/requests/{request}/decide", {"decision": "approved"})


def at(day: date, hour: int) -> str:
    return datetime.combine(day, time(hour), IST).astimezone(UTC).isoformat()


async def test_department_approvers_decide_their_departments_and_company_scope_decides_any(
    company: Company,
) -> None:
    departments = {d["code"]: d["id"] for d in ok(company.get("owner", "/api/departments"))}
    search, typing = departments["search"], departments["typing"]
    await company.hire("asha", departments=(search,))
    await company.hire("cara", departments=(typing,))
    await company.hire("lata", BuiltinRole.LEAD, departments=(search,))
    ops = await company.hire("omar", departments=(typing,))
    role = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Ops manager", "from_template": "ops", "reason": "Runs production"},
        ),
        201,
    )
    assert "leave.manage" not in role["grants"]
    assert role["grants"]["leave.approve"] == "company"
    ok(
        company.post(
            "owner", ACCESS.format(ops), {"role_id": role["id"], "reason": "Omar runs ops"}
        )
    )

    kinds = {
        t["code"]: t["id"]
        for t in ok(company.post("owner", f"{LEAVE}/types/install-defaults"), 201)
    }
    shift = {"code": "india", "name": "India", "starts_at": "09:30", "duration_minutes": 540}
    made = ok(company.post("owner", f"{ATTEND}/shifts/add", shift), 201)
    week = {str(day): made["id"] for day in range(1, 6)}
    for who in ("asha", "cara", "lata", "omar"):
        pattern = {"staff_member_id": str(company.members[who]), "days": week}
        ok(company.post("owner", f"{ATTEND}/roster/pattern", pattern), 204)

    asha = file(company, "asha", kinds["casual"], weekday(21))
    cara = file(company, "cara", kinds["casual"], weekday(22))
    listed = {r["id"]: r for r in ok(company.get("lata", f"{LEAVE}/requests"))}
    assert (asha["id"] in listed, cara["id"] in listed) == (True, False)
    assert listed[asha["id"]]["can_decide"]
    assert problem(decide(company, "asha", asha["id"])) == MISSING
    assert problem(decide(company, "lata", cara["id"])) == OTHER
    ok(decide(company, "lata", asha["id"]), 204)

    everyone = {r["id"] for r in ok(company.get("omar", f"{LEAVE}/requests"))}
    assert {asha["id"], cara["id"]} <= everyone
    ok(decide(company, "omar", cara["id"]), 204)
    own = file(company, "lata", kinds["casual"], weekday(23))
    assert problem(decide(company, "lata", own["id"])) == (403, "permissions.own_request")
    ok(decide(company, "omar", own["id"]), 204)

    ok(
        company.post(
            "owner",
            f"/api/staff/{company.members['lata']}/change",
            {"department_ids": [typing]},
        )
    )
    later = file(company, "cara", kinds["casual"], weekday(24))
    ok(decide(company, "lata", later["id"]), 204)

    missed = weekday(-3)
    body = {
        "work_on": missed.isoformat(),
        "kind": "no_punch",
        "claimed_in_at": at(missed, 9),
        "claimed_out_at": at(missed, 18),
        "reason": "Badge reader was down",
    }
    asked = ok(company.post("asha", f"{ATTEND}/corrections/add", body), 201)
    path = f"{ATTEND}/corrections/{asked['id']}/decide"
    assert problem(company.post("cara", path, {"decision": "approved"})) == MISSING
    ok(company.post("omar", path, {"decision": "approved"}), 204)
    cara_asked = ok(company.post("cara", f"{ATTEND}/corrections/add", body), 201)
    cara_path = f"{ATTEND}/corrections/{cara_asked['id']}/decide"
    ok(company.post("lata", cara_path, {"decision": "approved"}), 204)
