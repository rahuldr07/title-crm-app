import asyncio
from datetime import date, timedelta
from pathlib import Path
from typing import Any
from uuid import UUID, uuid7

import pytest
import yaml
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError

from tests.attendance.conftest import Someone
from tests.flows.hr import DENIED, HR, hr_fixture, ok, problem
from tests.flows.test_hr_adversarial import (
    as_,
    attempt,
    candidate,
    decide_claim,
    file_claim,
    kinds,
    leave_on,
    payslip,
    second_company,
)
from tests.flows.test_hr_attendance import punch, punch_a_week, set_up
from tests.permissions.conftest import person, resolved
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.modules.payroll import service as payroll
from titlecrm.modules.payroll.schemas import ClaimDecisionCreate, SettlementCreate

__all__ = ["hr_fixture"]

LEAVE = "/api/leave"
STAFF = "/api/staff"
HIRING = "/api/recruitment"
PAYROLL = "/api/payroll"
LOANS = "/api/loans"
ATTEND = "/api/attendance"
OCTOBER = {"first": "2026-10-01", "last": "2026-10-31"}
CONTRACT = Path(__file__).resolve().parents[3] / "contracts" / "openapi.yaml"
STAGES = ["applied", "screened", "interview", "offer", "verification", "joined", "rejected"]
pytestmark = pytest.mark.usefixtures("jobs")


def schemas() -> dict[str, Any]:
    return yaml.safe_load(CONTRACT.read_text())["components"]["schemas"]


def moves(hr: HR, person_id: str) -> list[tuple[str | None, str]]:
    shown = ok(hr.act("admin").get(f"{HIRING}/candidates/{person_id}"))
    return [(e["from_stage"], e["to_stage"]) for e in shown["events"]]


def settle(hr: HR, who: str, last_day: str) -> str:
    body = {"staff_member_id": hr.member(who), "last_working_on": last_day}
    made = ok(hr.act("admin").post(f"{PAYROLL}/settlements/add", json=body), 201)
    ok(hr.act("second").post(f"{PAYROLL}/settlements/{made['id']}/approve"), 204)
    return made["id"]


def settlement(hr: HR, settlement_id: str) -> dict[str, Any]:
    [found] = [
        s for s in ok(hr.act("admin").get(f"{PAYROLL}/settlements")) if s["id"] == settlement_id
    ]
    return found


def run_for(hr: HR, month: str) -> str:
    return ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": month}), 201)["id"]


def granted(hr: HR, who: str, grants: Any) -> TestClient:
    found = Identity(
        hr.tenant,
        UserActor(hr.people[who].account),
        grants.held,
        stepped_up_at=hr.clock.at - timedelta(seconds=5),
        granted=grants.grants,
    )
    hr.app.dependency_overrides[identity] = lambda: found
    return hr.http


def test_the_published_stages_have_no_withdrawn_and_a_candidate_carries_the_flag() -> None:
    found = schemas()
    stages = [v for k, v in found.items() if k.endswith("recruitment__rules__Stage")]
    assert [s["enum"] for s in stages] == [STAGES]
    candidate_out = next(v for k, v in found.items() if k.endswith("CandidateOut"))
    assert {"withdrawn_at", "withdrawn_by_id"} <= set(candidate_out["required"])


async def test_a_withdrawal_reads_as_rejected_with_who_and_when_and_reopens_where_it_left(
    hr: HR,
) -> None:
    person_id = candidate(hr)["id"]
    url = f"{HIRING}/candidates/{person_id}"
    for _ in range(3):
        ok(hr.act("admin").post(f"{url}/advance"))
    hr.clock.set(date(2026, 10, 12), 11)
    gone = ok(hr.act("admin").post(f"{url}/withdraw", json={"reason": "Took another offer"}))
    assert (gone["stage"], gone["left_stage"], gone["rejected_reason"]) == (
        "rejected",
        "offer",
        "Took another offer",
    )
    assert gone["withdrawn_at"] == hr.clock.at.isoformat().replace("+00:00", "Z")
    assert gone["withdrawn_by_id"] == str(hr.people["admin"].account)
    listed = ok(hr.act("admin").get(f"{HIRING}/candidates", params={"stage": "rejected"}))
    assert [c["id"] for c in listed] == [person_id]
    assert problem(hr.act("admin").get(f"{HIRING}/candidates", params={"stage": "withdrawn"})) == (
        422,
        "invalid",
    )
    for step, code in (
        ("advance", "recruitment.no_next"),
        ("back", "recruitment.cannot_move_back"),
    ):
        refused = hr.act("admin").post(f"{url}/{step}")
        assert problem(refused) == (409, code)
        assert "withdrawn" in refused.json()["detail"]
    again = hr.act("admin").post(f"{url}/reject", json={"reason": "No fit"})
    assert problem(again) == (409, "recruitment.cannot_reject")
    assert "withdrawn" in again.json()["detail"]
    joined = hr.act("admin").post(f"{url}/join", json={"joined_on": "2026-10-12"})
    assert problem(joined) == (409, "recruitment.not_verified")
    assert problem(hr.act("lead").post(f"{url}/reopen")) == DENIED

    back = ok(hr.act("admin").post(f"{url}/reopen"))
    assert (back["stage"], back["withdrawn_at"], back["withdrawn_by_id"]) == ("offer", None, None)
    rejected = ok(hr.act("second").post(f"{url}/reject", json={"reason": "No fit"}))
    assert (rejected["stage"], rejected["withdrawn_at"]) == ("rejected", None)
    ok(hr.act("admin").post(f"{url}/reopen"))
    hr.clock.set(date(2026, 10, 14), 9)
    twice = ok(hr.act("second").post(f"{url}/withdraw", json={"reason": "Moved city"}))
    assert twice["withdrawn_by_id"] == str(hr.people["second"].account)
    assert moves(hr, person_id) == [
        (None, "applied"),
        ("applied", "screened"),
        ("screened", "interview"),
        ("interview", "offer"),
        ("offer", "withdrawn"),
        ("withdrawn", "offer"),
        ("offer", "rejected"),
        ("rejected", "offer"),
        ("offer", "withdrawn"),
    ]

    other = await second_company(hr)
    assert ok(other.act("admin").get(f"{HIRING}/candidates", params={"stage": "rejected"})) == []


async def test_the_database_keeps_the_withdrawal_flag_only_on_a_rejected_candidate(
    hr: HR, owner: Engine
) -> None:
    person_id = candidate(hr)["id"]
    with (
        pytest.raises(IntegrityError, match="ck_recruit_candidates_withdrawn"),
        owner.begin() as db,
    ):
        db.execute(
            text("UPDATE recruit_candidates SET withdrawn_at = now() WHERE id = :c"),
            {"c": person_id},
        )
    with (
        pytest.raises(IntegrityError, match=r"ck_recruit_candidates_(stage|left|rejected)"),
        owner.begin() as db,
    ):
        db.execute(
            text(
                "UPDATE recruit_candidates SET stage = 'withdrawn', left_stage = 'applied',"
                " rejected_reason = 'Gone' WHERE id = :c"
            ),
            {"c": person_id},
        )


async def test_a_claim_the_approved_or_paid_settlement_cannot_pay_is_refused_but_declinable(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 15), 10)
    october = file_claim(hr, "asha", "Taxi", "640.00")
    ben_claim = file_claim(hr, "ben", "Courier", "75.00")
    hr.clock.set(date(2026, 11, 2), 18)
    leave_on(hr, "asha", "2026-10-20")
    leave_on(hr, "ben", "2026-10-21")
    made = settle(hr, "asha", "2026-10-20")
    refused = decide_claim(hr, "admin", october["id"])
    assert problem(refused) == (409, "payroll.claim_after_settlement")
    assert "2026-10" in refused.json()["detail"]
    shown = ok(hr.act("admin").get(f"{PAYROLL}/claims", params={"status": "waiting"}))
    assert {c["id"]: (c["can_decide"], c["can_approve"]) for c in shown} == {
        october["id"]: (True, False),
        ben_claim["id"]: (True, True),
    }
    assert settlement(hr, made)["status"] == "approved"
    paid_body = {"paid_on": "2026-11-03"}
    ok(hr.act("admin").post(f"{PAYROLL}/settlements/{made}/pay", json=paid_body), 204)
    assert settlement(hr, made)["status"] == "paid"
    assert problem(decide_claim(hr, "second", october["id"])) == (
        409,
        "payroll.claim_after_settlement",
    )
    assert ok(decide_claim(hr, "admin", october["id"], "declined"))["status"] == "declined"
    ben_draft = {"staff_member_id": hr.member("ben"), "last_working_on": "2026-10-21"}
    drafted = ok(hr.act("admin").post(f"{PAYROLL}/settlements/add", json=ben_draft), 201)
    assert ok(decide_claim(hr, "admin", ben_claim["id"]))["status"] == "approved"
    stale = hr.act("second").post(f"{PAYROLL}/settlements/{drafted['id']}/approve")
    assert problem(stale) == (409, "payroll.settlement_stale")
    run = run_for(hr, "2026-10")
    people = {
        p["staff_member_id"] for p in ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}"))["people"]
    }
    assert {hr.member("asha"), hr.member("ben")}.isdisjoint(people)

    other = await second_company(hr)
    foreign = decide_claim(other, "admin", october["id"])
    assert problem(foreign) == (404, "payroll.claim_not_found")


async def test_someone_brought_back_after_their_settlement_has_new_claims_approved_and_paid(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 11, 2), 18)
    leave_on(hr, "asha", "2026-10-20")
    settle(hr, "asha", "2026-10-20")
    hr.clock.set(date(2026, 11, 5), 10)
    back = ok(hr.act("admin").post(f"{STAFF}/{hr.member('asha')}/reactivate"))
    assert back["employment_status"] == "active"
    hr.clock.set(date(2026, 11, 10), 10)
    claim = file_claim(hr, "asha", "Courier", "120.00")
    assert claim["month"] == "2026-11"
    decided = decide_claim(hr, "admin", claim["id"])
    hr.clock.set(date(2026, 12, 2), 11)
    run = run_for(hr, "2026-11")
    assert hr.member("asha") in {
        p["staff_member_id"] for p in ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}"))["people"]
    }
    assert decided.status_code == 200, decided.text
    assert [r["label"] for r in payslip(hr, run, "asha")["reimbursements"]] == ["Claim: Courier"]


async def test_a_claim_approved_while_the_first_settlement_is_drafted_and_approved_is_paid(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 15), 10)
    claim = UUID(file_claim(hr, "asha", "Taxi", "640.00")["id"])
    hr.clock.set(date(2026, 11, 2), 18)
    leave_on(hr, "asha", "2026-10-20")
    body = SettlementCreate.model_validate(
        {"staff_member_id": hr.member("asha"), "last_working_on": "2026-10-20"}
    )
    async with transaction(hr.engine, as_(hr, "admin")) as first:
        decided = await payroll.decide_claim(first, claim, ClaimDecisionCreate(decision="approved"))
        made = await attempt(hr, as_(hr, "admin"), lambda ctx: payroll.create_settlement(ctx, body))
        assert not isinstance(made, tuple)
        assert made.id is not None
        made_id = made.id
        approving = asyncio.create_task(
            attempt(hr, as_(hr, "second"), lambda ctx: payroll.approve_settlement(ctx, made_id))
        )
        await asyncio.sleep(0.5)
        assert not approving.done()
    assert decided.status == "approved"
    assert await approving == (409, "payroll.settlement_stale")
    ok(hr.act("admin").post(f"{PAYROLL}/settlements/{made_id}/discard"), 204)
    again = settle(hr, "asha", "2026-10-20")
    paid = [x["amount"] for x in settlement(hr, again)["lines"] if x["label"] == "Claim: Taxi"]
    assert paid == ["640.00"]


async def test_months_approved_while_a_loan_is_paused_all_move_the_next_instalment_on(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 9, 20), 10)
    terms = {"kind": "advance", "amount": "10000.00", "emi": "6000.00", "note": "Deposit"}
    loan = ok(hr.act("asha").post(f"{LOANS}/add", json=terms), 201)["id"]
    ok(hr.act("admin").post(f"{LOANS}/{loan}/move", json={"move": "approve"}), 204)
    ok(hr.act("admin").post(f"{LOANS}/{loan}/move", json={"move": "pause"}), 204)
    for month, day in (("2026-10", date(2026, 11, 3)), ("2026-11", date(2026, 12, 2))):
        hr.clock.set(day, 11)
        run = run_for(hr, month)
        ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
        [paused] = ok(hr.act("asha").get(LOANS))
        assert (paused["status"], paused["recovered"]) == ("paused", "0.00")
    ok(hr.act("admin").post(f"{LOANS}/{loan}/move", json={"move": "resume"}), 204)
    [mine] = ok(hr.act("asha").get(LOANS))
    detail = ok(hr.act("asha").get(f"{LOANS}/{loan}"))
    assert mine["next_period"] == detail["loan"]["next_period"] == "2026-12"
    assert [(r["period"], r["amount"], r["paid"]) for r in detail["schedule"]] == [
        ("2026-12", "6000.00", False),
        ("2027-01", "4000.00", False),
    ]
    hr.clock.set(date(2027, 1, 2), 11)
    december = run_for(hr, "2026-12")
    deducted = [
        d["amount"] for d in payslip(hr, december, "asha")["deductions"] if d["code"] == "other"
    ]
    assert deducted == ["6000.00"]
    ok(hr.act("second").post(f"{PAYROLL}/runs/{december}/approve"))
    after = ok(hr.act("asha").get(f"{LOANS}/{loan}"))
    assert (after["loan"]["next_period"], after["loan"]["outstanding"]) == ("2027-01", "4000.00")
    assert problem(hr.act("ben").get(f"{LOANS}/{loan}")) == (404, "loans.not_found")


async def test_a_loan_taken_after_an_approved_month_starts_after_its_own_month(hr: HR) -> None:
    hr.clock.set(date(2026, 11, 3), 11)
    october = run_for(hr, "2026-10")
    ok(hr.act("second").post(f"{PAYROLL}/runs/{october}/approve"))
    hr.clock.set(date(2026, 11, 20), 10)
    terms = {"kind": "advance", "amount": "10000.00", "emi": "6000.00", "note": "Deposit"}
    loan = ok(hr.act("asha").post(f"{LOANS}/add", json=terms), 201)["id"]
    ok(hr.act("admin").post(f"{LOANS}/{loan}/move", json={"move": "approve"}), 204)
    detail = ok(hr.act("asha").get(f"{LOANS}/{loan}"))
    assert detail["loan"]["next_period"] == "2026-12"
    assert [r["period"] for r in detail["schedule"]] == ["2026-12", "2027-01"]


async def test_days_outside_1900_to_2200_are_refused_on_every_leave_attendance_and_hiring_date(
    hr: HR,
) -> None:
    paid = kinds(hr)["casual"]
    admin = hr.act("admin")
    for far in ("0002-01-01", "1899-12-31", "2201-01-01", "9999-12-31"):
        span = {"first": far, "last": far}
        for path in (
            f"{LEAVE}/days",
            f"{LEAVE}/calendar",
            f"{ATTEND}/days",
            f"{ATTEND}/punches",
            f"{ATTEND}/late",
            f"{ATTEND}/roster",
        ):
            assert problem(admin.get(path, params=span)) == (422, "invalid"), (path, far)
        leave = {"leave_type_id": paid, "starts_on": far, "ends_on": far, "reason": "Trip"}
        assert problem(hr.act("asha").post(f"{LEAVE}/requests/add", json=leave)) == (
            422,
            "invalid",
        )
        late = {"work_on": far, "reason": "Metro"}
        assert problem(hr.act("asha").post(f"{ATTEND}/late/reason", json=late)) == (
            422,
            "invalid",
        )
    for loose in ("2026-10-1", "2026-10-01T00:00:00", "20261001", "1759276800"):
        span = {"first": loose, "last": loose}
        assert problem(admin.get(f"{LEAVE}/days", params=span)) == (422, "invalid"), loose
    person_id = candidate(hr)["id"]
    born = {"joined_on": "2026-10-01", "born_on": "1899-12-31"}
    joined = admin.post(f"{HIRING}/candidates/{person_id}/join", json=born)
    assert problem(joined) == (422, "invalid")
    edge = {"first": "2200-12-30", "last": "2200-12-31"}
    assert ok(admin.get(f"{LEAVE}/days", params=edge)) == []


async def test_a_leave_balance_date_outside_1900_to_2200_is_refused_not_a_crash(hr: HR) -> None:
    kinds(hr)
    shown = [
        problem(hr.act("asha").get(f"{LEAVE}/balances", params={"on": far}))
        for far in ("0001-01-01", "1899-12-31", "2201-01-01", "9999-12-31")
    ]
    assert shown == [(422, "invalid")] * 4


async def test_staff_read_their_own_attendance_without_naming_themselves_and_no_one_elses(
    hr: HR,
) -> None:
    set_up(hr)
    punch_a_week(hr)
    ok(punch(hr, "cara", (date(2026, 10, 6), 10, 5), "in"), 201)
    ok(punch(hr, "cara", (date(2026, 10, 6), 18, 30), "out"), 201)
    week = {"first": "2026-10-05", "last": "2026-10-09"}
    asha, ben, cara = hr.member("asha"), hr.member("ben"), hr.member("cara")
    for path in ("days", "late", "punches"):
        url = f"{ATTEND}/{path}"
        unnamed = ok(hr.act("asha").get(url, params=week))
        assert unnamed, path
        assert {x["staff_member_id"] for x in unnamed} == {asha}, path
        named = ok(hr.act("asha").get(url, params={**week, "staff_member_id": asha}))
        assert unnamed == named, path
        for someone in (ben, cara):
            peek = hr.act("asha").get(url, params={**week, "staff_member_id": someone})
            assert problem(peek) == DENIED, (path, someone)
        grants = await resolved(hr.engine, hr.tenant, hr.people["asha"].account)
        assert ok(granted(hr, "asha", grants).get(url, params=week)) == unnamed, path
        team = {x["staff_member_id"] for x in ok(hr.act("lead").get(url, params=week))}
        assert cara not in team, path
        other = hr.act("lead").get(url, params={**week, "staff_member_id": cara})
        assert problem(other) == (403, "attendance.not_yours_to_see"), path
        everyone = {x["staff_member_id"] for x in ok(hr.act("admin").get(url, params=week))}
        assert {asha, cara} <= everyone, path
    shown = ok(hr.act("cara").get(f"{ATTEND}/days", params=week))
    assert {d["staff_member_id"] for d in shown} == {cara}
    assert (
        problem(hr.act("asha", without=("attendance.punch",)).get(f"{ATTEND}/days", params=week))
        == DENIED
    )

    there = await second_company(hr)
    theirs = ok(there.act("asha").get(f"{ATTEND}/days", params=week))
    assert {d["staff_member_id"] for d in theirs} == {there.member("asha")}
    peek = there.act("admin").get(f"{ATTEND}/days", params={**week, "staff_member_id": asha})
    assert problem(peek) == (403, "attendance.not_yours_to_see")


async def test_an_account_with_no_staff_record_reads_named_people_only_with_view(
    hr: HR,
) -> None:
    hr.people["owner"] = Someone(
        await person(hr.engine, hr.tenant), uuid7(), hr.people["admin"].capabilities
    )
    asha = hr.member("asha")
    named = {**OCTOBER, "staff_member_id": asha}
    for path in (f"{ATTEND}/punches", f"{ATTEND}/days", f"{LEAVE}/days"):
        ok(hr.act("owner").get(path, params=named))
    ok(hr.act("owner").get(f"{LEAVE}/balances", params={"staff_member_id": asha}))
    for path, view in (
        (f"{ATTEND}/days", "attendance.view"),
        (f"{ATTEND}/punches", "attendance.view"),
        (f"{LEAVE}/days", "leave.view"),
    ):
        assert problem(hr.act("owner", without=(view,)).get(path, params=named)) == DENIED, path
    blind = hr.act("owner", without=("leave.view",))
    assert problem(blind.get(f"{LEAVE}/balances", params={"staff_member_id": asha})) == DENIED
    assert problem(hr.act("owner").get(f"{LEAVE}/balances")) == (422, "leave.no_staff_record")

    there = await second_company(hr)
    there.people["owner"] = Someone(
        await person(there.engine, there.tenant), uuid7(), there.people["admin"].capabilities
    )
    for path, code in (
        (f"{ATTEND}/days", "attendance.not_yours_to_see"),
        (f"{LEAVE}/days", "leave.not_yours_to_see"),
    ):
        assert problem(there.act("owner").get(path, params=named)) == (403, code), path
