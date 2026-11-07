from typing import Any

from tests.auth.conftest import client
from tests.flows.access import ACCESS, MISSING, ROLES, Company, company_fixture, ok, problem
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["client", "company_fixture"]

STAFF = "/api/staff"
PHONES = {"ravi": "+919800000001", "tara": "+919800000002", "uma": "+919800000003"}


def phone(company: Company, viewer: str, whose: str) -> Any:
    return ok(company.get(viewer, f"{STAFF}/{company.members[whose]}"))["phone_e164"]


async def test_personal_details_follow_people_personal_by_scope_and_department(
    company: Company,
) -> None:
    departments = {d["code"]: d["id"] for d in ok(company.get("owner", "/api/departments"))}
    search, typing, rts = departments["search"], departments["typing"], departments["rts"]
    await company.hire("ravi", departments=(search,))
    await company.hire("tara", departments=(typing,))
    await company.hire("uma", departments=(rts,))
    await company.hire("lata", BuiltinRole.LEAD, departments=(search,))
    hema = await company.hire("hema", departments=(search, typing))
    hr = await company.hire("harini", departments=(rts,))
    for name, number in PHONES.items():
        ok(company.post("owner", f"{STAFF}/{company.members[name]}/change", {"phone_e164": number}))

    assert phone(company, "owner", "ravi") == PHONES["ravi"]
    assert phone(company, "lata", "ravi") is None
    assert problem(company.get("ravi", f"{STAFF}/{company.members['tara']}")) == MISSING

    floor = ok(
        company.post(
            "owner",
            f"{ROLES}/add",
            {
                "name": "Floor HR",
                "grants": {"people.view": "department", "people.personal": "department"},
                "reason": "Looks after the floor staff",
            },
        ),
        201,
    )
    staff = company.roles()["Staff"]["id"]
    ok(
        company.post(
            "owner",
            ACCESS.format(hema),
            {"role_id": staff, "second_role_id": floor["id"], "reason": "Floor HR"},
        )
    )
    assert (phone(company, "hema", "ravi"), phone(company, "hema", "tara")) == (
        PHONES["ravi"],
        PHONES["tara"],
    )
    assert phone(company, "hema", "uma") is None

    people = ok(
        company.post(
            "owner", f"{ROLES}/add", {"name": "HR", "from_template": "hr", "reason": "People team"}
        ),
        201,
    )
    assert people["grants"]["people.personal"] == "company"
    ok(company.post("owner", ACCESS.format(hr), {"role_id": people["id"], "reason": "HR"}))
    assert {phone(company, "harini", name) for name in PHONES} == set(PHONES.values())
    listed = {row["full_name"]: row for row in ok(company.get("lata", STAFF))}
    assert all(row["phone_e164"] is None for row in listed.values())
