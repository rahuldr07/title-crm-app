from datetime import datetime
from typing import Any
from uuid import UUID, uuid7

import pytest
from sqlalchemy import text

from tests.auth.conftest import client
from tests.conftest import run_jobs
from tests.flows.access import ACCESS, MISSING, ROLES, Company, company_fixture, ok, problem
from tests.flows.test_access_adversarial import (
    ACCOUNT,
    HISTORY,
    IST,
    STAFF,
    acting,
    attempt,
    held_roles,
    later,
    seats,
    second_company,
)
from titlecrm.modules.permissions import service
from titlecrm.modules.permissions.jobs import sweep
from titlecrm.modules.permissions.models import BuiltinRole
from titlecrm.modules.permissions.schemas import AccessCreate

__all__ = ["client", "company_fixture"]

NOTIFICATIONS = "/api/notifications"
ENDED = "2026-11-01T20:00:00Z"
pytestmark = pytest.mark.usefixtures("jobs")


def version(company: Company, name: str) -> str:
    return company.get(name, "/api/auth/me").headers["X-Access-Version"]


def notices(company: Company, name: str) -> list[dict[str, Any]]:
    return ok(company.get(name, NOTIFICATIONS))["items"]


def full_name(company: Company, name: str) -> str:
    with company.owner.connect() as db:
        return db.execute(
            text("SELECT full_name FROM staff_members WHERE id = :m"),
            {"m": company.members[name]},
        ).scalar_one()


def admin_role(company: Company) -> dict[str, Any]:
    body = {"name": "Admin", "from_template": "admin", "reason": "Runs the system"}
    return ok(company.post("owner", f"{ROLES}/add", body), 201)


async def test_another_companys_or_a_made_up_account_reads_as_404_and_a_leaver_still_reads(
    company: Company,
) -> None:
    asha = await company.hire("asha")
    mine = ok(company.get("owner", ACCOUNT.format(asha)))
    assert [m["name"] for m in mine["memberships"]] == ["Staff"]
    other = await second_company(company)
    gone = (404, "permissions.unknown_subject")
    for account in (asha, uuid7(), company.accounts["owner"]):
        assert problem(other.get("owner", ACCOUNT.format(account))) == gone, account
    theirs = ok(other.get("owner", ACCOUNT.format(other.accounts["owner"])))
    assert [m["name"] for m in theirs["memberships"]] == ["Company admin"]
    preview = {"role_id": other.roles()["Staff"]["id"], "reason": "Take their person"}
    peek = other.post("owner", f"{ACCESS.format(asha)}/preview", preview)
    assert problem(peek)[0] == 404
    for account in (company.accounts["owner"], uuid7()):
        assert problem(company.get("asha", ACCOUNT.format(account))) == MISSING, account

    left = {"left_on": datetime.now(IST).date().isoformat(), "reason": "Resigned"}
    ok(company.post("owner", f"{STAFF}/{company.members['asha']}/leave", left))
    after = ok(company.get("owner", ACCOUNT.format(asha)))
    assert [m["name"] for m in after["memberships"]] == ["Staff"]


async def test_a_job_role_change_through_the_access_command_keeps_the_second_roles_row(
    company: Company,
) -> None:
    uma = await company.hire("uma")
    await company.hire("meera", BuiltinRole.ADMIN)
    roles = company.roles()
    night = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Night shift", "from_template": "processor", "reason": "Night floor"},
        ),
        201,
    )
    until = later(3)
    cover = {
        "role_id": roles["Staff"]["id"],
        "second_role_id": roles["Lead"]["id"],
        "second_ends_at": until,
        "reason": "Covers the lead",
    }
    ok(company.post("owner", ACCESS.format(uma), cover))
    _, second = seats(company, uma)
    assert second[4] == company.accounts["owner"]

    moved = {**cover, "role_id": night["id"], "reason": "Moves to nights"}
    shown = ok(company.post("meera", ACCESS.format(uma), moved))
    assert [(m["name"], m["primary"]) for m in shown["memberships"]] == [
        ("Night shift", True),
        ("Lead", False),
    ]
    job, kept = seats(company, uma)
    assert kept == second
    assert (job[1], job[4]) == (UUID(night["id"]), company.accounts["meera"])
    assert ok(company.post("meera", ACCESS.format(uma), moved))["gains"] == []
    assert seats(company, uma)[1] == second

    longer = {**moved, "second_ends_at": later(5), "reason": "Covers longer"}
    ok(company.post("meera", ACCESS.format(uma), longer))
    _, extended = seats(company, uma)
    assert (extended[1], extended[4]) == (second[1], company.accounts["meera"])
    assert extended[3] != second[3]

    promote = {"role_id": str(second[1])}
    ok(company.post("owner", f"{STAFF}/{company.members['uma']}/role", promote))
    assert held_roles(company, "uma") == [("Lead", True, False)]
    [only] = seats(company, uma)
    assert (only[1], only[2], only[3]) == (second[1], True, None)

    other = await second_company(company)
    taken = {"role_id": other.roles()["Staff"]["id"], "reason": "Take their person"}
    assert problem(other.post("owner", ACCESS.format(uma), taken))[0] == 404
    assert held_roles(company, "uma") == [("Lead", True, False)]


async def test_a_rename_moves_the_version_of_holders_only_and_a_demotion_refuses_stale_writes(
    company: Company,
) -> None:
    asha = await company.hire("asha")
    await company.hire("bob", BuiltinRole.LEAD)
    arun = await company.hire("arun")
    roles = company.roles()
    admin = admin_role(company)
    ok(company.post("owner", ACCESS.format(arun), {"role_id": admin["id"], "reason": "Arun"}))
    before = {name: version(company, name) for name in ("asha", "bob", "arun")}
    bob_caps = set(company.me("bob")["capabilities"])

    lead = roles["Lead"]["id"]
    assert problem(company.post("asha", f"{ROLES}/{lead}/change", {"name": "Boss"})) == MISSING
    ok(company.post("owner", f"{ROLES}/{lead}/change", {"name": "Team lead"}))
    assert version(company, "asha") == before["asha"]
    assert version(company, "arun") == before["arun"]
    assert version(company, "bob") != before["bob"]
    assert [r["name"] for r in company.me("bob")["roles"]] == ["Team lead"]
    assert set(company.me("bob")["capabilities"]) == bob_caps
    assert {"orders.view.all", "leave.approve", "attendance.view"} <= bob_caps
    ok(company.post("owner", f"{ROLES}/{lead}/change", {"name": "Lead"}))
    assert version(company, "bob") == before["bob"]

    night = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Night shift", "from_template": "processor", "reason": "Night floor"},
        ),
        201,
    )
    renamed = await acting(company, "arun")
    ok(company.post("owner", f"{ROLES}/{admin['id']}/change", {"name": "Administrator"}))
    move = AccessCreate(role_id=UUID(night["id"]), reason="Asha works nights")
    done = await attempt(
        company.engine, renamed, lambda ctx: service.change_access(ctx, asha, move)
    )
    assert not isinstance(done, tuple)
    assert held_roles(company, "asha") == [("Night shift", True, False)]
    fresh = await acting(company, "arun")
    assert fresh.access_version != renamed.access_version

    owners = next(r for r in company.roles().values() if r.get("is_owner"))
    lifted = AccessCreate(role_id=UUID(owners["id"]), reason="Asha runs it all")
    beyond = await attempt(
        company.engine, fresh, lambda ctx: service.change_access(ctx, asha, lifted)
    )
    assert beyond == (403, "permissions.beyond_own")
    demote = {"role_id": roles["Staff"]["id"], "reason": "Arun is back on the floor"}
    ok(company.post("owner", ACCESS.format(arun), demote))
    for step in (move, lifted):
        stale = await attempt(
            company.engine, fresh, lambda ctx, step=step: service.change_access(ctx, asha, step)
        )
        assert stale == (409, "permissions.access_changed")
    assert held_roles(company, "asha") == [("Night shift", True, False)]

    demoted = version(company, "arun")
    other = await second_company(company)
    renamed = other.post("owner", f"{ROLES}/{admin['id']}/change", {"name": "Mine"})
    assert problem(renamed) == (404, "permissions.role_not_found")
    assert version(company, "arun") == demoted


async def test_the_person_and_the_giver_hear_once_in_app_when_the_second_role_ends(
    company: Company,
) -> None:
    uma = await company.hire("uma")
    roles = company.roles()
    cover = {
        "role_id": roles["Staff"]["id"],
        "second_role_id": roles["Lead"]["id"],
        "second_ends_at": later(3),
        "reason": "Covers the lead",
    }
    ok(company.post("owner", ACCESS.format(uma), cover))
    other = await second_company(company)
    with company.owner.begin() as db:
        db.execute(
            text("UPDATE role_members SET ends_at = :e WHERE account_id = :a AND NOT is_primary"),
            {"e": ENDED, "a": uma},
        )
    assert await sweep(company.engine) >= 1
    await run_jobs(company.engine)
    await sweep(company.engine)
    await run_jobs(company.engine)

    [told] = notices(company, "uma")
    assert (told["kind"], told["title"], told["body"], told["link"]) == (
        "security_alert",
        "Your second role has ended",
        "Lead ended on 2 Nov 2026, as planned. Your job role is unchanged.",
        None,
    )
    [giver] = notices(company, "owner")
    assert (giver["kind"], giver["title"], giver["body"], giver["link"]) == (
        "security_alert",
        f"{full_name(company, 'uma')}'s second role has ended",
        "Lead, which you gave until 2 Nov 2026, has ended.",
        f"/staff/{company.members['uma']}",
    )
    assert held_roles(company, "uma") == [("Staff", True, False)]
    assert notices(other, "owner") == []
    expired = [
        entry["detail"]["change"]["role_expired"]
        for entry in ok(company.get("owner", HISTORY, role_id=roles["Lead"]["id"]))
        if "role_expired" in entry["detail"]["change"]
    ]
    assert [(e["account_id"], e["given_by"]) for e in expired] == [
        (str(uma), str(company.accounts["owner"]))
    ]
