import asyncio
from collections.abc import Awaitable, Callable
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import client
from tests.conftest import provision
from tests.flows.access import ACCESS, MISSING, ROLES, Company, company_fixture, ok, problem
from tests.permissions.conftest import resolved
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.errors import Problem
from titlecrm.modules.permissions import service
from titlecrm.modules.permissions.jobs import sweep
from titlecrm.modules.permissions.models import BuiltinRole
from titlecrm.modules.permissions.schemas import AccessCreate, RoleUpdate
from titlecrm.modules.reports.setup import setup_steps

__all__ = ["client", "company_fixture"]

IST = ZoneInfo("Asia/Kolkata")
NEW_YORK = ZoneInfo("America/New_York")
CHANGES = "/api/permissions/changes"
HISTORY = "/api/permissions/changes/history"
ACCOUNT = "/api/permissions/accounts/{}"
STAFF = "/api/staff"
SETUP = "/api/setup"
WAITING = text(
    "SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'"
    " AND (query LIKE '%pg_advisory_xact_lock%' OR query LIKE 'UPDATE roles%')"
)

type Step[T] = Callable[[RequestContext], Awaitable[T]]


async def acting(company: Company, name: str) -> RequestContext:
    account = company.accounts[name]
    found = await resolved(company.engine, company.tenant, account)
    now = datetime.now(UTC)
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(account),
        tenant_id=company.tenant,
        capabilities=found.held,
        granted=found.grants,
        access_version=found.version,
        roles=found.roles,
        passkey_session=True,
        now=now,
        stepped_up_at=now,
    )


async def attempt[T](
    engine: AsyncEngine, ctx: RequestContext, step: Step[T]
) -> T | tuple[int, str]:
    try:
        async with transaction(engine, ctx) as scoped:
            return await step(scoped)
    except Problem as refusal:
        return int(refusal.status), refusal.code


async def waiting(engine: AsyncEngine) -> None:
    for _ in range(150):
        async with engine.connect() as db:
            if (await db.execute(WAITING)).scalar_one():
                return
        await asyncio.sleep(0.02)
    raise AssertionError("the second change never waited for the first")


def held_roles(company: Company, name: str) -> list[tuple[str, bool, bool]]:
    return [(r["name"], r["primary"], r["ends_at"] is not None) for r in company.me(name)["roles"]]


def later(days: int) -> str:
    return (datetime.now(UTC) + timedelta(days=days)).replace(microsecond=0).isoformat()


def membership(account: UUID, role: str, member: bool) -> dict[str, Any]:
    return {"account_id": str(account), "kind": "role", "subject_id": role, "member": member}


async def second_company(company: Company) -> Company:
    other = Company(company.http, company.engine, company.owner, await provision(company.engine))
    await other.hire("owner", BuiltinRole.ADMIN)
    return other


async def test_a_second_company_cannot_see_or_change_the_first_companys_access(
    company: Company,
) -> None:
    asha = await company.hire("asha")
    mine = company.roles()
    night = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Night shift", "from_template": "processor", "reason": "Night floor"},
        ),
        201,
    )
    ok(
        company.post(
            "owner",
            ACCESS.format(asha),
            {"role_id": mine["Staff"]["id"], "second_role_id": night["id"], "reason": "Nights"},
        )
    )
    other = await second_company(company)
    theirs = other.roles()
    assert "Night shift" not in theirs
    assert {r["id"] for r in theirs.values()}.isdisjoint({r["id"] for r in mine.values()})

    nothing: dict[str, str] = {}
    for path, body in (
        (f"{ROLES}/{night['id']}/change", {"name": "Taken over"}),
        (f"{ROLES}/{night['id']}/remove", {"move_to": theirs["Staff"]["id"], "reason": "Mine"}),
        (f"{ROLES}/preview", {"role_id": night["id"], "grants": nothing}),
    ):
        assert problem(other.post("owner", path, body)) == (404, "permissions.role_not_found")
    copied = {"name": "Copy", "copy_of": night["id"], "reason": "Copy theirs"}
    assert problem(other.post("owner", f"{ROLES}/add", copied)) == (
        404,
        "permissions.role_not_found",
    )
    give = {"role_id": theirs["Staff"]["id"], "reason": "Take their person"}
    assert problem(other.post("owner", ACCESS.format(asha), give))[0] == 404
    bob = await other.hire("bob")
    foreign_second = {**give, "second_role_id": night["id"]}
    assert problem(other.post("owner", ACCESS.format(bob), foreign_second)) == (
        404,
        "permissions.role_not_found",
    )
    legacy = {
        "memberships": [membership(asha, theirs["Staff"]["id"], True)],
        "reason": "Through the old endpoint",
    }
    assert problem(other.post("owner", CHANGES, legacy)) == (404, "permissions.unknown_subject")

    assert problem(other.get("owner", ACCOUNT.format(asha))) == (
        404,
        "permissions.unknown_subject",
    )
    assert problem(other.get("owner", ACCOUNT.format(uuid7()))) == (
        404,
        "permissions.unknown_subject",
    )
    assert ok(other.get("owner", ACCOUNT.format(bob)))["memberships"][0]["name"] == "Staff"
    assert ok(other.get("owner", HISTORY, role_id=night["id"])) == []
    holders = ok(other.get("owner", "/api/permissions/capabilities/orders.view/holders"))
    assert str(asha) not in {h["account_id"] for h in holders}
    staff = {row["key"]: row for row in ok(other.get("owner", SETUP))}["staff"]
    assert staff["count"] == 0

    after = company.roles()
    assert after["Night shift"]["name"] == "Night shift"
    assert held_roles(company, "asha") == [("Staff", True, False), ("Night shift", False, False)]


async def test_removing_a_job_role_onto_the_persons_second_role_makes_that_their_job_role(
    company: Company,
) -> None:
    ravi = await company.hire("ravi")
    roles = company.roles()
    night = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Night shift", "from_template": "processor", "reason": "Night floor"},
        ),
        201,
    )
    ok(
        company.post(
            "owner",
            ACCESS.format(ravi),
            {
                "role_id": night["id"],
                "second_role_id": roles["Lead"]["id"],
                "second_ends_at": later(3),
                "reason": "Leads the floor this week",
            },
        )
    )
    assert held_roles(company, "ravi") == [("Night shift", True, False), ("Lead", False, True)]

    remove = {"move_to": roles["Lead"]["id"], "reason": "Nights end"}
    ok(company.post("owner", f"{ROLES}/{night['id']}/remove", remove), 204)
    assert held_roles(company, "ravi") == [("Lead", True, False)]
    lead = company.roles()["Lead"]["holders"]
    assert [(h["account_id"], h["primary"], h["ends_at"]) for h in lead] == [
        (str(ravi), True, None)
    ]
    await sweep(company.engine)
    assert held_roles(company, "ravi") == [("Lead", True, False)]


async def test_a_blank_role_name_is_refused_on_create_and_rename(company: Company) -> None:
    assert problem(company.post("owner", f"{ROLES}/add", {"name": "   "}))[0] == 422
    staff = company.roles()["Staff"]["id"]
    assert problem(company.post("owner", f"{ROLES}/{staff}/change", {"name": " \t "}))[0] == 422
    assert "" not in company.roles()
    made = ok(company.post("owner", f"{ROLES}/add", {"name": "  Floor  "}), 201)
    assert made["name"] == "Floor"
    separator = ok(company.post("owner", f"{ROLES}/add", {"name": "\x1f"}), 201)
    assert separator["name"] == "\x1f"
    assert problem(company.post("owner", f"{ROLES}/add", {"name": "Floor"})) == (
        409,
        "permissions.role_name_taken",
    )


async def test_two_renames_to_the_same_name_at_once_answer_409_not_a_crash(
    company: Company,
) -> None:
    first = ok(company.post("owner", f"{ROLES}/add", {"name": "Desk A"}), 201)["id"]
    second = ok(company.post("owner", f"{ROLES}/add", {"name": "Desk B"}), 201)["id"]
    ctx = await acting(company, "owner")
    async with transaction(company.engine, ctx) as opened:
        await service.change_role(opened, UUID(first), RoleUpdate(name="Front desk"))
        racing = asyncio.create_task(
            attempt(
                company.engine,
                ctx,
                lambda scoped: service.change_role(
                    scoped, UUID(second), RoleUpdate(name="Front desk")
                ),
            )
        )
        await waiting(company.engine)
    assert await racing == (409, "permissions.role_name_taken")
    names = company.roles()
    assert names["Front desk"]["id"] == first
    assert names["Desk B"]["id"] == second


async def test_a_change_by_someone_whose_own_access_changed_meanwhile_is_refused(
    company: Company,
) -> None:
    await company.hire("meera", BuiltinRole.ADMIN)
    priya = await company.hire("priya")
    roles = company.roles()
    stale = await acting(company, "meera")
    demote = {"role_id": roles["Staff"]["id"], "reason": "Meera steps down"}
    ok(company.post("owner", ACCESS.format(company.accounts["meera"]), demote))

    promote = AccessCreate(role_id=UUID(roles["Company admin"]["id"]), reason="Priya owns it now")
    refused = await attempt(
        company.engine, stale, lambda ctx: service.change_access(ctx, priya, promote)
    )
    assert refused == (409, "permissions.access_changed")
    assert held_roles(company, "priya") == [("Staff", True, False)]

    fresh = await acting(company, "owner")
    done = await attempt(
        company.engine, fresh, lambda ctx: service.change_access(ctx, priya, promote)
    )
    assert not isinstance(done, tuple)
    assert held_roles(company, "priya") == [("Company admin", True, False)]


async def test_two_owners_demoting_each_other_at_once_leave_exactly_one_owner(
    company: Company,
) -> None:
    meera = await company.hire("meera", BuiltinRole.ADMIN)
    boss = company.accounts["owner"]
    staff = UUID(company.roles()["Staff"]["id"])
    down = AccessCreate(role_id=staff, reason="Steps down")
    by_owner, by_meera = await acting(company, "owner"), await acting(company, "meera")
    outcomes = await asyncio.gather(
        attempt(company.engine, by_owner, lambda ctx: service.change_access(ctx, meera, down)),
        attempt(company.engine, by_meera, lambda ctx: service.change_access(ctx, boss, down)),
    )
    refusals = [o for o in outcomes if isinstance(o, tuple)]
    assert len(refusals) == 1
    assert refusals[0] in ((409, "permissions.last_owner"), (409, "permissions.access_changed"))
    owners = company.roles("owner" if not isinstance(outcomes[0], tuple) else "meera")[
        "Company admin"
    ]["holders"]
    assert len(owners) == 1


async def test_the_old_change_endpoint_keeps_one_job_role_and_never_a_second_owner(
    company: Company,
) -> None:
    asha = await company.hire("asha")
    roles = company.roles()
    owner, lead, staff = (roles[n]["id"] for n in ("Company admin", "Lead", "Staff"))

    as_second = {"memberships": [membership(asha, owner, True)], "reason": "Owner on the side"}
    assert problem(company.post("owner", CHANGES, as_second)) == (409, "permissions.owner_second")
    assert held_roles(company, "asha") == [("Staff", True, False)]

    swap = {
        "memberships": [membership(asha, lead, True), membership(asha, staff, False)],
        "reason": "Asha leads now",
    }
    ok(company.post("owner", CHANGES, swap), 201)
    assert held_roles(company, "asha") == [("Lead", True, False)]
    assert "orders.view.all" in company.me("asha")["capabilities"]

    both = {"memberships": [membership(asha, staff, True)], "reason": "Also processes"}
    ok(company.post("owner", CHANGES, both), 201)
    assert held_roles(company, "asha") == [("Lead", True, False), ("Staff", False, False)]
    drop_job = {"memberships": [membership(asha, lead, False)], "reason": "No longer leads"}
    assert problem(company.post("owner", CHANGES, drop_job)) == (
        409,
        "permissions.job_role_needed",
    )
    assert held_roles(company, "asha") == [("Lead", True, False), ("Staff", False, False)]

    deny = {
        "grants": [
            {"kind": "role", "subject_id": staff, "capability": "invoices.view", "effect": "deny"}
        ],
        "reason": "No invoices",
    }
    assert problem(company.post("owner", CHANGES, deny)) == (422, "permissions.no_deny")
    allow = {**deny, "grants": [{**deny["grants"][0], "effect": "allow"}]}
    ok(company.post("owner", CHANGES, allow), 201)
    mine = company.me("asha")
    assert "invoices.view" in mine["capabilities"]
    assert mine["grants"]["invoices.view"] == "company"
    holders = ok(company.get("owner", "/api/permissions/capabilities/invoices.view/holders"))
    assert {(h["account_id"], h["holds"]) for h in holders} == {
        (str(company.accounts["owner"]), True),
        (str(asha), True),
    }


async def test_the_holiday_step_reads_each_calendars_year_in_its_own_zone(
    company: Company,
) -> None:
    ok(
        company.post(
            "owner",
            "/api/company/holidays/add",
            {"day": "2027-01-26", "name": "Republic Day", "calendar": "staff"},
        ),
        201,
    )
    ok(
        company.post(
            "owner",
            "/api/company/holidays/add",
            {"day": "2026-12-25", "name": "Christmas", "calendar": "client"},
        ),
        201,
    )
    new_year_in_india = datetime(2027, 1, 1, 1, 30, tzinfo=IST)
    assert new_year_in_india.astimezone(NEW_YORK).date() == date(2026, 12, 31)
    ctx = RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(company.accounts["owner"]),
        tenant_id=company.tenant,
        capabilities=frozenset({"company.manage"}),
        now=new_year_in_india.astimezone(UTC),
    )
    async with transaction(company.engine, ctx, read_only=True) as scoped:
        found = {row.key: row for row in await setup_steps(scoped)}
    assert (found["holidays"].done, found["holidays"].missing) == (True, [])
    a_day_on = replace(ctx, now=(new_year_in_india + timedelta(days=1)).astimezone(UTC))
    async with transaction(company.engine, a_day_on, read_only=True) as scoped:
        found = {row.key: row for row in await setup_steps(scoped)}
    assert found["holidays"].missing == ["client holidays"]


async def test_reactivating_someone_gives_back_only_access_the_reactivator_holds(
    company: Company,
) -> None:
    arun = await company.hire("arun")
    admin = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Admin", "from_template": "admin", "reason": "Runs the system"},
        ),
        201,
    )
    ok(company.post("owner", ACCESS.format(arun), {"role_id": admin["id"], "reason": "Arun"}))
    today = datetime.now(IST).date().isoformat()
    leaving = {"left_on": today, "reason": "Resigned"}
    owner_leaves = company.post("arun", f"{STAFF}/{company.members['owner']}/leave", leaving)
    assert problem(owner_leaves) == (409, "permissions.last_owner")

    await company.hire("meera", BuiltinRole.ADMIN)
    meera = company.members["meera"]
    ok(company.post("owner", f"{STAFF}/{meera}/leave", leaving))
    access = ACCOUNT.format(company.accounts["meera"])
    assert ok(company.get("owner", access))["grants"] == []

    back = f"{STAFF}/{meera}/reactivate"
    assert problem(company.post("arun", back)) == (403, "permissions.beyond_own")
    assert ok(company.get("owner", access))["grants"] == []
    assert ok(company.post("owner", back))["employment_status"] == "active"


async def test_an_ended_second_role_is_not_shown_as_held_and_the_sweep_runs_once(
    company: Company,
) -> None:
    uma = await company.hire("uma")
    roles = company.roles()
    body = {
        "role_id": roles["Staff"]["id"],
        "second_role_id": roles["Lead"]["id"],
        "second_ends_at": later(2),
        "reason": "Covers the lead",
    }
    ok(company.post("owner", ACCESS.format(uma), body))
    with company.owner.begin() as db:
        db.execute(
            text(
                "UPDATE role_members SET ends_at = now() - interval '1 minute'"
                " WHERE account_id = :a AND NOT is_primary"
            ),
            {"a": uma},
        )
    lead = company.roles()["Lead"]
    assert (lead["members"], lead["holders"]) == (0, [])
    seen = ok(company.get("owner", ACCOUNT.format(uma)))
    assert [m["name"] for m in seen["memberships"]] == ["Staff"]
    assert held_roles(company, "uma") == [("Staff", True, False)]

    assert await sweep(company.engine) >= 1
    await sweep(company.engine)
    expired = [
        entry
        for entry in ok(company.get("owner", HISTORY, role_id=roles["Lead"]["id"]))
        if "role_expired" in entry["detail"]["change"]
    ]
    assert len(expired) == 1


async def test_end_dates_keep_their_instant_across_zones_and_a_repeated_change_is_a_no_op(
    company: Company,
) -> None:
    uma = await company.hire("uma")
    roles = company.roles()
    month_end = datetime(2099, 11, 30, 23, 59, 59, tzinfo=NEW_YORK)
    body = {
        "role_id": roles["Staff"]["id"],
        "second_role_id": roles["Lead"]["id"],
        "second_ends_at": month_end.isoformat(),
        "reason": "Covers until the month closes in New York",
    }
    naive = {**body, "second_ends_at": "2099-11-30T23:59:59"}
    assert problem(company.post("owner", ACCESS.format(uma), naive)) == (422, "invalid")
    first = ok(company.post("owner", ACCESS.format(uma), body))
    ends = datetime.fromisoformat(first["memberships"][1]["ends_at"])
    assert ends == month_end
    assert ends.astimezone(IST) == datetime(2099, 12, 1, 10, 29, 59, tzinfo=IST)
    again = ok(company.post("owner", ACCESS.format(uma), body))
    assert (again["gains"], again["losses"], again["narrowings"]) == ([], [], [])
    assert held_roles(company, "uma") == [("Staff", True, False), ("Lead", False, True)]
    shown = company.me("uma")["roles"][1]["ends_at"]
    assert datetime.fromisoformat(shown) == month_end

    now = datetime.now(UTC).replace(microsecond=0)
    at_now = {**body, "second_ends_at": now.isoformat()}
    assert problem(company.post("owner", ACCESS.format(uma), at_now)) == (
        422,
        "permissions.ends_in_past",
    )
    no_role = {"role_id": roles["Staff"]["id"], "second_ends_at": later(1), "reason": "Oops"}
    assert problem(company.post("owner", ACCESS.format(uma), no_role)) == (
        422,
        "permissions.end_without_role",
    )


async def test_wrong_role_scope_or_shape_is_refused_with_the_right_error(company: Company) -> None:
    lata = await company.hire("lata", BuiltinRole.LEAD)
    arun = await company.hire("arun")
    roles = company.roles()
    admin = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Admin", "from_template": "admin", "reason": "Runs the system"},
        ),
        201,
    )
    ok(company.post("owner", ACCESS.format(arun), {"role_id": admin["id"], "reason": "Arun"}))

    give = {"role_id": roles["Staff"]["id"], "reason": "Down a level"}
    assert problem(company.post("lata", ACCESS.format(arun), give)) == MISSING
    assert problem(company.post("lata", f"{ROLES}/add", {"name": "Mine"})) == MISSING

    widen = {"name": "Leave desk", "grants": {"leave.approve": "department"}, "reason": "Leave"}
    assert problem(company.post("arun", f"{ROLES}/add", widen)) == (
        403,
        "permissions.beyond_own",
    )
    viewer = {"name": "Leave viewer", "grants": {"leave.view": "department"}, "reason": "See"}
    ok(company.post("arun", f"{ROLES}/add", viewer), 201)
    hr = ok(
        company.post(
            "owner", f"{ROLES}/add", {"name": "HR", "from_template": "hr", "reason": "People"}
        ),
        201,
    )
    trimmed = {k: v for k, v in hr["grants"].items() if k != "pay.view"}
    trim = {"grants": trimmed, "reason": "No pay"}
    assert problem(company.post("arun", f"{ROLES}/{hr['id']}/change", trim)) == (
        403,
        "permissions.beyond_own",
    )
    assert problem(company.post("arun", ACCESS.format(lata), give)) == (
        403,
        "permissions.beyond_own",
    )

    for grants, code in (
        ({"orders.fly": "company"}, "permissions.unknown_permission"),
        ({"clients.view": "own"}, "permissions.scope_not_offered"),
        ({"orders.create": "department"}, "permissions.scope_not_offered"),
    ):
        body = {"name": f"Bad {code}", "grants": grants, "reason": "Bad"}
        assert problem(company.post("owner", f"{ROLES}/add", body)) == (422, code)
    both = {"name": "Both", "from_template": "hr", "copy_of": hr["id"], "reason": "Both"}
    assert problem(company.post("owner", f"{ROLES}/add", both)) == (422, "permissions.one_source")
    nowhere = {"name": "Nowhere", "from_template": "pilot", "reason": "None"}
    assert problem(company.post("owner", f"{ROLES}/add", nowhere)) == (
        404,
        "permissions.template_not_found",
    )
    remove = f"{ROLES}/{hr['id']}/remove"
    assert problem(company.post("owner", remove, {"move_to": hr["id"]})) == (
        422,
        "permissions.same_role",
    )
    assert problem(company.post("owner", remove, {"move_to": str(uuid7())})) == (
        404,
        "permissions.role_not_found",
    )
    ok(company.post("owner", remove), 204)
    assert problem(company.post("owner", remove)) == (404, "permissions.role_not_found")


def seats(company: Company, account: UUID) -> list[tuple[Any, ...]]:
    with company.owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT id, role_id, is_primary, ends_at, given_by, created_at FROM role_members"
                " WHERE account_id = :a ORDER BY is_primary DESC"
            ),
            {"a": account},
        ).all()
    return [tuple(row) for row in rows]


async def test_changing_the_job_role_keeps_the_second_role_its_end_and_who_gave_it(
    company: Company,
) -> None:
    uma = await company.hire("uma")
    meera = await company.hire("meera", BuiltinRole.ADMIN)
    roles = company.roles()
    night = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Night shift", "from_template": "processor", "reason": "Night floor"},
        ),
        201,
    )
    cover = {
        "role_id": roles["Staff"]["id"],
        "second_role_id": roles["Lead"]["id"],
        "second_ends_at": later(3),
        "reason": "Covers the lead",
    }
    ok(company.post("owner", ACCESS.format(uma), cover))
    second = seats(company, uma)[1]
    assert second[4] == company.accounts["owner"]

    role = f"{STAFF}/{company.members['uma']}/role"
    ok(company.post("meera", role, {"role_id": night["id"]}))
    assert held_roles(company, "uma") == [("Night shift", True, False), ("Lead", False, True)]
    job, kept = seats(company, uma)
    assert kept == second
    assert (job[1], job[4]) == (UUID(night["id"]), meera)

    with company.owner.begin() as db:
        db.execute(
            text(
                "UPDATE role_members SET ends_at = now() - interval '1 minute'"
                " WHERE account_id = :a AND NOT is_primary"
            ),
            {"a": uma},
        )
    ok(company.post("meera", role, {"role_id": roles["Staff"]["id"]}))
    assert held_roles(company, "uma") == [("Staff", True, False)]
    assert seats(company, uma)[1][0] == second[0]
    await sweep(company.engine)
    expired = [
        entry["detail"]["change"]["role_expired"]
        for entry in ok(company.get("owner", HISTORY, role_id=roles["Lead"]["id"]))
        if "role_expired" in entry["detail"]["change"]
    ]
    assert [(e["account_id"], e["given_by"]) for e in expired] == [
        (str(uma), str(company.accounts["owner"]))
    ]


async def test_renaming_a_held_role_moves_the_access_version_and_the_session_names_it(
    company: Company,
) -> None:
    await company.hire("asha")
    before = company.get("asha", "/api/auth/me")
    staff = company.roles()["Staff"]["id"]
    ok(company.post("owner", f"{ROLES}/{staff}/change", {"name": "Processor"}))
    after = company.get("asha", "/api/auth/me")
    assert after.headers["X-Access-Version"] != before.headers["X-Access-Version"]
    assert [r["name"] for r in ok(after)["roles"]] == ["Processor"]
    assert ok(after)["access_version"] == after.headers["X-Access-Version"]


async def test_renaming_ones_own_role_and_changing_its_grants_at_once_is_one_change(
    company: Company,
) -> None:
    arun = await company.hire("arun")
    admin = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Admin", "from_template": "admin", "reason": "Runs the system"},
        ),
        201,
    )
    ok(company.post("owner", ACCESS.format(arun), {"role_id": admin["id"], "reason": "Arun"}))
    before = company.get("arun", "/api/auth/me")
    narrower = {k: v for k, v in admin["grants"].items() if k != "counties.manage"}
    body = {"name": "Administrator", "grants": narrower, "reason": "No county edits"}
    changed = ok(company.post("arun", f"{ROLES}/{admin['id']}/change", body))
    assert (changed["name"], "counties.manage" in changed["grants"]) == ("Administrator", False)
    after = company.get("arun", "/api/auth/me")
    assert after.headers["X-Access-Version"] != before.headers["X-Access-Version"]
    assert [r["name"] for r in ok(after)["roles"]] == ["Administrator"]
