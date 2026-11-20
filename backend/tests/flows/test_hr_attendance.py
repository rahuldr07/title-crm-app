from datetime import date
from decimal import Decimal
from typing import Any

import pytest

from tests.attendance.conftest import moment
from tests.flows.hr import DENIED, HR, hr_fixture, ok, problem

__all__ = ["hr_fixture"]

D = Decimal
ATTEND = "/api/attendance"
SITE = {"latitude": 17.4435, "longitude": 78.3772}
pytestmark = pytest.mark.usefixtures("jobs")


def punch(hr: HR, who: str, when: tuple[date, int, int], direction: str, **extra: Any) -> Any:
    day, hour, minute = when
    hr.clock.set(day, hour, minute)
    return hr.act(who).post(f"{ATTEND}/punch", json={"direction": direction, **extra})


def day_of(hr: HR, viewer: str, who: str, on: str) -> dict[str, Any]:
    wanted = {"first": on, "last": on, "staff_member_id": hr.member(who)}
    [found] = ok(hr.act(viewer).get(f"{ATTEND}/days", params=wanted))
    return found


def set_up(hr: HR) -> dict[str, str]:
    admin = hr.act("admin")
    site = ok(admin.post(f"{ATTEND}/sites/add", json={"name": "Hyderabad", **SITE}), 201)
    assert site["radius_metres"] == 250
    shifts = {}
    for code, starts in (("india", "09:30"), ("early", "06:30")):
        body = {"code": code, "name": code.title(), "starts_at": starts, "duration_minutes": 540}
        shifts[code] = ok(admin.post(f"{ATTEND}/shifts/add", json=body), 201)["id"]
    for who, code in (("asha", "india"), ("ben", "early"), ("cara", "india")):
        week = {str(day): shifts[code] for day in range(1, 6)}
        pattern = {"staff_member_id": hr.member(who), "days": week}
        ok(admin.post(f"{ATTEND}/roster/pattern", json=pattern), 204)
    assert (
        problem(
            hr.act("asha").get(
                f"{ATTEND}/roster", params={"first": "2026-10-05", "last": "2026-10-11"}
            )
        )
        == DENIED
    )
    assert (
        problem(
            hr.act("lead").post(
                f"{ATTEND}/shifts/add",
                json={
                    "code": "night",
                    "name": "Night",
                    "starts_at": "22:00",
                    "duration_minutes": 480,
                },
            )
        )
        == DENIED
    )
    return shifts


def punch_a_week(hr: HR) -> None:
    located = {"location_consent": True, **SITE, "accuracy_metres": 20}
    first = ok(punch(hr, "asha", (date(2026, 10, 5), 9, 35), "in", **located), 201)
    assert (first["located"], first["flag_reason"], first["work_on"]) == (True, None, "2026-10-05")
    assert problem(hr.act("asha").post(f"{ATTEND}/punch", json={"direction": "in"})) == (
        409,
        "attendance.already_in",
    )
    bare = ok(punch(hr, "ben", (date(2026, 10, 5), 6, 31), "in"), 201)
    assert (bare["located"], bare["flag_reason"] is not None) == (False, True)
    ok(punch(hr, "ben", (date(2026, 10, 5), 17, 0), "out"), 201)
    ok(punch(hr, "asha", (date(2026, 10, 5), 18, 40), "out"), 201)
    today = ok(hr.act("asha").get(f"{ATTEND}/today"))
    assert (today["on_the_clock"], today["day"]["status"], today["day"]["worked_minutes"]) == (
        False,
        "present",
        545,
    )
    ok(punch(hr, "asha", (date(2026, 10, 6), 9, 55), "in"), 201)
    ok(punch(hr, "asha", (date(2026, 10, 6), 18, 30), "out"), 201)
    ok(punch(hr, "asha", (date(2026, 10, 7), 9, 30), "in"), 201)
    ok(punch(hr, "asha", (date(2026, 10, 8), 9, 30), "in"), 201)
    ok(punch(hr, "asha", (date(2026, 10, 8), 20, 0), "out"), 201)


def explain_and_waive_a_late_mark(hr: HR) -> None:
    week = {"first": "2026-10-05", "last": "2026-10-09", "staff_member_id": hr.member("asha")}
    assert (
        problem(
            hr.act("asha").get(
                f"{ATTEND}/late", params={**week, "staff_member_id": hr.member("ben")}
            )
        )
        == DENIED
    )
    [late] = ok(hr.act("asha").get(f"{ATTEND}/late", params=week))
    assert (late["work_on"], late["late_minutes"], late["waived"]) == ("2026-10-06", 25, False)
    reason = {"work_on": "2026-10-06", "reason": "Metro stopped"}
    ok(hr.act("asha").post(f"{ATTEND}/late/reason", json=reason), 204)
    waive = {"staff_member_id": hr.member("asha"), "work_on": "2026-10-06", "waived": True}
    assert problem(hr.act("asha").post(f"{ATTEND}/late/waive", json=waive))[0] == 403
    elsewhere = hr.act("other_lead").post(f"{ATTEND}/late/waive", json=waive)
    assert problem(elsewhere) == (403, "attendance.other_department")
    ok(hr.act("lead").post(f"{ATTEND}/late/waive", json=waive), 204)
    [seen] = ok(
        hr.act("lead").get(f"{ATTEND}/late", params={**week, "staff_member_id": hr.member("asha")})
    )
    assert (seen["reason"], seen["waived"]) == ("Metro stopped", True)


def correct_a_missing_punch(hr: HR) -> None:
    hr.clock.set(date(2026, 10, 8), 10)
    assert day_of(hr, "asha", "asha", "2026-10-07")["status"] == "missing_punch"
    body = {
        "work_on": "2026-10-07",
        "kind": "missed_out",
        "claimed_out_at": moment(date(2026, 10, 7), 18, 30).isoformat(),
        "reason": "Forgot to check out",
    }
    asked = ok(hr.act("asha").post(f"{ATTEND}/corrections/add", json=body), 201)
    assert (asked["decision"], asked["can_decide"]) == (None, False)
    again = hr.act("asha").post(f"{ATTEND}/corrections/add", json=body)
    assert problem(again) == (409, "attendance.correction_open")
    path = f"{ATTEND}/corrections/{asked['id']}/decide"
    assert problem(hr.act("asha").post(path, json={"decision": "approved"})) == DENIED
    elsewhere = hr.act("other_lead").post(path, json={"decision": "approved"})
    assert problem(elsewhere) == (403, "attendance.other_department")
    [waiting] = ok(hr.act("lead").get(f"{ATTEND}/corrections", params={"pending": True}))
    assert (waiting["id"], waiting["can_decide"]) == (asked["id"], True)
    ok(hr.act("lead").post(path, json={"decision": "approved"}), 204)
    assert problem(hr.act("lead").post(path, json={"decision": "refused"})) == (
        409,
        "attendance.already_decided",
    )
    fixed = day_of(hr, "lead", "asha", "2026-10-07")
    assert (fixed["status"], fixed["worked_minutes"], fixed["missing"]) == ("present", 540, None)


def claim_overtime(hr: HR) -> None:
    hr.clock.set(date(2026, 10, 9), 10)
    asked = {"work_on": "2026-10-08", "minutes": 120, "reason": "Big file"}
    too_much = hr.act("asha").post(f"{ATTEND}/overtime/add", json=asked)
    assert problem(too_much) == (422, "attendance.overtime_exceeds_worked")
    claim = ok(hr.act("asha").post(f"{ATTEND}/overtime/add", json={**asked, "minutes": 90}), 201)
    assert (claim["minutes"], claim["computed_minutes"], claim["decision"]) == (90, 90, None)
    path = f"{ATTEND}/overtime/{claim['id']}/decide"
    assert problem(hr.act("other_lead").post(path, json={"decision": "approved"})) == (
        403,
        "attendance.other_department",
    )
    ok(hr.act("lead").post(path, json={"decision": "approved"}), 204)
    current = ok(hr.act("admin").get(f"{ATTEND}/settings"))
    relaxed = {
        key: current[key]
        for key in (
            "late_grace_minutes",
            "overtime_min_minutes",
            "overtime_monthly_cap_minutes",
            "overtime_rate_bps",
        )
    }
    ok(
        hr.act("admin").post(
            f"{ATTEND}/settings/change", json={**relaxed, "overtime_needs_approval": False}
        )
    )
    quick = {"work_on": "2026-10-05", "minutes": 30, "reason": "Courier"}
    ben = ok(hr.act("ben").post(f"{ATTEND}/overtime/add", json=quick), 201)
    assert (ben["decision"], ben["decision_note"]) == ("approved", "Approval is not required.")
    assert ok(hr.act("lead").get(f"{ATTEND}/overtime", params={"pending": True})) == []


def swap_a_shift(hr: HR, shifts: dict[str, str]) -> None:
    body = {"cover_staff_member_id": hr.member("ben"), "work_on": "2026-10-12", "reason": "Wedding"}
    swap = ok(hr.act("asha").post(f"{ATTEND}/swaps/add", json=body), 201)
    path = f"{ATTEND}/swaps/{swap['id']}"
    early = hr.act("lead").post(f"{path}/decide", json={"decision": "approved"})
    assert problem(early) == (409, "attendance.cover_not_agreed")
    assert problem(hr.act("cara").post(f"{path}/respond", json={"agree": True}))[0] in {403, 404}
    ok(hr.act("ben").post(f"{path}/respond", json={"agree": True}), 204)
    ok(hr.act("lead").post(f"{path}/decide", json={"decision": "approved"}), 204)
    monday = {
        "first": "2026-10-12",
        "last": "2026-10-12",
        "department_id": str(hr.departments["search"]),
    }
    rows = {
        r["staff_member_id"]: r["days"][0]
        for r in ok(hr.act("lead").get(f"{ATTEND}/roster", params=monday))
    }
    assert (rows[hr.member("asha")]["shift_id"], rows[hr.member("asha")]["source"]) == (
        shifts["early"],
        "swap",
    )
    assert (rows[hr.member("ben")]["shift_id"], rows[hr.member("ben")]["source"]) == (
        shifts["india"],
        "swap",
    )


def see_leave_in_the_month(hr: HR) -> None:
    admin = hr.act("admin")
    kinds = {t["code"]: t["id"] for t in ok(admin.post("/api/leave/types/install-defaults"), 201)}
    body = {
        "leave_type_id": kinds["casual"],
        "starts_on": "2026-10-14",
        "ends_on": "2026-10-14",
        "reason": "Exam",
    }
    request = ok(hr.act("asha").post("/api/leave/requests/add", json=body), 201)
    ok(
        hr.act("lead").post(
            f"/api/leave/requests/{request['id']}/decide", json={"decision": "approved"}
        ),
        204,
    )
    hr.clock.set(date(2026, 10, 16), 10)
    month = {"first": "2026-10-12", "last": "2026-10-16", "staff_member_id": hr.member("asha")}
    days = {
        d["work_on"]: d["status"] for d in ok(hr.act("lead").get(f"{ATTEND}/days", params=month))
    }
    off = ok(hr.act("lead").get("/api/leave/days", params=month))
    assert [(d["day"], d["type_name"], D(d["weight"])) for d in off] == [
        ("2026-10-14", "Casual leave", 1)
    ]
    assert days["2026-10-14"] == "absent"
    assert problem(hr.act("cara").get(f"{ATTEND}/days", params=month)) == DENIED
    own = {**month, "staff_member_id": hr.member("cara")}
    mine = ok(hr.act("cara").get(f"{ATTEND}/days", params=own))
    assert {d["staff_member_id"] for d in mine} == {hr.member("cara")}
    assert [d["status"] for d in mine] == ["absent"] * 4 + ["upcoming"]
    unnamed = {"first": "2026-10-12", "last": "2026-10-16"}
    assert ok(hr.act("cara").get(f"{ATTEND}/days", params=unnamed)) == mine
    for path in ("late", "punches"):
        seen = ok(hr.act("cara").get(f"{ATTEND}/{path}", params=unnamed))
        assert {x["staff_member_id"] for x in seen} <= {hr.member("cara")}
    everyone = {
        d["staff_member_id"] for d in ok(hr.act("lead").get(f"{ATTEND}/days", params=unnamed))
    }
    assert hr.member("asha") in everyone


async def test_punches_late_marks_corrections_overtime_swaps_and_leave_make_the_month(
    hr: HR,
) -> None:
    shifts = set_up(hr)
    punch_a_week(hr)
    explain_and_waive_a_late_mark(hr)
    correct_a_missing_punch(hr)
    claim_overtime(hr)
    swap_a_shift(hr, shifts)
    see_leave_in_the_month(hr)
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post("/api/payroll/runs/add", json={"month": "2026-10"}), 201)
    slip = ok(hr.act("admin").get(f"/api/payroll/runs/{run['id']}/payslips/{hr.member('asha')}"))
    overtime = next(x for x in slip["earnings"] if x["code"] == "overtime")
    assert D(overtime["amount"]) > 0
    assert (slip["live"], slip["days"]["present"]) == (True, 4)
    assert (D(slip["days"]["paid_leave"]), D(slip["days"]["absent"])) == (1, 17)
