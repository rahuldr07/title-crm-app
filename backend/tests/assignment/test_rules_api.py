from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import InternalError, OperationalError, ProgrammingError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.assignment.conftest import BOSS, LEAD, Crew, acts, by_stage, seed
from tests.orders.test_orders import create
from tests.permissions.conftest import company
from titlecrm.core.context import RequestContext
from titlecrm.core.database import lock_assignment, transaction
from titlecrm.modules.assignment import service

Served = tuple[FastAPI, TestClient]
BASE = "/api/assignment"


def add_rule(http: TestClient, **body: Any) -> Any:
    return http.post(f"{BASE}/rules/add", json=body)


def test_the_rule_list_shows_the_built_ins_with_the_hard_and_soft_split(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant, *LEAD)
    shown = http.get(f"{BASE}/rules").json()
    keys = {r["key"]: r for r in shown["builtin"]}
    assert {k for k, r in keys.items() if r["hard"]} == {"department", "self_review"}
    assert all(keys[k]["locked"] for k in ("department", "self_review", "emptiest"))
    assert not keys["target"]["hard"]
    assert not keys["availability"]["hard"]
    assert shown["custom"] == []


def test_a_block_rule_keeps_named_people_off_matching_orders_and_a_cover_rule_limits_them(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    sam, sue = crew["sam"], crew["sue"]
    made = add_rule(
        http,
        name="Sam stays off this client's searches",
        kind="block",
        stage="search",
        client_id=ids["client_id"],
        product_id=ids["product_id"],
        person_ids=[str(sam.member)],
    )
    assert made.status_code == 201, made.text
    for _ in range(3):
        row = by_stage(create(http, ids))["search"]
        assert row["assignee_id"] == str(sue.account)
        steps = [t["rule"] for t in row["placement_trace"]]
        assert "rule:Sam stays off this client's searches" in steps
    cover = add_rule(
        http,
        name="Only Sam for searches",
        kind="cover",
        stage="search",
        person_ids=[str(sam.member)],
    )
    assert cover.status_code == 201
    order = create(http, ids)
    assert by_stage(order)["search"]["assignee_id"] is None
    listing = http.get(f"{BASE}/exceptions").json()
    assert [g["cause"] for g in listing["groups"]] == ["all_blocked"]


def test_there_is_no_prefer_rule_and_no_place_condition_or_rule_order(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    sue = [str(crew["sue"].member)]
    assert (
        add_rule(http, name="P", kind="prefer", stage="search", person_ids=sue).status_code == 422
    )
    made = add_rule(http, name="Only Sue", kind="cover", stage="search", state="NY", person_ids=sue)
    assert made.status_code == 201, made.text
    assert set(made.json()) == {
        "id",
        "name",
        "kind",
        "enabled",
        "stage",
        "client_id",
        "product_id",
        "person_ids",
    }
    assert add_rule(http, name="Placed", kind="block", state="NY").status_code == 422
    assert (
        add_rule(http, name="County", kind="block", county_id=made.json()["id"]).status_code == 422
    )
    change = http.post(f"{BASE}/rules/{made.json()['id']}/change", json={"clear": ["state"]})
    assert change.status_code == 422
    assert http.post(f"{BASE}/rules/order", json={"ids": [made.json()["id"]]}).status_code == 404
    keys = [r["key"] for r in http.get(f"{BASE}/rules").json()["builtin"]]
    assert keys == ["department", "product", "availability", "target", "self_review", "emptiest"]
    assert set(http.get(f"{BASE}/settings").json()) == {
        "enforce_availability",
        "enforce_target",
        "enforce_product",
        "auto_place",
        "on_change",
    }


def test_rules_are_checked_for_a_condition_a_name_and_real_people(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    assert add_rule(http, name="Nothing", kind="block").status_code == 422
    assert add_rule(http, name="No people", kind="cover", stage="search").status_code == 422
    assert add_rule(http, name="", kind="block", stage="rts").status_code == 422
    assert add_rule(http, name="  ", kind="block", stage="rts").status_code == 422
    assert http.post(f"{BASE}/levels/add", json={"name": " "}).status_code == 422
    separator = add_rule(http, name="\x1f", kind="block", stage="rts")
    assert (separator.status_code, separator.json()["name"]) == (201, "\x1f")
    level = http.post(f"{BASE}/levels/add", json={"name": "\x1f", "all_products": True})
    assert (level.status_code, level.json()["name"]) == (201, "\x1f")
    padded = add_rule(http, name="  Padded  ", kind="block", stage="rts")
    assert padded.json()["name"] == "Padded"
    ghost = add_rule(
        http,
        name="Ghost",
        kind="cover",
        stage="search",
        person_ids=["01a13aa9-3e68-73ac-9eba-1e9994983b13"],
    )
    assert ghost.status_code == 404
    one = add_rule(http, name="Same Name", kind="block", stage="rts")
    assert one.status_code == 201
    dupe = add_rule(http, name="same name", kind="block", stage="typing")
    assert (dupe.status_code, dupe.json()["code"]) == (409, "assignment.rule_name_taken")


def test_rules_can_be_changed_switched_off_and_removed_and_list_oldest_first(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    a = add_rule(http, name="A", kind="block", stage="rts").json()
    add_rule(http, name="B", kind="block", stage="typing")
    off = http.post(f"{BASE}/rules/{a['id']}/change", json={"enabled": False})
    assert off.json()["enabled"] is False
    assert [r["name"] for r in http.get(f"{BASE}/rules").json()["custom"]] == ["A", "B"]
    unscoped = http.post(f"{BASE}/rules/{a['id']}/change", json={"clear": ["stage"]})
    assert unscoped.status_code == 422
    assert http.post(f"{BASE}/rules/{a['id']}/remove").status_code == 204
    assert http.post(f"{BASE}/rules/{a['id']}/remove").status_code == 404
    assert http.post(f"{BASE}/rules/not-an-id/remove").status_code == 404
    assert len(http.get(f"{BASE}/rules").json()["custom"]) == 1


def test_a_level_is_a_product_list_that_limits_search_and_not_search_qc(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    made = http.post(f"{BASE}/levels/add", json={"name": "No products", "states": ["GA"]})
    assert made.status_code == 201, made.text
    level = made.json()
    assert set(level) == {"id", "name", "note", "all_products", "product_ids", "member_ids"}
    for name in ("sam", "sue", "quin", "quill"):
        moved = http.post(
            f"{BASE}/levels/move",
            json={"staff_member_id": str(crew[name].member), "level_id": level["id"]},
        )
        assert moved.status_code == 200
    held = by_stage(create(http, ids, property_state="NY"))
    assert held["search"]["assignee_id"] is None
    assert held["search_qc"]["assignee_id"] in {str(crew[n].account) for n in ("quin", "quill")}
    groups = http.get(f"{BASE}/exceptions").json()["groups"]
    assert [g["cause"] for g in groups] == ["coverage"]
    listed = http.post(
        f"{BASE}/levels/{level['id']}/change", json={"product_ids": [ids["product_id"]]}
    )
    assert listed.json()["product_ids"] == [ids["product_id"]]
    placed = by_stage(create(http, ids, property_state="NY"))["search"]
    assert placed["assignee_id"] in {str(crew["sam"].account), str(crew["sue"].account)}


def test_a_level_in_use_cannot_be_removed_and_an_empty_one_can(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    level = http.post(f"{BASE}/levels/add", json={"name": "L1", "all_products": True}).json()
    http.post(
        f"{BASE}/levels/move",
        json={"staff_member_id": str(crew["sam"].member), "level_id": level["id"]},
    )
    held = http.post(f"{BASE}/levels/{level['id']}/remove")
    assert (held.status_code, held.json()["code"]) == (409, "assignment.level_in_use")
    http.post(f"{BASE}/levels/move", json={"staff_member_id": str(crew["sam"].member)})
    assert http.post(f"{BASE}/levels/{level['id']}/remove").status_code == 200
    assert http.get(f"{BASE}/levels").json() == []


def test_turning_automatic_placement_off_leaves_stages_awaiting_a_person(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    http.post(f"{BASE}/settings/change", json={"auto_place": False})
    made = create(http, ids)
    assert {s["status"] for s in made["stages"]} == {"unplaced"}
    groups = http.get(f"{BASE}/exceptions").json()["groups"]
    assert [g["cause"] for g in groups] == ["awaiting"]
    http.post(f"{BASE}/settings/change", json={"auto_place": True})
    http.post(f"{BASE}/replace")
    after = http.get(f"/api/orders/{made['id']}").json()
    assert all(s["assignee_id"] is not None for s in after["stages"])


def test_turning_the_target_rule_off_lets_the_engine_pass_a_target(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant, *BOSS, "people.manage", "people.view")
    ids = seed(http)
    for name in ("tom", "rita"):
        http.post(f"/api/staff/{crew[name].member}/change", json={"daily_target_count": 0})
    held = by_stage(create(http, ids))["rts"]
    assert held["assignee_id"] is None
    http.post(f"{BASE}/settings/change", json={"enforce_target": False})
    again = by_stage(create(http, ids))["rts"]
    assert again["assignee_id"] is not None


def test_each_assignment_endpoint_needs_its_capability(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    lead = acts(served, tenant, *LEAD)
    rid = "01a13aa9-3e68-73ac-9eba-1e9994983b13"
    writing: list[tuple[str, str, dict[str, Any] | None]] = [
        ("post", f"{BASE}/settings/change", {}),
        ("post", f"{BASE}/rules/add", {"name": "x", "kind": "block", "stage": "rts"}),
        ("post", f"{BASE}/rules/{rid}/change", {}),
        ("post", f"{BASE}/rules/{rid}/remove", None),
        ("post", f"{BASE}/levels/add", {"name": "x"}),
        ("post", f"{BASE}/levels/move", {"staff_member_id": rid}),
        ("post", f"{BASE}/levels/{rid}/change", {}),
        ("post", f"{BASE}/levels/{rid}/remove", None),
    ]
    for method, path, body in writing:
        answer = getattr(lead, method)(path, **({"json": body} if body is not None else {}))
        assert (answer.status_code, answer.json()["code"]) == (403, "permissions.missing"), path
    blind = acts(served, tenant, "assign.rules.manage", "assign.manage")
    for path in (f"{BASE}/rules", f"{BASE}/levels", f"{BASE}/settings", f"{BASE}/exceptions"):
        assert blind.get(path).status_code == 403, path
    assert blind.get(f"{BASE}/capacity").status_code == 403


async def test_the_database_refuses_a_placement_written_without_the_assignment_lock(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    stage = by_stage(made)["rts"]
    assert stage["assignee_id"] is not None
    with pytest.raises((InternalError, OperationalError, ProgrammingError)) as refused:
        async with transaction(company_engine, company(tenant)) as ctx:
            await ctx.db.execute(
                text("UPDATE order_stages SET planned_on = planned_on + 1 WHERE order_id = :o"),
                {"o": made["id"]},
            )
    assert "lock_assignment" in str(refused.value)


async def test_the_database_allows_the_same_write_under_the_lock(
    served: Served, tenant: UUID, crew: Crew, company_engine: AsyncEngine
) -> None:
    http = acts(served, tenant)
    made = create(http, seed(http))
    async with transaction(company_engine, company(tenant)) as ctx:
        await lock_assignment(ctx)
        await ctx.db.execute(
            text("UPDATE order_stages SET planned_on = planned_on + 1 WHERE order_id = :o"),
            {"o": made["id"]},
        )


def test_a_cover_rule_cannot_be_emptied_of_people(served: Served, tenant: UUID, crew: Crew) -> None:
    http = acts(served, tenant)
    made = add_rule(
        http, name="Only Sam", kind="cover", stage="search", person_ids=[str(crew["sam"].member)]
    ).json()
    emptied = http.post(f"{BASE}/rules/{made['id']}/change", json={"person_ids": []})
    assert emptied.status_code == 422
    assert http.get(f"{BASE}/rules").json()["custom"][0]["person_ids"] == [str(crew["sam"].member)]


def test_every_settings_command_takes_the_assignment_lock(
    served: Served, tenant: UUID, crew: Crew, monkeypatch: pytest.MonkeyPatch
) -> None:
    taken: list[int] = []
    real = service.lock_assignment

    async def counted(ctx: RequestContext) -> None:
        taken.append(1)
        await real(ctx)

    monkeypatch.setattr(service, "lock_assignment", counted)
    http = acts(served, tenant)
    rule = add_rule(http, name="A", kind="block", stage="rts", person_ids=[]).json()
    level = http.post(f"{BASE}/levels/add", json={"name": "L1", "all_products": True}).json()
    calls = [
        http.post(f"{BASE}/rules/{rule['id']}/change", json={"enabled": False}),
        http.post(f"{BASE}/levels/{level['id']}/change", json={"name": "L2"}),
        http.post(
            f"{BASE}/levels/move",
            json={"staff_member_id": str(crew["sam"].member), "level_id": level["id"]},
        ),
        http.post(f"{BASE}/settings/change", json={}),
        http.post(f"{BASE}/rules/{rule['id']}/remove"),
    ]
    assert all(call.status_code < 400 for call in calls), [c.text for c in calls]
    assert len(taken) == 7


def test_moving_a_person_to_a_level_that_vanished_is_a_conflict(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    missing = "00000000-0000-4000-8000-000000000001"
    moved = http.post(
        f"{BASE}/levels/move",
        json={"staff_member_id": str(crew["sam"].member), "level_id": missing},
    )
    assert moved.status_code == 404


def placements(http: TestClient, orders: list[dict[str, Any]]) -> dict[tuple[str, str], Any]:
    return {
        (o["id"], s["stage"]): (s["assignee_id"], s["planned_on"])
        for o in orders
        for s in http.get(f"/api/orders/{o['id']}").json()["stages"]
    }


def test_a_rule_preview_shows_what_replace_will_do_once_the_rule_is_saved(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    assert http.post(f"{BASE}/settings/change", json={"on_change": "rerun"}).status_code == 200
    made = [create(http, ids) for _ in range(4)]
    http.post(f"/api/orders/{made[0]['id']}/stages/rts/unassign")
    sam = crew["sam"]
    draft = {
        "name": "Sam stays off searches",
        "kind": "block",
        "stage": "search",
        "person_ids": [str(sam.member)],
    }
    rules_before = http.get(f"{BASE}/rules").json()
    before = placements(http, made)
    shown = http.post(f"{BASE}/rules/preview", json={"rule": draft})
    assert shown.status_code == 200, shown.text
    preview = shown.json()
    assert placements(http, made) == before
    assert http.get(f"{BASE}/rules").json() == rules_before
    moved = [e for e in preview["effects"] if e["outcome"] == "replaced"]
    sams = [k for k, (who, _) in before.items() if k[1] == "search" and who == str(sam.account)]
    assert sorted((e["order_id"], e["stage"]) for e in moved) == sorted(sams)
    assert all(e["to_id"] == str(crew["sue"].account) for e in moved)
    assert all(e["because"] == ["assignment.rule_blocked"] for e in moved)
    assert (preview["would_place"], preview["would_wait"]) == (1, 0)
    assert preview["stale"] == len(moved)
    assert add_rule(http, **draft).status_code == 201
    done = http.post(f"{BASE}/replace").json()
    assert done["placed"] == preview["would_place"]
    assert done["replaced"] + done["kept"] + done["cleared"] == preview["stale"]
    assert done["cleared"] == preview["would_wait"]
    after = placements(http, made)
    for effect in preview["effects"]:
        assert after[(effect["order_id"], effect["stage"])][0] == effect["to_id"]


def test_a_rule_change_can_be_previewed_and_the_preview_needs_rule_rights(
    served: Served, tenant: UUID, crew: Crew
) -> None:
    http = acts(served, tenant)
    ids = seed(http)
    sue = crew["sue"]
    rule = add_rule(
        http,
        name="Sue only on searches",
        kind="cover",
        stage="search",
        person_ids=[str(sue.member)],
    ).json()
    made = create(http, ids)
    assert by_stage(made)["search"]["assignee_id"] == str(sue.account)
    off = http.post(
        f"{BASE}/rules/preview",
        json={"rule_id": rule["id"], "change": {"person_ids": [str(crew["sam"].member)]}},
    )
    assert off.status_code == 200, off.text
    effects = off.json()["effects"]
    assert [(e["stage"], e["outcome"], e["to_id"]) for e in effects] == [
        ("search", "replaced", str(crew["sam"].account))
    ]
    emptied = http.post(
        f"{BASE}/rules/preview", json={"rule_id": rule["id"], "change": {"person_ids": []}}
    )
    assert (emptied.status_code, emptied.json()["code"]) == (422, "assignment.rule_no_people")
    missing = "00000000-0000-4000-8000-000000000001"
    unknown = http.post(f"{BASE}/rules/preview", json={"rule_id": missing, "change": {}})
    assert (unknown.status_code, unknown.json()["code"]) == (404, "assignment.rule_not_found")
    assert http.post(f"{BASE}/rules/preview", json={}).status_code == 422
    lead = acts(served, tenant, *LEAD)
    denied = lead.post(
        f"{BASE}/rules/preview", json={"rule": {"name": "x", "kind": "block", "stage": "rts"}}
    )
    assert (denied.status_code, denied.json()["code"]) == (403, "permissions.missing")
