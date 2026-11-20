import asyncio
from collections.abc import Awaitable, Callable
from datetime import date, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text

from tests.attendance.conftest import Someone
from tests.conftest import provision, run_jobs
from tests.flows.hr import DENIED, HR, crew, hr_fixture, ok, problem
from tests.permissions.conftest import person, resolved
from titlecrm.core.context import RequestContext, Resolved, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Problem
from titlecrm.modules.payroll import service as payroll
from titlecrm.modules.payroll.schemas import ClaimDecisionCreate, RunCreate
from titlecrm.modules.recruitment import service as recruitment
from titlecrm.modules.recruitment.schemas import RejectCreate, WithdrawCreate

__all__ = ["hr_fixture"]

D = Decimal
LEAVE = "/api/leave"
STAFF = "/api/staff"
HIRING = "/api/recruitment"
PAYROLL = "/api/payroll"
SLIPS = "/api/payslips"
LOANS = "/api/loans"
PETTY = "/api/petty-cash"
OCT = "2026-10"
OCTOBER = {"first": "2026-10-01", "last": "2026-10-31"}
pytestmark = pytest.mark.usefixtures("jobs")

type Step[T] = Callable[[RequestContext], Awaitable[T]]


UNPAID = {"code": "unpaid", "name": "Unpaid leave", "paid": False}


def kinds(hr: HR) -> dict[str, str]:
    made = ok(hr.act("admin").post(f"{LEAVE}/types/install-defaults"), 201)
    unpaid = ok(hr.act("admin").post(f"{LEAVE}/types/add", json=UNPAID), 201)
    return {t["code"]: t["id"] for t in [*made, unpaid]}


def approved_leave(hr: HR, who: str, kind: str, days: tuple[str, str], lead: str = "lead") -> str:
    body = {"leave_type_id": kind, "starts_on": days[0], "ends_on": days[1], "reason": "Trip"}
    made = ok(hr.act(who).post(f"{LEAVE}/requests/add", json=body), 201)
    decided = {"decision": "approved"}
    ok(hr.act(lead).post(f"{LEAVE}/requests/{made['id']}/decide", json=decided), 204)
    return made["id"]


def statuses(owner: Engine, member: str) -> dict[str, str]:
    with owner.connect() as db:
        rows = db.execute(
            text("SELECT id::text, status FROM leave_requests WHERE staff_member_id = :m"),
            {"m": member},
        ).all()
    return {row[0]: row[1] for row in rows}


def leave_on(hr: HR, who: str, left_on: str) -> dict[str, Any]:
    body = {"left_on": left_on, "reason": "Resigned"}
    return ok(hr.act("admin").post(f"{STAFF}/{hr.member(who)}/leave", json=body))


def file_claim(hr: HR, who: str, label: str, amount: str) -> dict[str, Any]:
    body = {"label": label, "amount": amount}
    return ok(hr.act(who).post(f"{SLIPS}/claims/add", json=body), 201)


def decide_claim(hr: HR, who: str, claim: str, decision: str = "approved") -> Any:
    return hr.act(who).post(f"{PAYROLL}/claims/{claim}/decide", json={"decision": decision})


def candidate(hr: HR, name: str = "Ravi Naidu") -> dict[str, Any]:
    opening = {
        "title": "Title searcher",
        "department_id": str(hr.departments["search"]),
        "seats": 1,
        "reason": "Backlog",
    }
    job = ok(hr.act("admin").post(f"{HIRING}/openings/add", json=opening), 201)
    body = {"opening_id": job["id"], "full_name": name, "source": "Naukri"}
    return ok(hr.act("admin").post(f"{HIRING}/candidates/add", json=body), 201)


def payslip(hr: HR, run: str, who: str) -> dict[str, Any]:
    return ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}/payslips/{hr.member(who)}"))


def adds_up(found: dict[str, Any]) -> None:
    assert sum(D(x["amount"]) for x in found["earnings"]) == D(found["gross"])
    deductions = sum(D(x["amount"]) for x in found["deductions"])
    paid_back = sum(D(x["amount"]) for x in found["reimbursements"])
    assert D(found["net"]) == D(found["gross"]) - deductions + paid_back


async def second_company(hr: HR) -> HR:
    tenant = await provision(hr.engine)
    people, departments = await crew(hr.engine, tenant)
    return HR(hr.app, hr.http, hr.engine, tenant, hr.clock, people, departments)


def as_(hr: HR, who: str) -> RequestContext:
    person = hr.people[who]
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(person.account),
        tenant_id=hr.tenant,
        capabilities=person.capabilities,
        now=hr.clock.at,
        stepped_up_at=hr.clock.at - timedelta(seconds=5),
    )


async def attempt[T](hr: HR, ctx: RequestContext, step: Step[T]) -> T | tuple[int, str]:
    try:
        async with transaction(hr.engine, ctx) as scoped:
            return await step(scoped)
    except Problem as refused:
        return int(refused.status), refused.code


async def test_someone_brought_back_before_the_clean_up_runs_keeps_their_future_leave(
    hr: HR, owner: Engine
) -> None:
    paid = kinds(hr)["casual"]
    hr.clock.set(date(2026, 10, 5), 10)
    later = approved_leave(hr, "asha", paid, ("2026-10-26", "2026-10-27"))
    hr.clock.set(date(2026, 10, 20), 18)
    leave_on(hr, "asha", "2026-10-20")
    back = ok(hr.act("admin").post(f"{STAFF}/{hr.member('asha')}/reactivate"))
    assert (back["employment_status"], back["left_on"]) == ("active", None)
    await run_jobs(hr.engine)
    assert statuses(owner, hr.member("asha")) == {later: "approved"}


async def test_leaving_again_on_a_later_day_clears_only_the_leave_after_the_new_last_day(
    hr: HR, owner: Engine
) -> None:
    paid = kinds(hr)["casual"]
    hr.clock.set(date(2026, 10, 5), 10)
    kept = approved_leave(hr, "asha", paid, ("2026-10-22", "2026-10-22"))
    dropped = approved_leave(hr, "asha", paid, ("2026-10-27", "2026-10-27"))
    hr.clock.set(date(2026, 10, 24), 18)
    leave_on(hr, "asha", "2026-10-20")
    ok(hr.act("admin").post(f"{STAFF}/{hr.member('asha')}/reactivate"))
    leave_on(hr, "asha", "2026-10-23")
    await run_jobs(hr.engine)
    assert statuses(owner, hr.member("asha")) == {kept: "approved", dropped: "cancelled"}


async def test_a_second_company_cannot_see_or_touch_the_first_companys_people_records(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 20), 10)
    paid = kinds(hr)["casual"]
    leave = approved_leave(hr, "asha", paid, ("2026-10-26", "2026-10-26"))
    person = candidate(hr)
    claim = file_claim(hr, "asha", "Taxi to the county office", "640.00")
    ok(decide_claim(hr, "admin", claim["id"]))
    terms = {"kind": "advance", "amount": "10000.00", "emi": "6000.00", "note": "Deposit"}
    loan = ok(hr.act("asha").post(f"{LOANS}/add", json=terms), 201)
    box_body = {
        "name": "Front desk",
        "custodian_staff_id": hr.member("asha"),
        "float_amount": "5000.00",
        "entry_limit": "1000.00",
    }
    box = ok(hr.act("admin").post(f"{PETTY}/boxes/add", json=box_body), 201)
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]

    other = await second_company(hr)
    them = other.act("admin")
    asha = hr.member("asha")
    missing = (404, "recruitment.candidate_not_found")
    assert problem(them.get(f"{HIRING}/candidates/{person['id']}")) == missing
    for step in ("back", "reopen", "advance"):
        assert problem(them.post(f"{HIRING}/candidates/{person['id']}/{step}")) == missing
    gone = them.post(f"{HIRING}/candidates/{person['id']}/withdraw", json={"reason": "Gone"})
    assert problem(gone) == missing
    assert ok(them.get(f"{HIRING}/candidates")) == []
    assert problem(them.get(f"{STAFF}/{asha}/checklist")) == (404, "staff.not_found")
    assert ok(them.get(f"{PAYROLL}/claims")) == []
    assert problem(decide_claim(other, "admin", claim["id"], "declined")) == (
        404,
        "payroll.claim_not_found",
    )
    seen = them.get(f"{LEAVE}/days", params={**OCTOBER, "staff_member_id": asha})
    assert problem(seen) == (403, "leave.not_yours_to_see")
    assert ok(them.get(f"{LEAVE}/days", params=OCTOBER)) == []
    decided = them.post(f"{LEAVE}/requests/{leave}/decide", json={"decision": "declined"})
    assert problem(decided)[0] == 404
    assert problem(them.get(f"{LOANS}/{loan['id']}")) == (404, "loans.not_found")
    assert problem(them.get(f"{PETTY}/boxes/{box['id']}")) == (404, "petty_cash.not_found")
    assert problem(them.post(f"{PETTY}/boxes/add", json=box_body)) == (
        404,
        "petty_cash.custodian_not_found",
    )
    approve = other.act("second").post(f"{PAYROLL}/runs/{run}/approve")
    assert problem(approve) == (404, "payroll.run_not_found")
    theirs = ok(them.post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    extra = {"staff_member_id": asha, "kind": "reimbursement", "label": "Taxi", "amount": "1.00"}
    added = them.post(f"{PAYROLL}/runs/{theirs}/adjustments/add", json=extra)
    assert problem(added) == (404, "payroll.person_not_found")
    people = {p["staff_member_id"] for p in ok(them.get(f"{PAYROLL}/runs/{theirs}"))["people"]}
    assert people == {other.member(k) for k in ("asha", "ben", "cara")}
    assert payslip(other, theirs, "asha")["reimbursements"] == []
    assert payslip(hr, run, "asha")["reimbursements"] == [
        {"code": "", "label": "Claim: Taxi to the county office", "amount": "640.00"}
    ]
    peek = other.act("admin").get(f"{PAYROLL}/runs/{run}/payslips/{asha}")
    assert problem(peek) == (404, "payroll.run_not_found")


async def test_the_wrong_role_or_department_is_refused_with_the_right_error(hr: HR) -> None:
    hr.clock.set(date(2026, 10, 20), 10)
    paid = kinds(hr)["casual"]
    approved_leave(hr, "asha", paid, ("2026-10-26", "2026-10-26"))
    person = candidate(hr)
    claim = file_claim(hr, "asha", "Taxi", "640.00")
    asha = hr.member("asha")
    assert problem(hr.act("lead").get(f"{STAFF}/{asha}/checklist")) == DENIED
    assert problem(hr.act("asha").get(f"{STAFF}/{asha}/checklist")) == DENIED
    for step in ("back", "reopen"):
        assert problem(hr.act("lead").post(f"{HIRING}/candidates/{person['id']}/{step}")) == DENIED
    withdraw = hr.act("asha").post(
        f"{HIRING}/candidates/{person['id']}/withdraw", json={"reason": "Gone"}
    )
    assert problem(withdraw) == DENIED
    other = hr.act("other_lead").get(f"{LEAVE}/days", params={**OCTOBER, "staff_member_id": asha})
    assert problem(other) == (403, "leave.not_yours_to_see")
    assert ok(hr.act("other_lead").get(f"{LEAVE}/days", params=OCTOBER)) == []
    peer = hr.act("ben").get(f"{LEAVE}/days", params={**OCTOBER, "staff_member_id": asha})
    assert problem(peer) == DENIED
    assert problem(decide_claim(hr, "lead", claim["id"])) == DENIED
    assert problem(hr.act("lead").get(f"{PAYROLL}/claims")) == DENIED
    assert problem(hr.act("cara", without=("payslips.own",)).get(f"{SLIPS}/claims")) == DENIED
    shown = ok(hr.act("admin").get(f"{PAYROLL}/claims"))
    assert [(c["id"], c["can_decide"]) for c in shown] == [(claim["id"], True)]
    viewer = ok(hr.act("asha", "payroll.view", "payroll.manage").get(f"{PAYROLL}/claims"))
    assert [(c["id"], c["can_decide"]) for c in viewer] == [(claim["id"], False)]
    assert problem(decide_claim(hr, "admin", str(UUID(int=7)))) == (
        404,
        "payroll.claim_not_found",
    )


@pytest.mark.concurrency
async def test_two_people_deciding_one_claim_at_once_leave_one_decision_and_one_409(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 20), 10)
    claim = UUID(file_claim(hr, "asha", "Taxi", "640.00")["id"])
    first, second = await asyncio.gather(
        attempt(
            hr,
            as_(hr, "admin"),
            lambda ctx: payroll.decide_claim(ctx, claim, ClaimDecisionCreate(decision="approved")),
        ),
        attempt(
            hr,
            as_(hr, "second"),
            lambda ctx: payroll.decide_claim(ctx, claim, ClaimDecisionCreate(decision="declined")),
        ),
    )
    outcomes = [first, second]
    refusals = [o for o in outcomes if isinstance(o, tuple)]
    assert refusals == [(409, "payroll.claim_decided")]
    [mine] = ok(hr.act("asha").get(f"{SLIPS}/claims"))
    winner = next(o for o in outcomes if not isinstance(o, tuple))
    assert mine["status"] == getattr(winner, "status", None)


@pytest.mark.concurrency
async def test_a_claim_decided_while_the_run_is_approved_is_either_paid_or_refused(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 20), 10)
    claim = UUID(file_claim(hr, "asha", "Taxi", "640.00")["id"])
    hr.clock.set(date(2026, 11, 3), 11)
    run = UUID(ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"])
    approved, decided = await asyncio.gather(
        attempt(hr, as_(hr, "second"), lambda ctx: payroll.approve_run(ctx, run)),
        attempt(
            hr,
            as_(hr, "admin"),
            lambda ctx: payroll.decide_claim(ctx, claim, ClaimDecisionCreate(decision="approved")),
        ),
    )
    assert not isinstance(approved, tuple)
    frozen = payslip(hr, str(run), "asha")
    assert frozen["live"] is False
    if isinstance(decided, tuple):
        assert decided == (409, "payroll.claim_month_closed")
        assert frozen["reimbursements"] == []
    else:
        assert [r["amount"] for r in frozen["reimbursements"]] == ["640.00"]
    adds_up(frozen)


@pytest.mark.concurrency
async def test_withdrawing_and_rejecting_one_candidate_at_once_keeps_one_and_answers_409(
    hr: HR,
) -> None:
    person = UUID(candidate(hr)["id"])
    out = await asyncio.gather(
        attempt(
            hr,
            as_(hr, "admin"),
            lambda ctx: recruitment.withdraw_candidate(ctx, person, WithdrawCreate(reason="Gone")),
        ),
        attempt(
            hr,
            as_(hr, "second"),
            lambda ctx: recruitment.reject_candidate(ctx, person, RejectCreate(reason="No fit")),
        ),
    )
    refusals = sorted(o for o in out if isinstance(o, tuple))
    assert len(refusals) == 1
    assert refusals[0] in {(409, "recruitment.cannot_reject"), (409, "recruitment.cannot_withdraw")}
    shown = ok(hr.act("admin").get(f"{HIRING}/candidates/{person}"))
    assert shown["candidate"]["stage"] == "rejected"
    assert shown["candidate"]["left_stage"] == "applied"
    outcome = "withdrawn" if shown["candidate"]["withdrawn_at"] else "rejected"
    moves = [(e["from_stage"], e["to_stage"]) for e in shown["events"]]
    assert moves[0] == (None, "applied")
    assert moves[1:] == [("applied", outcome)]


async def test_each_hiring_step_run_twice_is_refused_the_second_time(hr: HR) -> None:
    person = candidate(hr)["id"]
    url = f"{HIRING}/candidates/{person}"
    admin = hr.act("admin")
    assert problem(admin.post(f"{url}/back")) == (409, "recruitment.no_previous")
    for _ in range(4):
        ok(admin.post(f"{url}/advance"))
    assert problem(admin.post(f"{url}/advance")) == (409, "recruitment.use_join")
    assert ok(admin.post(f"{url}/back"))["stage"] == "offer"
    ok(admin.post(f"{url}/withdraw", json={"reason": "Took another offer"}))
    assert problem(admin.post(f"{url}/withdraw", json={"reason": "Again"})) == (
        409,
        "recruitment.cannot_withdraw",
    )
    assert problem(admin.post(f"{url}/reject", json={"reason": "Again"})) == (
        409,
        "recruitment.cannot_reject",
    )
    assert problem(admin.post(f"{url}/back")) == (409, "recruitment.cannot_move_back")
    reopened = ok(admin.post(f"{url}/reopen"))
    assert (reopened["stage"], reopened["left_stage"], reopened["rejected_reason"]) == (
        "offer",
        None,
        None,
    )
    assert problem(admin.post(f"{url}/reopen")) == (409, "recruitment.not_rejected")
    ok(admin.post(f"{url}/advance"))
    joined = ok(admin.post(f"{url}/join", json={"joined_on": "2026-10-01"}), 201)
    assert joined["candidate"]["stage"] == "joined"
    assert problem(admin.post(f"{url}/back")) == (409, "recruitment.cannot_move_back")
    assert problem(admin.post(f"{url}/withdraw", json={"reason": "Late"})) == (
        409,
        "recruitment.cannot_withdraw",
    )
    assert problem(admin.post(f"{url}/join", json={"joined_on": "2026-10-01"})) == (
        409,
        "recruitment.already_joined",
    )


async def test_claim_amounts_are_exact_paise_and_odd_amounts_are_refused(hr: HR) -> None:
    hr.clock.set(date(2026, 10, 20), 10)
    for amount in ("640.005", "0", "0.00", "-1.00", "1e3", " 10.00", 640.5):
        made = hr.act("asha").post(f"{SLIPS}/claims/add", json={"label": "Taxi", "amount": amount})
        assert made.status_code == 422, (amount, made.text)
    for label in ("", "   ", "\t"):
        blank = hr.act("asha").post(f"{SLIPS}/claims/add", json={"label": label, "amount": "1.00"})
        assert problem(blank) == (422, "invalid"), label
    trimmed = file_claim(hr, "asha", "  Stamp paper  ", "1.00")
    assert trimmed["label"] == "Stamp paper"
    long = hr.act("asha").post(f"{SLIPS}/claims/add", json={"label": "x" * 81, "amount": "1.00"})
    assert long.status_code == 422
    ok(decide_claim(hr, "admin", trimmed["id"], "declined"))
    for amount in ("0.10", "0.20", "0.01"):
        ok(decide_claim(hr, "admin", file_claim(hr, "asha", "Stamp", amount)["id"]))
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    live = payslip(hr, run, "asha")
    assert D(live["reimbursed"]) == D("0.31")
    adds_up(live)
    ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    frozen = payslip(hr, run, "asha")
    assert (frozen["reimbursed"], frozen["net"]) == ("0.31", live["net"])
    adds_up(frozen)


async def test_a_month_too_big_for_a_payslip_is_refused_up_front_and_large_pay_still_reads(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 20), 10)
    huge = file_claim(hr, "asha", "Typo", "999999999999.99")
    assert problem(decide_claim(hr, "admin", huge["id"])) == (409, "payroll.extras_too_large")
    big = file_claim(hr, "asha", "Big but possible", "60000000000.00")
    ok(decide_claim(hr, "admin", big["id"]))
    tipping = file_claim(hr, "asha", "One more", "40000000000.00")
    assert problem(decide_claim(hr, "admin", tipping["id"])) == (409, "payroll.extras_too_large")
    assert ok(decide_claim(hr, "admin", huge["id"], "declined"))["status"] == "declined"
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    arrears = {
        "staff_member_id": hr.member("cara"),
        "kind": "arrears",
        "label": "Typo",
        "amount": "999999999999.99",
    }
    added = hr.act("admin").post(f"{PAYROLL}/runs/{run}/adjustments/add", json=arrears)
    assert problem(added) == (409, "payroll.extras_too_large")
    ok(
        hr.act("admin").post(
            f"{PAYROLL}/runs/{run}/adjustments/add", json={**arrears, "amount": "25000000000.00"}
        ),
        201,
    )
    cara = payslip(hr, run, "cara")
    assert D(cara["gross"]) > D("25000000000")
    assert "Crore" in cara["net_in_words"]
    adds_up(cara)
    asha = payslip(hr, run, "asha")
    assert D(asha["reimbursed"]) == D("60000000000.00")
    adds_up(asha)
    approved = ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    assert approved["status"] == "approved"
    assert payslip(hr, run, "cara")["net"] == cara["net"]


async def test_the_claim_month_follows_the_staff_clock_across_midnight_and_new_year(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 31), 23, 59)
    assert file_claim(hr, "asha", "Late cab", "100.00")["month"] == OCT
    hr.clock.set(date(2026, 11, 1), 0, 1)
    assert hr.clock.at.date() == date(2026, 10, 31)
    assert file_claim(hr, "asha", "Early cab", "100.00")["month"] == "2026-11"
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    assert file_claim(hr, "asha", "Draft first", "100.00")["month"] == OCT
    ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    assert file_claim(hr, "asha", "After approval", "100.00")["month"] == "2026-11"
    hr.clock.set(date(2026, 12, 31), 20)
    for month in ("2026-11", "2026-12"):
        made = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": month}), 201)
        ok(hr.act("second").post(f"{PAYROLL}/runs/{made['id']}/approve"))
    assert file_claim(hr, "asha", "New year", "100.00")["month"] == "2027-01"
    waiting = ok(hr.act("admin").get(f"{PAYROLL}/claims", params={"status": "waiting"}))
    closed = {c["label"]: c["can_decide"] for c in waiting}
    assert closed == {
        "Late cab": False,
        "Early cab": False,
        "Draft first": False,
        "After approval": False,
        "New year": True,
    }


async def test_a_loan_asked_for_just_after_midnight_in_india_starts_the_month_after_next(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 11, 1), 0, 30)
    assert hr.clock.at.date() == date(2026, 10, 31)
    terms = {"kind": "advance", "amount": "10000.00", "emi": "6000.00", "note": "Deposit"}
    made = ok(hr.act("asha").post(f"{LOANS}/add", json=terms), 201)
    assert made["next_period"] == "2026-12"
    ok(hr.act("admin").post(f"{LOANS}/{made['id']}/move", json={"move": "approve"}), 204)
    [mine] = ok(hr.act("asha").get(LOANS))
    assert (mine["taken_on"], mine["next_period"]) == ("2026-11-01", "2026-12")


async def test_the_joining_checklist_window_closes_on_the_ninety_first_day_in_india(
    hr: HR,
) -> None:
    body = {"full_name": "Nisha Pillai", "joined_on": "2026-08-07"}
    hr.clock.set(date(2026, 8, 7), 10)
    made = ok(hr.act("admin").post(f"{STAFF}/add", json=body), 201)
    hr.clock.set(date(2026, 11, 5), 0, 30)
    shown = ok(hr.act("admin").get(f"{STAFF}/{made['id']}/checklist"))
    assert (shown["applies"], shown["total"]) == (True, 9)
    hr.clock.set(date(2026, 11, 6), 0, 30)
    assert hr.clock.at.date() == date(2026, 11, 5)
    late = ok(hr.act("admin").get(f"{STAFF}/{made['id']}/checklist"))
    assert (late["applies"], late["total"], late["steps"]) == (False, 0, [])


async def test_leave_cleared_after_a_month_is_approved_leaves_its_payslip_as_approved(
    hr: HR, owner: Engine
) -> None:
    unpaid = kinds(hr)["unpaid"]
    hr.clock.set(date(2026, 10, 5), 10)
    dropped = approved_leave(hr, "asha", unpaid, ("2026-10-26", "2026-10-27"))
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    await run_jobs(hr.engine)
    before = payslip(hr, run, "asha")
    assert D(before["days"]["unpaid_leave"]) == 2
    leave_on(hr, "asha", "2026-10-20")
    await run_jobs(hr.engine)
    assert statuses(owner, hr.member("asha")) == {dropped: "cancelled"}
    assert payslip(hr, run, "asha") == before


def signed_in(hr: HR, who: str, grants: Resolved) -> TestClient:
    person = hr.people[who]
    found = Identity(
        hr.tenant,
        UserActor(person.account),
        grants.held,
        stepped_up_at=hr.clock.at - timedelta(seconds=5),
        granted=grants.grants,
    )
    hr.app.dependency_overrides[identity] = lambda: found
    return hr.http


async def test_role_grants_and_legacy_capabilities_see_and_decide_the_same_leave(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 5), 10)
    paid = kinds(hr)["casual"]
    approved_leave(hr, "asha", paid, ("2026-10-12", "2026-10-12"))
    approved_leave(hr, "cara", paid, ("2026-10-13", "2026-10-13"), "other_lead")
    for who in ("lead", "other_lead", "admin"):
        legacy = ok(hr.act(who).get(f"{LEAVE}/days", params=OCTOBER))
        grants = await resolved(hr.engine, hr.tenant, hr.people[who].account)
        granted = ok(signed_in(hr, who, grants).get(f"{LEAVE}/days", params=OCTOBER))
        assert granted == legacy, who
    seen = {d["staff_member_id"] for d in ok(hr.act("lead").get(f"{LEAVE}/days", params=OCTOBER))}
    assert seen == {hr.member("asha")}
    body = {"leave_type_id": paid, "starts_on": "2026-10-20", "ends_on": "2026-10-20"}
    made = ok(hr.act("cara").post(f"{LEAVE}/requests/add", json={**body, "reason": "Visit"}), 201)
    grants = await resolved(hr.engine, hr.tenant, hr.people["lead"].account)
    refused = signed_in(hr, "lead", grants).post(
        f"{LEAVE}/requests/{made['id']}/decide", json={"decision": "approved"}
    )
    assert problem(refused) == (403, "leave.other_department")
    grants = await resolved(hr.engine, hr.tenant, hr.people["second"].account)
    decided = signed_in(hr, "second", grants).post(
        f"{LEAVE}/requests/{made['id']}/decide", json={"decision": "approved"}
    )
    assert decided.status_code == 204, decided.text
    claim = file_claim(hr, "cara", "Cab", "50.00")
    url = f"{PAYROLL}/claims/{claim['id']}/decide"
    without = hr.act("admin", without=("payroll.manage",))
    assert problem(without.post(url, json={"decision": "approved"})) == DENIED
    held = ok(hr.act("ben", "payroll.manage").post(url, json={"decision": "approved"}))
    assert (held["status"], held["decided_by_id"]) == ("approved", str(hr.people["ben"].account))


@pytest.mark.concurrency
async def test_two_admins_making_and_approving_the_same_months_run_at_once_get_one_each(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 11, 3), 11)
    made = await asyncio.gather(
        attempt(hr, as_(hr, "admin"), lambda ctx: payroll.create_run(ctx, RunCreate(month=OCT))),
        attempt(hr, as_(hr, "second"), lambda ctx: payroll.create_run(ctx, RunCreate(month=OCT))),
    )
    assert [o for o in made if isinstance(o, tuple)] == [(409, "payroll.run_exists")]
    [run] = [UUID(str(o.id)) for o in made if not isinstance(o, tuple)]
    approver = "admin" if isinstance(made[0], tuple) else "second"
    approved = await asyncio.gather(
        attempt(hr, as_(hr, approver), lambda ctx: payroll.approve_run(ctx, run)),
        attempt(hr, as_(hr, approver), lambda ctx: payroll.approve_run(ctx, run)),
    )
    assert [o for o in approved if isinstance(o, tuple)] == [(409, "payroll.run_state")]
    shown = ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}"))
    assert (shown["run"]["status"], shown["run"]["payslip_count"]) == ("approved", 3)


async def test_a_leavers_approved_claims_are_paid_once_in_the_settlement(hr: HR) -> None:
    hr.clock.set(date(2026, 10, 15), 10)
    october = file_claim(hr, "asha", "Taxi", "640.00")
    ok(decide_claim(hr, "admin", october["id"]))
    declined = file_claim(hr, "asha", "Lunch", "90.00")
    ok(decide_claim(hr, "admin", declined["id"], "declined"))
    paid_in_run = file_claim(hr, "ben", "Stamp paper", "75.00")
    ok(decide_claim(hr, "admin", paid_in_run["id"]))
    hr.clock.set(date(2026, 11, 1), 10)
    november = file_claim(hr, "asha", "Courier", "120.00")
    assert november["month"] == "2026-11"
    ok(decide_claim(hr, "admin", november["id"]))
    hr.clock.set(date(2026, 11, 2), 18)
    leave_on(hr, "asha", "2026-10-20")
    body = {"staff_member_id": hr.member("asha"), "last_working_on": "2026-10-20"}
    made = ok(hr.act("admin").post(f"{PAYROLL}/settlements/add", json=body), 201)
    lines = [(line["label"], line["amount"]) for line in made["lines"]]
    assert [x for x in lines if x[0].startswith("Claim: ")] == [
        ("Claim: Taxi", "640.00"),
        ("Claim: Courier", "120.00"),
    ]
    assert sum(D(amount) for _, amount in lines) == D(made["net"])
    hr.clock.set(date(2026, 11, 3), 11)
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": OCT}), 201)["id"]
    people = {
        p["staff_member_id"] for p in ok(hr.act("admin").get(f"{PAYROLL}/runs/{run}"))["people"]
    }
    assert hr.member("asha") not in people
    ok(hr.act("second").post(f"{PAYROLL}/settlements/{made['id']}/approve"), 204)
    ok(hr.act("second").post(f"{PAYROLL}/runs/{run}/approve"))
    assert [r["amount"] for r in payslip(hr, run, "ben")["reimbursements"]] == ["75.00"]
    leave_on(hr, "ben", "2026-10-31")
    ben = {"staff_member_id": hr.member("ben"), "last_working_on": "2026-10-31"}
    settled = ok(hr.act("admin").post(f"{PAYROLL}/settlements/preview", json=ben))
    assert [x["label"] for x in settled["lines"] if x["label"].startswith("Claim: ")] == []


async def test_a_day_outside_1900_to_2200_is_refused_as_invalid_on_every_hr_read(hr: HR) -> None:
    far = {"first": "0002-01-01", "last": "0002-01-05"}
    late = {"first": "9999-12-27", "last": "9999-12-31"}
    for path in (f"{LEAVE}/days", f"{LEAVE}/calendar", "/api/attendance/days"):
        for wanted in (far, late):
            assert problem(hr.act("admin").get(path, params=wanted)) == (422, "invalid"), path
    edge = {"first": "1900-01-01", "last": "1900-01-02"}
    assert ok(hr.act("admin").get(f"{LEAVE}/days", params=edge)) == []
    person_id = candidate(hr)["id"]
    joined = hr.act("admin").post(
        f"{HIRING}/candidates/{person_id}/join", json={"joined_on": "0002-01-01"}
    )
    assert problem(joined) == (422, "invalid")


async def test_a_claim_the_approved_settlement_cannot_pay_is_refused_and_can_still_be_declined(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 9, 15), 10)
    september = file_claim(hr, "asha", "Train", "300.00")
    assert september["month"] == "2026-09"
    hr.clock.set(date(2026, 10, 15), 10)
    october = file_claim(hr, "asha", "Taxi", "640.00")
    late = file_claim(hr, "asha", "Courier", "120.00")
    hr.clock.set(date(2026, 11, 2), 18)
    leave_on(hr, "asha", "2026-10-20")
    body = {"staff_member_id": hr.member("asha"), "last_working_on": "2026-10-20"}
    made = ok(hr.act("admin").post(f"{PAYROLL}/settlements/add", json=body), 201)
    ok(decide_claim(hr, "admin", october["id"]))
    stale = hr.act("second").post(f"{PAYROLL}/settlements/{made['id']}/approve")
    assert problem(stale) == (409, "payroll.settlement_stale")
    ok(hr.act("admin").post(f"{PAYROLL}/settlements/{made['id']}/discard"), 204)
    made = ok(hr.act("admin").post(f"{PAYROLL}/settlements/add", json=body), 201)
    ok(hr.act("second").post(f"{PAYROLL}/settlements/{made['id']}/approve"), 204)
    assert problem(decide_claim(hr, "admin", late["id"])) == (
        409,
        "payroll.claim_after_settlement",
    )
    declined = ok(decide_claim(hr, "admin", late["id"], "declined"))
    assert declined["status"] == "declined"
    ok(decide_claim(hr, "admin", september["id"]))
    run = ok(hr.act("admin").post(f"{PAYROLL}/runs/add", json={"month": "2026-09"}), 201)["id"]
    assert [r["label"] for r in payslip(hr, run, "asha")["reimbursements"]] == ["Claim: Train"]
    [settled] = [
        s for s in ok(hr.act("admin").get(f"{PAYROLL}/settlements")) if s["id"] == made["id"]
    ]
    claimed = [x["label"] for x in settled["lines"] if x["label"].startswith("Claim: ")]
    assert (settled["status"], claimed) == ("approved", ["Claim: Taxi"])


@pytest.mark.concurrency
async def test_a_claim_approved_while_the_settlement_is_approved_is_paid_once_or_refused(
    hr: HR,
) -> None:
    hr.clock.set(date(2026, 10, 15), 10)
    claim = UUID(file_claim(hr, "asha", "Taxi", "640.00")["id"])
    hr.clock.set(date(2026, 11, 2), 18)
    leave_on(hr, "asha", "2026-10-20")
    body = {"staff_member_id": hr.member("asha"), "last_working_on": "2026-10-20"}
    made = UUID(ok(hr.act("admin").post(f"{PAYROLL}/settlements/add", json=body), 201)["id"])
    settled, decided = await asyncio.gather(
        attempt(hr, as_(hr, "second"), lambda ctx: payroll.approve_settlement(ctx, made)),
        attempt(
            hr,
            as_(hr, "admin"),
            lambda ctx: payroll.decide_claim(ctx, claim, ClaimDecisionCreate(decision="approved")),
        ),
    )
    [found] = [s for s in ok(hr.act("admin").get(f"{PAYROLL}/settlements")) if s["id"] == str(made)]
    paid = [x["amount"] for x in found["lines"] if x["label"] == "Claim: Taxi"]
    if isinstance(decided, tuple):
        assert (decided, settled, found["status"], paid) == (
            (409, "payroll.claim_after_settlement"),
            None,
            "approved",
            [],
        )
    else:
        assert settled == (409, "payroll.settlement_stale")
        assert (found["status"], paid) == ("draft", [])


async def test_an_admin_with_no_staff_record_reads_a_named_persons_days_and_leave(
    hr: HR,
) -> None:
    hr.people["owner"] = Someone(
        await person(hr.engine, hr.tenant), uuid7(), hr.people["admin"].capabilities
    )
    named = {**OCTOBER, "staff_member_id": hr.member("asha")}
    for path in ("/api/attendance/days", "/api/attendance/late", f"{LEAVE}/days"):
        found = ok(hr.act("owner").get(path, params=named))
        assert {x["staff_member_id"] for x in found} <= {hr.member("asha")}, path
    who = {"staff_member_id": hr.member("asha")}
    balances = ok(hr.act("owner").get(f"{LEAVE}/balances", params=who))
    assert balances["staff_member_id"] == hr.member("asha")
    own = {"first": "2026-10-01", "last": "2026-10-31"}
    assert problem(
        hr.act("owner", without=("attendance.view",)).get("/api/attendance/days", params=own)
    ) == (
        422,
        "attendance.no_staff_record",
    )
