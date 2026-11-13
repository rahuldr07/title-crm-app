from tests.auth.conftest import client
from tests.flows.access import MISSING, ROLES, Company, company_fixture, ok, problem
from titlecrm.core.catalogue import OWNER_GRANTS, TEMPLATES

__all__ = ["client", "company_fixture"]

CLIENTS = "/api/clients"
VERSION = "X-Access-Version"


async def test_the_session_carries_scoped_grants_and_old_keys_and_follows_every_change(
    company: Company,
) -> None:
    await company.hire("asha")
    boss = company.me("owner")
    assert boss["grants"] == {k: v.value for k, v in OWNER_GRANTS.items()}
    assert {"permissions.manage", "pricing", "orders.view.all"} <= set(boss["capabilities"])
    assert [(r["name"], r["primary"], r["ends_at"]) for r in boss["roles"]] == [
        ("Company admin", True, None)
    ]

    first = company.get("asha", "/api/auth/me")
    mine = ok(first)
    assert mine["grants"] == {k: v.value for k, v in TEMPLATES["processor"].grants.items()}
    assert {"orders.view", "orders.move.own", "attendance.punch", "counties.view"} <= set(
        mine["capabilities"]
    )
    assert "orders.view.all" in mine["capabilities"]
    assert not {"orders.move", "pricing", "dashboard.view"} & set(mine["capabilities"])
    assert first.headers[VERSION] == mine["access_version"]
    assert problem(company.get("asha", CLIENTS)) == MISSING
    assert problem(company.get("asha", ROLES)) == MISSING

    staff = company.roles()["Staff"]
    widened = {**staff["grants"], "clients.view": "company"}
    ok(
        company.post(
            "owner",
            f"{ROLES}/{staff['id']}/change",
            {"grants": widened, "reason": "Processors look clients up"},
        )
    )
    second = company.get("asha", CLIENTS)
    assert second.status_code == 200, second.text
    assert second.headers[VERSION] != first.headers[VERSION]
    assert company.me("asha")["grants"]["clients.view"] == "company"

    ok(
        company.post(
            "owner",
            f"{ROLES}/{staff['id']}/change",
            {"grants": staff["grants"], "reason": "Back to the template"},
        )
    )
    third = company.get("asha", CLIENTS)
    assert problem(third) == MISSING
    assert company.get("asha", "/api/auth/me").headers[VERSION] == first.headers[VERSION]

    legacy = {
        "grants": [
            {
                "kind": "role",
                "subject_id": staff["id"],
                "capability": "clients.view",
                "effect": "allow",
            }
        ],
        "reason": "Through the old change endpoint",
    }
    changed = ok(company.post("owner", "/api/permissions/changes", legacy), 201)
    assert [(row["capability"]) for row in changed["gained"]] == ["clients.view"]
    assert [(row["permission"], row["scope"]) for row in changed["gains"]] == [
        ("clients.view", "company")
    ]
    assert company.get("asha", CLIENTS).status_code == 200
    person_grant = {
        "grants": [
            {
                "kind": "person",
                "subject_id": str(company.accounts["asha"]),
                "capability": "pricing",
                "effect": "allow",
            }
        ],
        "reason": "One person only",
    }
    assert problem(company.post("owner", "/api/permissions/changes", person_grant)) == (
        422,
        "permissions.roles_only",
    )
