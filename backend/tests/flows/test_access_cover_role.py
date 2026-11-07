from datetime import UTC, datetime, timedelta

from sqlalchemy import text

from tests.auth.conftest import client
from tests.flows.access import ACCESS, MISSING, ROLES, Company, company_fixture, ok, problem
from titlecrm.modules.permissions.jobs import sweep

__all__ = ["client", "company_fixture"]

UNTIL = (datetime.now(UTC) + timedelta(days=24)).replace(microsecond=0).isoformat()
REASON = "Covers while the HR manager is away"
VERSION = "X-Access-Version"


async def test_a_job_role_and_a_second_role_until_a_date_that_ends_by_itself(
    company: Company,
) -> None:
    uma = await company.hire("uma")
    member = company.members["uma"]
    roles = company.roles()
    lead, staff = roles["Lead"]["id"], roles["Staff"]["id"]

    ok(company.post("owner", f"/api/staff/{member}/role", {"role_id": lead}))
    assert [(r["name"], r["primary"]) for r in company.me("uma")["roles"]] == [("Lead", True)]

    approver = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {
                "name": "HR approver",
                "grants": {
                    "attendance.view": "company",
                    "attendance.approve": "company",
                    "leave.view": "company",
                    "leave.approve": "company",
                    "people.view": "company",
                },
                "reason": "Approves leave and attendance company-wide, never pay",
            },
        ),
        201,
    )
    body = {
        "role_id": lead,
        "second_role_id": approver["id"],
        "second_ends_at": UNTIL,
        "reason": REASON,
    }
    before = company.get("uma", "/api/auth/me")
    preview = ok(company.post("owner", f"{ACCESS.format(uma)}/preview", body))
    assert [(g["permission"], g["was"], g["scope"]) for g in preview["gains"]] == [
        ("attendance.approve", "department", "company"),
        ("attendance.view", "department", "company"),
        ("leave.approve", "department", "company"),
        ("leave.view", "department", "company"),
        ("people.view", "department", "company"),
    ]
    assert company.me("uma")["grants"]["leave.approve"] == "department"

    for wrong, expected in (
        ({"second_role_id": roles["Company admin"]["id"]}, (409, "permissions.owner_second")),
        ({"second_role_id": lead}, (422, "permissions.same_role")),
        (
            {"second_ends_at": (datetime.now(UTC) - timedelta(hours=1)).isoformat()},
            (422, "permissions.ends_in_past"),
        ),
    ):
        assert problem(company.post("owner", ACCESS.format(uma), {**body, **wrong})) == expected
    assert problem(company.post("uma", ACCESS.format(uma), body)) == MISSING

    given = ok(company.post("owner", ACCESS.format(uma), body))
    assert [(m["name"], m["primary"]) for m in given["memberships"]] == [
        ("Lead", True),
        ("HR approver", False),
    ]
    after = company.get("uma", "/api/auth/me")
    mine = ok(after)
    assert after.headers[VERSION] != before.headers[VERSION]
    assert (mine["grants"]["leave.approve"], mine["grants"]["orders.view"]) == (
        "company",
        "department",
    )
    assert [(r["name"], r["ends_at"] is not None) for r in mine["roles"]] == [
        ("Lead", False),
        ("HR approver", True),
    ]
    assert "pay.view" not in mine["grants"]
    assert problem(company.get("uma", "/api/payroll/runs")) == MISSING

    holders = company.roles()["HR approver"]["holders"]
    assert [(h["account_id"], h["primary"], h["ends_at"] is not None) for h in holders] == [
        (str(uma), False, True)
    ]
    access = ok(company.get("owner", f"/api/permissions/accounts/{uma}"))
    sources = {row["permission"]: row["sources"] for row in access["grants"]}
    assert [
        (s["name"], s["scope"], s["ends_at"] is not None) for s in sources["leave.approve"]
    ] == [
        ("Lead", "department", False),
        ("HR approver", "company", True),
    ]

    ok(company.post("owner", f"/api/staff/{member}/role", {"role_id": staff}))
    assert [(r["name"], r["primary"]) for r in company.me("uma")["roles"]] == [
        ("Staff", True),
        ("HR approver", False),
    ]

    with company.owner.begin() as db:
        db.execute(
            text(
                "UPDATE role_members SET ends_at = now() - interval '1 minute'"
                " WHERE account_id = :a AND NOT is_primary"
            ),
            {"a": uma},
        )
    ended = company.me("uma")
    assert [r["name"] for r in ended["roles"]] == ["Staff"]
    assert "leave.approve" not in ended["grants"]
    assert await sweep(company.engine) >= 1
    history = ok(company.get("owner", "/api/permissions/changes/history", role_id=approver["id"]))
    assert "role_expired" in history[0]["detail"]["change"]
    assert company.roles()["HR approver"]["holders"] == []
