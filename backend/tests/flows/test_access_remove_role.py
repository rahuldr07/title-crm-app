from tests.auth.conftest import client
from tests.flows.access import ACCESS, ROLES, Company, company_fixture, ok, problem
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["client", "company_fixture"]


async def test_removing_a_role_in_use_moves_its_people_and_the_owner_floor_holds(
    company: Company,
) -> None:
    ravi, tara = await company.hire("ravi"), await company.hire("tara")
    second_owner = await company.hire("meera", BuiltinRole.ADMIN)
    roles = company.roles()
    owner_id, staff_id, lead_id = (roles[n]["id"] for n in ("Company admin", "Staff", "Lead"))

    night = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {"name": "Night shift", "from_template": "processor", "reason": "Night floor"},
        ),
        201,
    )
    ok(company.post("owner", ACCESS.format(ravi), {"role_id": night["id"], "reason": "Nights"}))
    ok(
        company.post(
            "owner",
            ACCESS.format(tara),
            {"role_id": staff_id, "second_role_id": night["id"], "reason": "Covers nights"},
        )
    )
    assert company.roles()["Night shift"]["members"] == 2

    remove = f"{ROLES}/{night['id']}/remove"
    assert problem(company.post("owner", remove)) == (422, "permissions.move_to_needed")
    assert problem(company.post("owner", remove, {"move_to": owner_id})) == (
        409,
        "permissions.owner_second",
    )
    assert problem(company.post("owner", remove, {"move_to": staff_id}, step_up=False)) == (
        401,
        "auth.step_up_required",
    )
    ok(company.post("owner", remove, {"move_to": staff_id, "reason": "Nights end"}), 204)
    after = company.roles()
    assert "Night shift" not in after
    assert sorted((h["account_id"], h["primary"]) for h in after["Staff"]["holders"]) == sorted(
        [(str(ravi), True), (str(tara), True)]
    )
    assert [r["name"] for r in company.me("ravi")["roles"]] == ["Staff"]
    history = ok(company.get("owner", "/api/permissions/changes/history", role_id=night["id"]))
    assert history[0]["reason"] == "Nights end"

    for protected in (owner_id, staff_id):
        assert problem(
            company.post("owner", f"{ROLES}/{protected}/remove", {"move_to": lead_id})
        ) == (409, "permissions.built_in_role")
    ok(company.post("owner", f"{ROLES}/{lead_id}/remove"), 204)

    own = {"role_id": staff_id, "reason": "Step down"}
    assert problem(company.post("owner", ACCESS.format(company.accounts["owner"]), own)) == (
        409,
        "permissions.own_access",
    )
    own_role = company.post("owner", f"/api/staff/{company.members['owner']}/role", own)
    assert problem(own_role) == (409, "staff.own_role")
    ok(company.post("meera", ACCESS.format(company.accounts["owner"]), own))
    assert [r["name"] for r in company.me("owner")["roles"]] == ["Staff"]
    leaving = {
        "memberships": [
            {
                "account_id": str(second_owner),
                "kind": "role",
                "subject_id": owner_id,
                "member": False,
            }
        ],
        "reason": "Leaving the owner role",
    }
    assert problem(company.post("meera", "/api/permissions/changes", leaving)) == (
        409,
        "permissions.last_owner",
    )
    assert [r["name"] for r in company.me("meera")["roles"]] == ["Company admin"]
