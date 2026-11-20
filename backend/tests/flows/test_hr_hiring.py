import re
from collections.abc import Iterator
from datetime import datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx2
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.attendance.conftest import department
from tests.auth.conftest import (
    ORIGIN,
    PADDING,
    PASSWORD,
    RP_ID,
    account,
    attempt,
    csrf,
    deliver,
    link_token,
    master_keyset,
    require_second_factor,
    signed_in,
    use,
)
from tests.auth.test_second_factor import enrol_authenticator
from tests.conftest import clear_limits
from tests.flows.hr import ok, problem
from tests.permissions.conftest import join_role
from titlecrm.core import crypto
from titlecrm.core.config import settings
from titlecrm.infrastructure import email, pwned
from titlecrm.main import create_app
from titlecrm.modules.auth.rules import PASSKEY_METHOD
from titlecrm.modules.permissions.models import BuiltinRole

HIRING = "/api/recruitment"
STAFF = "/api/staff"
CHOSEN = "harbour lantern quietly drifting"
IST = ZoneInfo("Asia/Kolkata")


@pytest.fixture(name="browser")
def browser_fixture(
    app_url: str, owner: Engine, monkeypatch: pytest.MonkeyPatch
) -> Iterator[TestClient]:
    for key, value in {
        "TITLECRM_ENVIRONMENT": "test",
        "TITLECRM_DATABASE_URL": app_url,
        "TITLECRM_PASSWORD_PEPPER": "test pepper",
        "TITLECRM_SESSION_SECRET": "test session secret",
        "TITLECRM_ALLOWED_ORIGINS": f'["{ORIGIN}"]',
        "TITLECRM_PASSKEY_RP_ID": RP_ID,
        "TITLECRM_MASTER_KEYSET": master_keyset(),
        "TITLECRM_APP_BASE_URL": ORIGIN,
    }.items():
        monkeypatch.setenv(key, value)
    settings.cache_clear()
    crypto.master.cache_clear()
    email.OUTBOX.clear()
    clear_limits(owner)
    monkeypatch.setattr(email, "TRANSPORT", httpx2.MockTransport(lambda _: httpx2.Response(503)))
    monkeypatch.setattr(
        pwned, "TRANSPORT", httpx2.MockTransport(lambda _: httpx2.Response(200, text=PADDING))
    )
    with TestClient(create_app(), base_url="https://testserver") as served:
        yield served
    settings.cache_clear()
    crypto.master.cache_clear()
    crypto._handles.clear()


def post(client: TestClient, path: str, body: dict[str, Any] | None = None) -> Any:
    return client.post(path, json=body or {}, headers=csrf(client))


def walk_the_pipeline(client: TestClient, team: UUID) -> tuple[str, str]:
    opening = {
        "title": "Title searcher",
        "department_id": str(team),
        "seats": 1,
        "reason": "Backlog",
    }
    assert post(client, f"{HIRING}/openings/add", {**opening, "seats": 0}).status_code == 422
    job = ok(post(client, f"{HIRING}/openings/add", opening), 201)
    people = {}
    for name in ("Ravi Naidu", "Meera Iyer"):
        body = {
            "opening_id": job["id"],
            "full_name": name,
            "experience_years": "2.5",
            "source": "Naukri",
        }
        people[name] = ok(post(client, f"{HIRING}/candidates/add", body), 201)
    ravi, meera = people["Ravi Naidu"]["id"], people["Meera Iyer"]["id"]
    assert people["Ravi Naidu"]["stage"] == "applied"
    stages = [ok(post(client, f"{HIRING}/candidates/{ravi}/advance"))["stage"] for _ in range(2)]
    assert stages == ["screened", "interview"]
    assert ok(post(client, f"{HIRING}/candidates/{ravi}/back"))["stage"] == "screened"
    stages = [ok(post(client, f"{HIRING}/candidates/{ravi}/advance"))["stage"] for _ in range(3)]
    assert stages == ["interview", "offer", "verification"]
    for _ in range(3):
        ok(post(client, f"{HIRING}/candidates/{meera}/advance"))
    out = ok(
        post(client, f"{HIRING}/candidates/{meera}/withdraw", {"reason": "Took another offer"})
    )
    assert (out["stage"], out["left_stage"], out["rejected_reason"]) == (
        "rejected",
        "offer",
        "Took another offer",
    )
    assert out["withdrawn_at"] is not None
    assert out["withdrawn_by_id"] is not None
    assert problem(post(client, f"{HIRING}/candidates/{meera}/advance")) == (
        409,
        "recruitment.no_next",
    )
    joined_early = post(client, f"{HIRING}/candidates/{meera}/join", {"joined_on": "2026-10-01"})
    assert problem(joined_early) == (409, "recruitment.not_verified")
    assert ok(post(client, f"{HIRING}/candidates/{meera}/reopen"))["stage"] == "offer"
    assert ok(post(client, f"{HIRING}/candidates/{meera}/advance"))["stage"] == "verification"
    history = ok(client.get(f"{HIRING}/candidates/{meera}"))["events"]
    assert [e["to_stage"] for e in history][-3:] == ["withdrawn", "offer", "verification"]
    return ravi, meera


def join_and_prepare(client: TestClient, ravi: str, meera: str, team: UUID) -> dict[str, Any]:
    today = datetime.now(IST).date().isoformat()
    work_email = f"ravi-{ravi[-8:]}@acme.example"
    joined = ok(
        post(
            client,
            f"{HIRING}/candidates/{ravi}/join",
            {"joined_on": today, "work_email": work_email},
        ),
        201,
    )
    staff = joined["staff"]
    assert (joined["candidate"]["stage"], staff["origin"], staff["department_ids"]) == (
        "joined",
        "hired",
        [str(team)],
    )
    assert (staff["full_name"], staff["joined_on"], staff["account_id"]) == (
        "Ravi Naidu",
        today,
        None,
    )
    again = post(client, f"{HIRING}/candidates/{ravi}/join", {"joined_on": today})
    assert problem(again) == (409, "recruitment.already_joined")
    full = post(client, f"{HIRING}/candidates/{meera}/join", {"joined_on": today})
    assert problem(full) == (409, "recruitment.no_seat")
    [opening] = ok(client.get(f"{HIRING}/openings"))
    assert (opening["seats"], opening["filled"]) == (1, 1)
    first = ok(client.get(f"{STAFF}/{staff['id']}/checklist"))
    assert (first["applies"], first["done"], first["total"]) == (True, 3, 9)
    ok(
        post(
            client,
            f"{STAFF}/{staff['id']}/pay/set",
            {"annual_ctc": "480000.00", "ctc_effective_on": today},
        )
    )
    assert ok(client.get(f"{STAFF}/{staff['id']}/checklist"))["done"] == 4
    shift = {"code": "india", "name": "India", "starts_at": "09:30", "duration_minutes": 540}
    made = ok(post(client, "/api/attendance/shifts/add", shift), 201)
    week = {str(day): made["id"] for day in range(1, 8)}
    ok(
        post(
            client, "/api/attendance/roster/pattern", {"staff_member_id": staff["id"], "days": week}
        ),
        204,
    )
    ok(post(client, "/api/leave/types/install-defaults"), 201)
    invited = ok(post(client, f"{STAFF}/{staff['id']}/invite"))
    assert invited["staff"]["account_status"] == "invited"
    assert problem(post(client, f"{STAFF}/{staff['id']}/invite")) == (409, "staff.already_invited")
    return {**invited["staff"], "work_email": work_email}


def first_day(client: TestClient, staff: dict[str, Any]) -> None:
    me = ok(client.get("/api/auth/me"))
    assert me["account_id"] == staff["account_id"]
    balances = ok(client.get("/api/leave/balances"))
    assert (balances["staff_member_id"], balances["full_name"]) == (staff["id"], "Ravi Naidu")
    assert {b["code"] for b in balances["balances"]} >= {"paid", "casual", "sick"}
    today = ok(client.get("/api/attendance/today"))
    assert (today["day"]["staff_member_id"], today["on_the_clock"]) == (staff["id"], False)
    punched = ok(post(client, "/api/attendance/punch", {"direction": "in"}), 201)
    assert punched["staff_member_id"] == staff["id"]
    assert ok(client.get("/api/payslips")) == []
    assert ok(client.get("/api/payslips/claims")) == []
    assert problem(client.get(STAFF))[0] == 403
    assert problem(client.get(f"{HIRING}/candidates"))[0] == 403


async def test_a_candidate_is_hired_joins_is_invited_and_signs_in_to_their_own_records(
    browser: TestClient, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    await require_second_factor(company_engine, tenant)
    admin = await account(company_engine, tenant, f"admin-{tenant.hex}@acme.example")
    await join_role(company_engine, tenant, admin, BuiltinRole.ADMIN)
    use(browser, await signed_in(company_engine, tenant, admin, PASSKEY_METHOD))
    team = await department(company_engine, tenant)
    ravi, meera = walk_the_pipeline(browser, team)
    staff = join_and_prepare(browser, ravi, meera, team)
    token = await link_token(company_engine, owner, UUID(staff["account_id"]))
    browser.cookies.clear()
    accepted = browser.post("/api/auth/invite/accept", json={"token": token, "password": CHOSEN})
    assert (accepted.status_code, accepted.json()) == (200, {"next": "sign_in"})
    assert problem(attempt(browser, staff["work_email"], PASSWORD)) == (401, "auth.sign_in_failed")
    assert attempt(browser, staff["work_email"], CHOSEN).json()["next"] == "email_code"
    texts = await deliver(company_engine, owner, UUID(staff["account_id"]))
    code = re.search(r"sign-in code is (\d{6})", texts[-1])
    assert code is not None
    signing = browser.post("/api/auth/sign-in/email-code", json={"code": code[1]})
    assert signing.json()["next"] == "enrol_second_factor"
    enrol_authenticator(browser)
    first_day(browser, staff)
