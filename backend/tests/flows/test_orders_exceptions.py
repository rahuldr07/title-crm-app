from typing import Any

from tests.assignment.conftest import acts, base, by_stage, crew, served
from tests.flows.production import (
    DENIED,
    EXCEPTIONS,
    Desk,
    add,
    desk,
    fetch,
    ok,
    refused,
)
from tests.orders.test_orders import ORDERS, seed

__all__ = ["base", "crew", "desk", "served"]
OUTSIDE = "assignment.outside_product"


def test_a_lead_clears_exceptions_by_hand_by_assign_all_and_by_fixing_coverage(
    desk: Desk,
) -> None:
    admin = desk.as_(desk.admin)
    level = ok(
        admin.post(
            "/api/assignment/levels/add",
            json={"name": "One product", "product_ids": [desk.ids["product_id"]]},
        ),
        201,
    )
    for name in ("sam", "sue"):
        ok(
            admin.post(
                "/api/assignment/levels/move",
                json={"staff_member_id": str(desk.crew[name].member), "level_id": level["id"]},
            )
        )
    boss = desk.admin
    other = seed(acts(desk.served, desk.tenant, *boss.capabilities, who=boss.account), "ALT")
    unlisted = add(admin, other)
    assert by_stage(unlisted)["search"]["assignee_id"] is None
    assert by_stage(unlisted)["search_qc"]["assignee_id"] is not None
    york = add(admin, desk.ids)
    lead = desk.as_(desk.lead)
    ok(lead.post(f"{ORDERS}/{york['id']}/stages/typing/unassign"))

    refused(desk.as_("sam").get(EXCEPTIONS), *DENIED)
    listing = ok(lead.get(EXCEPTIONS))
    assert (listing["total"], listing["ready"]) == (2, 1)
    assert [g["cause"] for g in listing["groups"]] == ["coverage", "unplaced"]
    coverage, unplaced = listing["groups"]
    assert coverage["title"] == "Nobody works that product"
    assert (coverage["stages"][0]["number"], coverage["stages"][0]["stage"]) == (
        unlisted["number"],
        "search",
    )
    assert coverage["stages"][0]["detail"] == (
        "Nobody in Search is covered for this order (product coverage)"
    )
    assert unplaced["stages"][0]["detail"].startswith("Nobody has it yet; the rules would give")

    sam = desk.crew["sam"]
    path = f"{ORDERS}/{unlisted['id']}/stages/search/assign"
    pick = {"staff_member_id": str(sam.member)}
    soft = refused(lead.post(path, json=pick), 409, "assignment.soft_block")
    assert soft["confirm"] == [OUTSIDE]
    refused(lead.post(path, json={**pick, "confirm": [OUTSIDE]}), 422, "assignment.reason_required")
    staff = desk.as_("sue")
    refused(staff.post(path, json={**pick, "confirm": [OUTSIDE], "override_reason": "x"}), *DENIED)
    lead = desk.as_(desk.lead)
    placed = ok(
        lead.post(
            path,
            json={**pick, "confirm": [OUTSIDE], "override_reason": "Sam has worked this product"},
        )
    )
    row = by_stage(placed)["search"]
    assert (row["assignee_id"], row["overridden"], row["override_reason"]) == (
        str(sam.account),
        [OUTSIDE],
        "Sam has worked this product",
    )
    quin = desk.crew["quin"]
    hard = refused(
        lead.post(
            f"{ORDERS}/{york['id']}/stages/typing/assign",
            json={
                "staff_member_id": str(quin.member),
                "confirm": [OUTSIDE],
                "override_reason": "x",
            },
        ),
        403,
        "permissions.hard_block",
    )
    assert "Department membership" in hard["detail"]
    assert ok(lead.get(EXCEPTIONS))["total"] == 1

    rest = ok(lead.post(f"{ORDERS}/{york['id']}/stages/assign-all/preview"))
    assert [p["stage"] for p in rest["picks"]] == ["typing"]
    done = ok(lead.post(f"{ORDERS}/{york['id']}/stages/assign-all", json={}))
    assert by_stage(done["order"])["typing"]["assignee_id"] == rest["picks"][0]["account_id"]
    assert ok(lead.get(EXCEPTIONS))["total"] == 0

    fix_coverage_after_a_dry_run(desk, level["id"], york, other)


def fix_coverage_after_a_dry_run(
    desk: Desk, level: str, york: dict[str, Any], other: dict[str, str]
) -> None:
    admin = desk.as_(desk.admin)
    lead = desk.as_(desk.lead)
    later = add(admin, other)
    assert [g["cause"] for g in ok(lead.get(EXCEPTIONS))["groups"]] == ["coverage"]
    sue = str(desk.crew["sue"].member)
    draft = {
        "rule": {
            "name": "Only Sue searches",
            "kind": "cover",
            "stage": "search",
            "person_ids": [sue],
        }
    }
    refused(lead.post("/api/assignment/rules/preview", json=draft), *DENIED)
    admin = desk.as_(desk.admin)
    before = fetch(admin, york)["stages"]
    effect = ok(admin.post("/api/assignment/rules/preview", json=draft))
    assert fetch(admin, york)["stages"] == before
    assert all(e["outcome"] in {"replaced", "kept", "placed"} for e in effect["effects"])
    refused(lead.post("/api/assignment/levels/add", json={"name": "Lead level"}), *DENIED)
    ok(admin.post(f"/api/assignment/levels/{level}/change", json={"all_products": True}))
    replaced = ok(desk.as_(desk.lead).post("/api/assignment/replace"))
    assert replaced["placed"] == 1
    assert by_stage(fetch(admin, later))["search"]["assignee_id"] is not None
    assert ok(desk.as_(desk.lead).get(EXCEPTIONS))["total"] == 0
