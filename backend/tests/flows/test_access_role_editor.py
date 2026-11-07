from tests.auth.conftest import client
from tests.flows.access import ACCESS, MISSING, ROLES, Company, company_fixture, ok, problem
from titlecrm.core.catalogue import PERMISSIONS, TEMPLATES
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["client", "company_fixture"]

APPROVER = {
    "attendance.view": "company",
    "attendance.approve": "company",
    "leave.view": "company",
    "leave.approve": "company",
    "people.view": "company",
}


async def test_an_area_first_role_from_a_template_with_impact_reach_and_history(
    company: Company,
) -> None:
    await company.hire("lata", BuiltinRole.LEAD)
    priya = await company.hire("priya")
    admin = await company.hire("arun")

    catalogue = ok(company.get("lata", "/api/permissions/catalogue"))
    assert len(catalogue["permissions"]) == len(PERMISSIONS)
    assert problem(company.get("lata", ROLES)) == MISSING
    assert problem(company.get("lata", "/api/permissions/templates")) == MISSING
    assert problem(company.post("lata", f"{ROLES}/add", {"name": "Mine"})) == MISSING

    templates = ok(company.get("owner", "/api/permissions/templates"))
    assert [t["key"] for t in templates] == list(TEMPLATES)
    hr = next(t for t in templates if t["key"] == "hr")
    assert hr["grants"]["pay.view"] == "company"

    fresh = ok(company.post("owner", f"{ROLES}/preview", {"grants": APPROVER}))
    assert (fresh["holders"], fresh["gains"], fresh["losses"]) == (0, [], [])
    body = {"name": "HR approver", "from_template": "hr", "grants": APPROVER}
    assert problem(company.post("owner", f"{ROLES}/add", body)) == (
        422,
        "permissions.reason_needed",
    )
    assert problem(
        company.post("owner", f"{ROLES}/add", {**body, "reason": "x"}, step_up=False)
    ) == (401, "auth.step_up_required")
    made = ok(company.post("owner", f"{ROLES}/add", {**body, "reason": "Approver role"}), 201)
    assert (made["grants"], made["template_key"], made["members"]) == (APPROVER, "hr", 0)
    assert {"leave.approve", "attendance.approve_overtime"} <= set(made["capabilities"])

    ok(
        company.post(
            "owner",
            ACCESS.format(priya),
            {
                "role_id": company.roles()["Staff"]["id"],
                "second_role_id": made["id"],
                "reason": "Priya approves now",
            },
        )
    )
    wider = {**APPROVER, "leave.manage": "company", "people.view": "department"}
    impact = ok(company.post("owner", f"{ROLES}/preview", {"role_id": made["id"], "grants": wider}))
    assert impact["holders"] == 1
    assert [(g["account_id"], g["permission"]) for g in impact["gains"]] == [
        (str(priya), "leave.manage")
    ]
    assert [(n["permission"], n["was"], n["scope"]) for n in impact["narrowings"]] == [
        ("people.view", "company", "department")
    ]
    assert company.me("priya")["grants"].get("leave.manage") is None
    saved = ok(
        company.post(
            "owner",
            f"{ROLES}/{made['id']}/change",
            {"grants": wider, "reason": "Priya also adjusts balances"},
        )
    )
    assert saved["grants"] == wider
    assert company.me("priya")["grants"]["leave.manage"] == "company"
    history = ok(company.get("owner", "/api/permissions/changes/history", role_id=made["id"]))
    assert [entry["reason"] for entry in history] == [
        "Priya also adjusts balances",
        "Priya approves now",
        "Approver role",
    ]

    owner_role = company.roles()["Company admin"]
    assert problem(
        company.post(
            "owner", f"{ROLES}/{owner_role['id']}/change", {"grants": {}, "reason": "Trim"}
        )
    ) == (409, "permissions.owner_fixed")
    ok(company.post("owner", f"{ROLES}/{owner_role['id']}/change", {"name": "Owner"}))
    assert "Owner" in company.roles()

    admin_role = ok(
        company.post(
            "owner", f"{ROLES}/add", {"name": "Admin", "from_template": "admin", "reason": "Ops"}
        ),
        201,
    )
    ok(
        company.post(
            "owner",
            ACCESS.format(admin),
            {"role_id": admin_role["id"], "reason": "Arun runs the system"},
        )
    )
    assert "roles.manage" in company.me("arun")["grants"]
    payroll = {"name": "Payroll", "grants": {"pay.view": "company"}, "reason": "Pay"}
    assert problem(company.post("arun", f"{ROLES}/add", payroll)) == (
        403,
        "permissions.beyond_own",
    )
    promote = {"role_id": company.roles()["Owner"]["id"], "reason": "Make Priya owner"}
    assert problem(company.post("arun", ACCESS.format(priya), promote)) == (
        403,
        "permissions.beyond_own",
    )
    own_reach = {"name": "Floor", "from_template": "processor", "reason": "Floor staff"}
    assert ok(company.post("arun", f"{ROLES}/add", own_reach), 201)["template_key"] == "processor"
