from datetime import datetime, timedelta
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision
from tests.permissions.conftest import company, join_role, person, resolved, second
from tests.staff.conftest import (
    DEPARTMENTS,
    ROLES,
    STAFF,
    act_as,
    add,
    admin_caps,
    problem,
    sign_in_admin,
)
from titlecrm.core.crypto import seal, unseal
from titlecrm.core.database import transaction
from titlecrm.modules.permissions.models import BuiltinRole, Role, RoleGrant
from titlecrm.modules.staff.models import StaffMember

type Served = tuple[FastAPI, TestClient]


def department(http: TestClient, code: str) -> str:
    found = [d for d in http.get(DEPARTMENTS).json() if d["code"] == code]
    return found[0]["id"]


async def test_staff_is_added_changed_listed_and_filtered(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    search = department(http, "search")
    made = add(http, "Uma Sankar", department_ids=[search], phone_e164="+919876543210")
    assert (made["origin"], made["employment_status"], made["account_id"]) == (
        "added",
        "active",
        None,
    )
    assert made["department_ids"] == [search]
    other = add(http, "Rajesh M")
    listed = http.get(STAFF).json()
    assert [row["id"] for row in listed] == [other["id"], made["id"]]
    cursor = {"before_at": listed[0]["created_at"], "before_id": listed[0]["id"]}
    after = http.get(STAFF, params={"limit": 1, **cursor}).json()
    assert [row["id"] for row in after] == [made["id"]]
    assert http.get(STAFF, params={"before_id": other["id"]}).status_code == 422
    assert [row["id"] for row in http.get(STAFF, params={"department_id": search}).json()] == [
        made["id"]
    ]
    assert [row["id"] for row in http.get(STAFF, params={"q": "rajesh"}).json()] == [other["id"]]
    assert http.get(STAFF, params={"q": "r"}).status_code == 422
    changed = http.post(
        f"{STAFF}/{made['id']}/change",
        json={"full_name": "Uma  S", "department_ids": [], "phone_e164": None},
    ).json()
    assert (changed["full_name"], changed["department_ids"], changed["phone_e164"]) == (
        "Uma S",
        [],
        None,
    )
    events = http.get(f"{STAFF}/{made['id']}/history").json()
    assert [event["kind"] for event in events] == ["changed", "created"]
    cursor = {"before_at": events[0]["occurred_at"], "before_id": events[0]["id"]}
    older = http.get(f"{STAFF}/{made['id']}/history", params={"limit": 1, **cursor}).json()
    assert [event["kind"] for event in older] == ["created"]


async def test_staff_validation_and_duplicates(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    first = add(http, "Uma Sankar", work_email="uma@keystone.example", employee_code="E1")
    dup_email = http.post(
        f"{STAFF}/add",
        json={"full_name": "X", "work_email": "UMA@keystone.example", "joined_on": "2024-01-01"},
    )
    assert problem(dup_email) == (409, "staff.email_taken")
    dup_code = http.post(
        f"{STAFF}/add", json={"full_name": "Y", "employee_code": "E1", "joined_on": "2024-01-01"}
    )
    assert problem(dup_code) == (409, "staff.code_taken")
    future = http.post(f"{STAFF}/add", json={"full_name": "Z", "joined_on": "2199-01-01"})
    assert problem(future) == (422, "staff.joined_in_future")
    assert (
        problem(
            http.post(
                f"{STAFF}/add",
                json={"full_name": "Z", "joined_on": "2024-01-01", "phone_e164": "98"},
            )
        )[0]
        == 422
    )
    missing = http.post(
        f"{STAFF}/add",
        json={
            "full_name": "Z",
            "joined_on": "2024-01-01",
            "department_ids": ["00000000-0000-7000-8000-000000000000"],
        },
    )
    assert problem(missing) == (404, "staff.department_not_found")
    two = [department(http, "search"), department(http, "typing")]
    crowded = http.post(
        f"{STAFF}/add", json={"full_name": "Z", "joined_on": "2024-01-01", "department_ids": two}
    )
    assert problem(crowded) == (422, "staff.one_department")
    assert crowded.json()["detail"] == "A person works in one department."
    moved = http.post(f"{STAFF}/{first['id']}/change", json={"department_ids": two})
    assert problem(moved) == (422, "staff.one_department")
    same = http.post(f"{STAFF}/{first['id']}/change", json={"department_ids": [two[1], two[1]]})
    assert same.json()["department_ids"] == [two[1]]
    assert http.get(STAFF, params={"department_id": two[0]}).json() == []
    assert http.get(f"{STAFF}/{first['id']}").status_code == 200
    assert problem(http.get(f"{STAFF}/00000000-0000-7000-8000-000000000000")) == (
        404,
        "staff.not_found",
    )


async def test_inviting_creates_the_account_checks_seats_and_sets_membership(
    served: Served, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    typing = department(http, "typing")
    made = add(http, "Asha P", department_ids=[typing])
    invited = http.post(f"{STAFF}/{made['id']}/invite", json={})
    assert invited.status_code == 200, invited.text
    body = invited.json()["staff"]
    assert body["account_id"] is not None
    assert body["account_status"] == "invited"
    roles = {role["key"]: role["id"] for role in http.get(ROLES).json() if role["key"]}
    assert body["role_id"] == roles["staff"]
    again = http.post(f"{STAFF}/{made['id']}/invite", json={})
    assert problem(again) == (409, "staff.already_invited")
    noemail = http.post(
        f"{STAFF}/add", json={"full_name": "No Mail", "joined_on": "2024-01-01"}
    ).json()
    assert problem(http.post(f"{STAFF}/{noemail['id']}/invite", json={})) == (422, "staff.no_email")
    with owner.begin() as db:
        db.execute(text("UPDATE tenants SET seats = 2 WHERE id = :t"), {"t": tenant})
    third = add(http, "Third Person")
    refused = http.post(f"{STAFF}/{third['id']}/invite", json={})
    assert refused.status_code == 409
    assert "seat" in refused.json()["code"]
    with owner.connect() as db:
        count = db.execute(
            text("SELECT count(*) FROM department_members WHERE account_id = :a"),
            {"a": body["account_id"]},
        ).scalar_one()
    assert count == 1


async def test_a_non_staff_role_needs_manage_permissions_and_a_step_up(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    roles = {role["key"]: role["id"] for role in http.get(ROLES).json() if role["key"]}
    made = add(http, "Lead Person")
    caps = tuple(c for c in admin_caps() if c != "permissions.manage")
    act_as(app, tenant, *caps, who=who)
    refused = http.post(f"{STAFF}/{made['id']}/invite", json={"role_id": roles["lead"]})
    assert problem(refused) == (403, "permissions.missing")
    act_as(
        app,
        tenant,
        *admin_caps(),
        who=who,
        step_up=False,
    )
    stale = http.post(f"{STAFF}/{made['id']}/invite", json={"role_id": roles["lead"]})
    assert problem(stale) == (401, "auth.step_up_required")
    plain = http.post(f"{STAFF}/{made['id']}/invite", json={})
    assert plain.status_code == 200
    act_as(app, tenant, *admin_caps(), who=who)
    promoted = http.post(f"{STAFF}/{made['id']}/role", json={"role_id": roles["lead"]})
    assert promoted.status_code == 200
    assert promoted.json()["role_id"] == roles["lead"]


async def test_capabilities_are_checked_on_every_route(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    made = add(http)
    act_as(app, tenant)
    for method, path in (
        ("get", STAFF),
        ("get", f"{STAFF}/{made['id']}"),
        ("get", f"{STAFF}/{made['id']}/pay"),
        ("get", DEPARTMENTS),
        ("get", ROLES),
        ("get", "/api/permissions/capabilities"),
        ("get", "/api/permissions/changes/history"),
    ):
        assert problem(getattr(http, method)(path)) == (403, "permissions.missing"), path
    for path, body in (
        (f"{STAFF}/add", {"full_name": "A", "joined_on": "2024-01-01"}),
        (f"{STAFF}/{made['id']}/change", {"full_name": "B"}),
        (f"{STAFF}/{made['id']}/pay/set", {"pan": "ABCDE1234F"}),
        (f"{STAFF}/{made['id']}/pay/reveal", {"field": "pan"}),
        (f"{STAFF}/{made['id']}/leave", {"left_on": "2025-01-01", "reason": "x"}),
        (f"{STAFF}/import", {"csv": "name,email,joined_on\n"}),
        (f"{DEPARTMENTS}/add", {"name": "D"}),
        (f"{ROLES}/add", {"name": "R"}),
    ):
        assert problem(http.post(path, json=body)) == (403, "permissions.missing"), path


async def test_tenants_cannot_see_each_others_people(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:

    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    mine = add(http, "Mine One")
    other = await provision(company_engine)
    await sign_in_admin(app, company_engine, other)
    assert http.get(STAFF).json() == []
    assert problem(http.get(f"{STAFF}/{mine['id']}")) == (404, "staff.not_found")
    assert problem(http.post(f"{STAFF}/{mine['id']}/change", json={"full_name": "X"})) == (
        404,
        "staff.not_found",
    )
    theirs = [d["id"] for d in http.get(DEPARTMENTS).json()]
    await sign_in_admin(app, company_engine, tenant)
    ours = [d["id"] for d in http.get(DEPARTMENTS).json()]
    assert not set(theirs) & set(ours)
    cross = http.post(f"{STAFF}/{mine['id']}/change", json={"department_ids": theirs[:1]})
    assert problem(cross) == (404, "staff.department_not_found")


async def test_notice_leaving_and_reactivation_with_cleanup_marker(
    served: Served, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    search = department(http, "search")
    made = add(http, "Leaver One", department_ids=[search])
    http.post(f"{STAFF}/{made['id']}/invite", json={})
    notice = http.post(f"{STAFF}/{made['id']}/notice", json={"reason": "Resigned"})
    assert notice.json()["employment_status"] == "on_notice"
    assert problem(http.post(f"{STAFF}/{made['id']}/notice", json={"reason": "x"})) == (
        409,
        "staff.not_active",
    )
    early = http.post(f"{STAFF}/{made['id']}/leave", json={"left_on": "2020-01-01", "reason": "x"})
    assert problem(early) == (422, "staff.left_before_joining")
    gone = http.post(
        f"{STAFF}/{made['id']}/leave", json={"left_on": "2026-10-01", "reason": "Resigned"}
    )
    body = gone.json()
    assert (body["employment_status"], body["left_on"], body["account_status"]) == (
        "left",
        "2026-10-01",
        "disabled",
    )
    assert body["cleanup_requested_at"] is not None
    assert body["cleanup_done_at"] is None
    with owner.connect() as db:
        members = db.execute(
            text("SELECT count(*) FROM department_members WHERE account_id = :a"),
            {"a": body["account_id"]},
        ).scalar_one()
        queued = db.execute(
            text(
                "SELECT args->>'staff_id' FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = 'leave.cancel_after_leaving' AND args->>'staff_id' = :m"
            ),
            {"m": made["id"]},
        ).scalars()
        assert list(queued) == [made["id"]]
    assert members == 0
    assert body["department_ids"] == [search]
    assert [row["id"] for row in http.get(STAFF).json()] == []
    assert len(http.get(STAFF, params={"include_left": True}).json()) == 1
    kinds = [e["kind"] for e in http.get(f"{STAFF}/{made['id']}/history").json()]
    assert kinds[:2] == ["cleanup_marked", "left"]
    assert problem(
        http.post(f"{STAFF}/{made['id']}/leave", json={"left_on": "2026-10-02", "reason": "x"})
    ) == (
        409,
        "staff.already_left",
    )
    back = http.post(f"{STAFF}/{made['id']}/reactivate").json()
    assert (back["employment_status"], back["left_on"], back["cleanup_requested_at"]) == (
        "active",
        None,
        None,
    )
    assert back["account_status"] in {"active", "invited"}


async def test_the_last_owner_cannot_be_disabled_by_leaving(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    me = add(http, "Only Admin", work_email="only@keystone.example")

    async with transaction(company_engine, company(tenant)) as ctx:
        await ctx.db.execute(
            update(StaffMember).where(StaffMember.id == UUID(me["id"])).values(account_id=who)
        )
    act_as(app, tenant, *admin_caps(), who=await person(company_engine, tenant))
    refused = http.post(f"{STAFF}/{me['id']}/leave", json={"left_on": "2026-10-01", "reason": "x"})
    assert problem(refused) == (409, "permissions.last_owner")
    still = http.get(f"{STAFF}/{me['id']}").json()
    assert (still["employment_status"], still["account_status"]) == ("active", "active")


async def test_import_validates_then_creates_without_accounts_or_seats(
    served: Served, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    good = (
        "name,email,phone,departments,joined_on\n"
        "Uma Sankar,uma@k.example,+919876543210,Typing,2024-12-11\n"
        "Rajesh M,rajesh@k.example,,Search,2021-02-10\n"
    )
    both = "name,email,departments,joined_on\nUma Sankar,uma@k.example,Search|Typing,2024-12-11\n"
    refused = http.post(f"{STAFF}/import", json={"csv": both}).json()
    assert (refused["created"], refused["errors"]) == (0, 1)
    assert refused["rows"][0]["errors"] == ["departments: A person works in one department."]
    dry = http.post(f"{STAFF}/import", json={"csv": good, "dry_run": True}).json()
    assert (dry["created"], dry["errors"], dry["staff_ids"]) == (0, 0, [])
    assert http.get(STAFF).json() == []
    done = http.post(f"{STAFF}/import", json={"csv": good}).json()
    assert (done["created"], done["errors"]) == (2, 0)
    people = http.get(STAFF).json()
    assert {p["origin"] for p in people} == {"imported"}
    assert {p["account_id"] for p in people} == {None}
    assert [len(p["department_ids"]) for p in people] == [1, 1]
    with owner.connect() as db:
        accounts = db.execute(
            text("SELECT count(*) FROM accounts WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()
    assert accounts == 1
    bad = good + "Dup,uma@k.example,,Nowhere,2024-01-01\n"
    report = http.post(f"{STAFF}/import", json={"csv": bad}).json()
    assert (report["created"], report["errors"]) == (0, 3)
    assert report["rows"][2]["ok"] is False
    assert any("already belongs" in e for e in report["rows"][0]["errors"])
    assert len(http.get(STAFF).json()) == 2
    header = http.post(f"{STAFF}/import", json={"csv": "name\nA\n"}).json()
    assert header["header_errors"]
    assert header["errors"] >= 1


async def test_pay_is_sealed_never_returned_and_revealed_only_with_step_up(
    served: Served, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    made = add(http)
    path = f"{STAFF}/{made['id']}/pay"
    saved = http.post(
        f"{path}/set",
        json={
            "pan": "abcde1234f",
            "uan": "100000000001",
            "bank_account": "123456789012",
            "bank_ifsc": "hdfc0001234",
            "bank_account_name": "Uma Sankar",
            "annual_ctc": "340000.00",
            "tax_regime": "old",
        },
    )
    assert saved.status_code == 200, saved.text
    shown = saved.json()
    assert shown["has"]["pan"]
    assert shown["has"]["uan"]
    assert not shown["has"]["aadhaar"]
    assert (shown["bank_ifsc"], shown["annual_ctc"], shown["tax_regime"]) == (
        "HDFC0001234",
        "340000.00",
        "old",
    )
    for response in (
        saved,
        http.get(path),
        http.get(f"{STAFF}/{made['id']}"),
        http.get(f"{path}/../history"),
    ):
        for secret in ("ABCDE1234F", "abcde1234f", "100000000001", "123456789012"):
            assert secret not in response.text
    with owner.connect() as db:
        row = db.execute(
            text(
                "SELECT pan_encrypted, pan_lookup, bank_account_encrypted FROM staff_pay_details"
                " WHERE tenant_id = :t"
            ),
            {"t": tenant},
        ).one()
        audited = db.execute(
            text(
                "SELECT new_values::text, redacted_changes FROM audit_log"
                " WHERE table_name = 'staff_pay_details' AND tenant_id = :t"
            ),
            {"t": tenant},
        ).one()
    assert b"ABCDE1234F" not in bytes(row.pan_encrypted)
    assert row.pan_lookup is not None
    assert "ABCDE1234F" not in audited[0]
    assert "340000" not in audited[0]
    assert "pan_encrypted" in audited[1]
    revealed = http.post(f"{path}/reveal", json={"field": "pan"})
    assert revealed.json() == {"field": "pan", "value": "ABCDE1234F"}
    assert (
        http.post(f"{path}/reveal", json={"field": "bank_account"}).json()["value"]
        == "123456789012"
    )
    assert problem(http.post(f"{path}/reveal", json={"field": "aadhaar"})) == (
        404,
        "staff.pay_not_on_file",
    )
    with owner.connect() as db:
        logged = (
            db.execute(
                text(
                    "SELECT detail ->> 'field' FROM security_events"
                    " WHERE kind = 'staff.pay_revealed' ORDER BY created_at"
                )
            )
            .scalars()
            .all()
        )
    assert logged == ["pan", "bank_account"]
    caps = tuple(c for c in admin_caps() if c != "people.pay.view")
    act_as(app, tenant, *caps, who=who)
    assert problem(http.post(f"{path}/reveal", json={"field": "pan"})) == (
        403,
        "permissions.missing",
    )
    assert problem(http.get(path)) == (403, "permissions.missing")
    act_as(
        app,
        tenant,
        *admin_caps(),
        who=who,
        step_up=False,
    )
    assert problem(http.post(f"{path}/reveal", json={"field": "pan"})) == (
        401,
        "auth.step_up_required",
    )


async def test_pay_validation_duplicates_and_clearing(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    first, second = add(http, "First P"), add(http, "Second P")
    bad = http.post(
        f"{STAFF}/{first['id']}/pay/set",
        json={"pan": "123", "bank_ifsc": "XXXX0000000", "bank_account": "000000000000"},
    )
    assert bad.status_code == 422
    assert set(bad.json()["fields"]) == {"pan", "bank_ifsc", "bank_account"}
    assert (
        http.post(f"{STAFF}/{first['id']}/pay/set", json={"pan": "ABCDE1234F"}).status_code == 200
    )
    clash = http.post(f"{STAFF}/{second['id']}/pay/set", json={"pan": " abcde1234f"})
    assert problem(clash) == (409, "staff.pay_number_taken")
    cleared = http.post(f"{STAFF}/{first['id']}/pay/set", json={"pan": None}).json()
    assert cleared["has"]["pan"] is False
    assert (
        http.post(f"{STAFF}/{second['id']}/pay/set", json={"pan": "ABCDE1234F"}).status_code == 200
    )


async def test_a_sealed_value_copied_to_another_row_does_not_open(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:

    async with transaction(company_engine, company(tenant)) as ctx:
        sealed = await seal(ctx, "ABCDE1234F", "staff_pay_details", "pan_encrypted", tenant)
        assert (
            await unseal(ctx, sealed, "staff_pay_details", "pan_encrypted", tenant) == "ABCDE1234F"
        )
        with pytest.raises(Exception, match=r"(?i)decryption failed"):
            await unseal(ctx, sealed, "staff_pay_details", "pan_encrypted", UUID(int=1))


async def test_departments_pair_qc_and_cannot_remove_the_pipeline(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    listed = http.get(DEPARTMENTS).json()
    assert [d["code"] for d in listed] == ["search", "search_qc", "typing", "typing_qc", "rts"]
    by = {d["code"]: d for d in listed}
    assert by["search_qc"]["qc_of_department_id"] == by["search"]["id"]
    assert by["typing_qc"]["qc_of_department_id"] == by["typing"]["id"]
    assert by["rts"]["qc_of_department_id"] is None
    made = http.post(f"{DEPARTMENTS}/add", json={"name": "Municipal Search"})
    assert made.status_code == 201
    new = made.json()
    assert (new["code"], new["is_builtin"], new["pipeline_position"]) == (
        "municipal_search",
        False,
        None,
    )
    assert problem(http.post(f"{DEPARTMENTS}/add", json={"name": "municipal search"})) == (
        409,
        "staff.department_name_taken",
    )
    paired = http.post(
        f"{DEPARTMENTS}/{new['id']}/change", json={"qc_of_department_id": by["rts"]["id"]}
    )
    assert paired.json()["qc_of_department_id"] == by["rts"]["id"]
    itself = http.post(f"{DEPARTMENTS}/{new['id']}/change", json={"qc_of_department_id": new["id"]})
    assert problem(itself) == (422, "staff.department_checks_itself")
    chain = http.post(
        f"{DEPARTMENTS}/{by['rts']['id']}/change", json={"qc_of_department_id": by["search"]["id"]}
    )
    assert problem(chain)[0] in {409, 422}
    assert problem(http.post(f"{DEPARTMENTS}/{by['search']['id']}/remove")) == (
        409,
        "staff.department_built_in",
    )
    other = http.post(
        f"{DEPARTMENTS}/add", json={"name": "Review", "qc_of_department_id": new["id"]}
    )
    assert problem(other) == (422, "staff.department_checks_a_check")


async def test_removing_a_department_clears_members_grants_and_pairing(
    served: Served, company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    dept = http.post(f"{DEPARTMENTS}/add", json={"name": "Special"}).json()
    checker = http.post(
        f"{DEPARTMENTS}/add", json={"name": "Special QC", "qc_of_department_id": dept["id"]}
    ).json()
    person = add(http, "Dept Person", department_ids=[dept["id"]])
    http.post(f"{STAFF}/{person['id']}/invite", json={})
    act_as(app, tenant, *admin_caps(), who=who)
    assert http.post(f"{DEPARTMENTS}/{dept['id']}/remove").status_code == 204
    assert dept["id"] not in [d["id"] for d in http.get(DEPARTMENTS).json()]
    assert http.get(f"{DEPARTMENTS}/{checker['id']}").json()["qc_of_department_id"] is None
    assert http.get(f"{STAFF}/{person['id']}").json()["department_ids"] == []
    with owner.connect() as db:
        left = db.execute(
            text(
                "SELECT (SELECT count(*) FROM grants WHERE department_id = :d)"
                " + (SELECT count(*) FROM department_members WHERE department_id = :d)"
            ),
            {"d": dept["id"]},
        ).scalar_one()
    assert left == 0


async def test_roles_are_created_renamed_listed_and_deleted(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    roles = http.get(ROLES).json()
    assert [r["key"] for r in roles if r["key"]] == ["admin", "lead", "staff"]
    admin = next(r for r in roles if r["key"] == "admin")
    assert "permissions.manage" in admin["capabilities"]
    assert admin["built_in"]
    made = http.post(f"{ROLES}/add", json={"name": "Billing clerk", "description": "Invoices"})
    assert made.status_code == 201
    role = made.json()
    assert (role["key"], role["members"], role["capabilities"]) == (None, 0, [])
    assert problem(http.post(f"{ROLES}/add", json={"name": "Billing clerk"})) == (
        409,
        "permissions.role_name_taken",
    )
    renamed = http.post(f"{ROLES}/{role['id']}/change", json={"name": "Billing"}).json()
    assert renamed["name"] == "Billing"
    held = add(http, "Clerk One")
    http.post(f"{STAFF}/{held['id']}/invite", json={"role_id": role["id"]})
    assert next(r for r in http.get(ROLES).json() if r["id"] == role["id"])["members"] == 1
    act_as(
        app,
        tenant,
        *admin_caps(),
        who=who,
        step_up=False,
    )
    assert problem(http.post(f"{ROLES}/{role['id']}/remove")) == (401, "auth.step_up_required")
    act_as(app, tenant, *admin_caps(), who=who)
    assert problem(http.post(f"{ROLES}/{admin['id']}/remove")) == (409, "permissions.built_in_role")
    assert problem(http.post(f"{ROLES}/{role['id']}/remove")) == (
        422,
        "permissions.move_to_needed",
    )
    staff_role = next(r for r in http.get(ROLES).json() if r["key"] == "staff")
    moved = http.post(f"{ROLES}/{role['id']}/remove", json={"move_to": staff_role["id"]})
    assert moved.status_code == 204, moved.text
    after = http.get(f"{STAFF}/{held['id']}").json()
    assert after["role_id"] == staff_role["id"]
    assert problem(http.post(f"{ROLES}/{role['id']}/remove")) == (404, "permissions.role_not_found")


async def test_only_the_owner_and_the_default_role_are_protected(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    roles = {role["key"]: role for role in http.get(ROLES).json() if role["key"]}
    assert [(key, role["protected"]) for key, role in roles.items()] == [
        ("admin", True),
        ("lead", False),
        ("staff", True),
    ]
    for key in ("admin", "staff"):
        assert problem(http.post(f"{ROLES}/{roles[key]['id']}/remove")) == (
            409,
            "permissions.built_in_role",
        )
    assert http.post(f"{ROLES}/{roles['lead']['id']}/remove").status_code == 204
    assert "lead" not in [role["key"] for role in http.get(ROLES).json()]


async def test_capabilities_and_changes_are_listed(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    caps = http.get("/api/permissions/capabilities").json()
    keys = [c["key"] for c in caps]
    assert keys == sorted(keys)
    assert "people.pay.view" in keys
    assert next(c for c in caps if c["key"] == "people.view")["default_roles"] == ["admin", "lead"]
    role = http.post(f"{ROLES}/add", json={"name": "Temp"}).json()
    for reason in ("first", "second"):
        http.post(
            "/api/permissions/changes",
            json={
                "grants": [
                    {
                        "kind": "role",
                        "subject_id": role["id"],
                        "capability": "loans.approve",
                        "effect": "allow" if reason == "first" else None,
                    }
                ],
                "reason": reason,
            },
        )
    page = http.get("/api/permissions/changes/history", params={"limit": 1}).json()
    assert [p["reason"] for p in page] == ["second"]
    nxt = http.get(
        "/api/permissions/changes/history",
        params={"limit": 5, "before_at": page[0]["at"], "before_id": page[0]["id"]},
    ).json()
    assert [p["reason"] for p in nxt] == ["first"]
    assert (
        http.get(
            "/api/permissions/changes/history", params={"before_id": page[0]["id"]}
        ).status_code
        == 422
    )


async def test_a_manager_places_people_only_in_roles_within_their_own_reach(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    await sign_in_admin(app, company_engine, tenant)
    roles = {role["key"]: role["id"] for role in http.get(ROLES).json() if role["key"]}
    made = add(http, "Reach Person")
    assert http.post(f"{STAFF}/{made['id']}/invite", json={}).status_code == 200
    lead = await person(company_engine, tenant)
    await join_role(company_engine, tenant, lead, BuiltinRole.LEAD)
    managers = uuid7()
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(Role(id=managers, tenant_id=tenant, name="Managers"))
        await ctx.db.flush()
        for permission in ("roles.manage", "people.manage"):
            ctx.db.add(
                RoleGrant(
                    tenant_id=tenant, role_id=managers, permission=permission, scope="company"
                )
            )
    await second(company_engine, tenant, lead, managers)
    found = await resolved(company_engine, tenant, lead)
    act_as(app, tenant, *found.held, who=lead, granted=found.grants)
    refused = http.post(f"{STAFF}/{made['id']}/role", json={"role_id": roles["admin"]})
    assert problem(refused) == (403, "permissions.beyond_own")
    placed = http.post(f"{STAFF}/{made['id']}/role", json={"role_id": roles["lead"]})
    assert placed.status_code == 200, placed.text


async def test_a_new_joiners_checklist_counts_what_is_done_and_hides_pay_without_access(
    served: Served, company_engine: AsyncEngine, tenant: UUID
) -> None:
    app, http = served
    who = await sign_in_admin(app, company_engine, tenant)
    search = department(http, "search")
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    made = add(http, "Ravi Naidu", department_ids=[search], joined_on=today.isoformat())
    path = f"{STAFF}/{made['id']}/checklist"
    first = http.get(path).json()
    assert (first["applies"], first["done"], first["total"]) == (True, 3, 9)
    assert [s["key"] for s in first["steps"] if s["done"]] == ["login", "dep", "doj"]
    http.post(
        f"{STAFF}/{made['id']}/pay/set",
        json={
            "pan": "abcde1234f",
            "bank_account": "123456789012",
            "bank_ifsc": "hdfc0001234",
            "annual_ctc": "360000.00",
        },
    )
    http.post(
        f"{STAFF}/{made['id']}/change",
        json={"emergency_contact_name": "Lata", "emergency_contact_phone_e164": "+919800000000"},
    )
    paid = http.get(path).json()
    assert paid["done"] == 7
    assert {s["key"] for s in paid["steps"] if not s["done"]} == {"uan", "aadhaar"}
    act_as(app, tenant, "people.view", "people.manage", who=who)
    hidden = http.get(path).json()
    assert hidden["done"] == 4
    assert {s["key"] for s in hidden["steps"] if s["done"] is None} == {
        "ctc",
        "bank",
        "pan",
        "uan",
        "aadhaar",
    }
    act_as(app, tenant, "people.view", who=who)
    assert problem(http.get(path)) == (403, "permissions.missing")
    act_as(app, tenant, *admin_caps(), who=who)
    old = add(http, "Old Hand", joined_on=(today - timedelta(days=91)).isoformat())
    assert http.get(f"{STAFF}/{old['id']}/checklist").json() == {
        "staff_member_id": old["id"],
        "applies": False,
        "done": 0,
        "total": 0,
        "steps": [],
    }
