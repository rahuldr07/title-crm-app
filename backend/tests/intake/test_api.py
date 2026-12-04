import re
from pathlib import Path
from uuid import UUID, uuid7

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision
from tests.intake.conftest import (
    DOMAIN,
    EVERYTHING,
    MANAGE,
    PEOPLE,
    VIEW,
    acting,
    deliver,
    drafts,
    world,
)
from tests.intake.forms import read_all
from tests.permissions.conftest import person
from titlecrm.modules.intake import jobs
from titlecrm.modules.intake.receiving import Outcome

Served = tuple[FastAPI, TestClient]
ADDRESS = "/api/intake/address"
DRAFTS = "/api/intake/drafts"


def test_the_address_is_made_on_first_read_by_a_manager_and_rotated(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    viewer = acting(served, tenant, *VIEW)
    assert viewer.get(ADDRESS).json() == {
        "address": None,
        "created_at": None,
        "can_rotate": False,
        "automatic_paused": False,
    }
    assert problem(viewer.post(f"{ADDRESS}/rotate")) == (403, "permissions.missing")
    manager = acting(served, tenant, *MANAGE)
    first = manager.get(ADDRESS).json()
    assert re.fullmatch(
        rf"co-{tenant.hex}-[a-hj-km-np-z2-9]{{12}}@{re.escape(DOMAIN)}", first["address"]
    )
    assert first["can_rotate"] is True
    assert manager.get(ADDRESS).json() == first
    assert acting(served, tenant, *VIEW).get(ADDRESS).json()["address"] == first["address"]
    rotated = acting(served, tenant, *MANAGE).post(f"{ADDRESS}/rotate")
    assert rotated.status_code == 200, rotated.text
    assert rotated.json()["address"] != first["address"]
    assert acting(served, tenant, *MANAGE).get(ADDRESS).json() == rotated.json()
    with owner.connect() as db:
        kept = db.execute(
            text(
                "SELECT active, rotated_at IS NOT NULL FROM intake_addresses"
                " WHERE tenant_id = :t ORDER BY created_at, id"
            ),
            {"t": tenant},
        ).all()
    assert [tuple(row) for row in kept] == [(False, True), (True, False)]


async def test_mail_to_a_rotated_address_is_rejected(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant, *MANAGE)
    old = http.get(ADDRESS).json()["address"]
    new = http.post(f"{ADDRESS}/rotate").json()["address"]
    raw = b"From: a@client.example\nSubject: Order\n\nHello\n"
    receive = jobs.receive_message
    assert (await receive(company_engine, jobs.Envelope(old, raw, "test", "e1"))).outcome is (
        Outcome.REJECTED
    )
    assert (await receive(company_engine, jobs.Envelope(new, raw, "test", "e2"))).outcome is (
        Outcome.ACCEPTED
    )


def test_every_route_needs_its_permission(served: Served, tenant: UUID) -> None:
    some = str(uuid7())
    nobody = acting(served, tenant, "orders.view", "orders.create")
    for method, path in (
        ("get", ADDRESS),
        ("post", f"{ADDRESS}/rotate"),
        ("get", DRAFTS),
        ("get", f"{DRAFTS}/count"),
        ("get", f"{DRAFTS}/{some}"),
        ("post", f"{DRAFTS}/{some}/change"),
        ("post", f"{DRAFTS}/{some}/create-order"),
        ("post", f"{DRAFTS}/{some}/dismiss"),
        ("post", f"{DRAFTS}/{some}/reopen"),
        ("get", f"{DRAFTS}/{some}/documents"),
        ("get", f"/api/intake/aliases?client_id={some}"),
        ("post", f"/api/intake/aliases/{some}/remove"),
    ):
        body: dict[str, str] = {"reason": "x"} if path.endswith("dismiss") else {}
        refused = nobody.request(method, path, json=body if method == "post" else None)
        assert problem(refused) == (403, "permissions.missing"), (method, path)
    assert problem(nobody.get(f"/api/intake/attachments/{some}")) == (
        404,
        "intake.attachment_not_found",
    )
    assert problem(nobody.get(f"/api/intake/pages/{some}/image")) == (404, "intake.page_not_found")
    viewer = acting(served, tenant, *VIEW)
    for path in ("change", "create-order", "reopen"):
        assert problem(viewer.post(f"{DRAFTS}/{some}/{path}", json={})) == (
            403,
            "permissions.missing",
        )
    assert problem(viewer.post(f"{DRAFTS}/{some}/dismiss", json={"reason": "x"})) == (
        403,
        "permissions.missing",
    )
    assert problem(viewer.get(f"{DRAFTS}/{some}")) == (404, "intake.draft_not_found")
    assert problem(viewer.get(f"/api/intake/attachments/{some}")) == (
        404,
        "intake.attachment_not_found",
    )
    assert viewer.get(DRAFTS).json() == []


async def test_a_complete_message_is_listed_ready_with_its_evidence(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    await deliver(company_engine, tenant, "plain_full")
    await deliver(company_engine, tenant, "bare")
    listed = drafts(http)
    assert [d["status"] for d in listed] == ["needs_review", "ready"]
    assert [d["id"] for d in drafts(http, status="ready")] == [listed[1]["id"]]
    assert [d["id"] for d in drafts(http, limit=1)] == [listed[0]["id"]]
    paged = drafts(http, limit=1, before_at=listed[0]["created_at"], before_id=listed[0]["id"])
    assert [d["id"] for d in paged] == [listed[1]["id"]]
    ready = listed[1]
    assert "text_body" not in ready
    assert ready["message"]["from_address"] == "orders@keystonesettlement.example"
    assert ready["message"]["from_name"] == "Karen Doyle"
    assert ready["message"]["subject"].startswith("New Order - File # KS-2026-1184")
    assert ready["message"]["attachments"] == []
    assert {
        name: ready[name]
        for name in (
            "client_id",
            "product_id",
            "county_id",
            "client_file_number",
            "tier",
            "property_street",
            "property_city",
            "property_state",
            "property_zip",
            "buyers",
            "sellers",
            "missing",
            "corrected",
            "duplicate_of_order_id",
            "order_id",
        )
    } == {
        "client_id": ids["KEY"],
        "product_id": ids["CO"],
        "county_id": ids["PA/Bucks"],
        "client_file_number": "KS-2026-1184",
        "tier": "standard",
        "property_street": "412 Maple Ave",
        "property_city": "Doylestown",
        "property_state": "PA",
        "property_zip": "18901",
        "buyers": ["John A. Smith", "Mary Smith"],
        "sellers": ["Estate of Harold Brenner"],
        "missing": [],
        "corrected": [],
        "duplicate_of_order_id": None,
        "order_id": None,
    }
    assert ready["evidence"]["product_id"] == "Product: Current Owner Search"
    assert ready["evidence"]["client_id"] == "From: Karen Doyle <orders@keystonesettlement.example>"
    detail = http.get(f"{DRAFTS}/{ready['id']}").json()
    assert "Closing is scheduled for December 3rd." in detail["text_body"]
    assert [(e["step"], e["result"]) for e in detail["history"]] == [
        ("received", "done"),
        ("read_email", "done"),
        ("checked", "done"),
    ]
    assert {k: v for k, v in detail.items() if k not in ("text_body", "history")} == ready
    assert listed[0]["missing"] == [
        "client_id",
        "product_id",
        "property_street",
        "property_city",
        "property_state",
    ]
    assert http.get(f"{DRAFTS}/count").json() == {"count": 2}
    assert http.get("/api/badges").json()["intake"] == 2
    assert acting(served, tenant, "badges.view").get("/api/badges").json()["intake"] is None


async def test_a_person_corrects_a_draft_until_it_is_ready(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    await deliver(company_engine, tenant, "forwarded_gmail")
    [draft] = drafts(http)
    assert (draft["status"], draft["missing"]) == ("needs_review", ["client_id"])
    path = f"{DRAFTS}/{draft['id']}/change"
    assert problem(http.post(path, json={"client_id": str(uuid7())})) == (
        404,
        "clients.client_not_found",
    )
    assert problem(http.post(path, json={"county_id": str(uuid7())})) == (
        404,
        "counties.not_found",
    )
    assert problem(http.post(path, json={"property_state": "new york"})) == (422, "invalid")
    assert problem(http.post(path, json={"tier": None})) == (422, "intake.tier_needed")
    changed = http.post(
        path,
        json={
            "client_id": ids["HAR"],
            "tier": "rush",
            "property_zip": None,
            "buyers": ["Northway Holdings LLC", "  Pat Morgan "],
            "property_city": "Albany",
        },
    )
    assert changed.status_code == 200, changed.text
    after = changed.json()
    assert (after["status"], after["missing"]) == ("ready", [])
    assert (after["client_id"], after["tier"], after["property_zip"]) == (ids["HAR"], "rush", None)
    assert after["buyers"] == ["Northway Holdings LLC", "Pat Morgan"]
    assert after["corrected"] == ["buyers", "client_id", "property_zip", "tier"]
    assert after["evidence"] == draft["evidence"]
    cleared = http.post(path, json={"property_street": None}).json()
    assert (cleared["status"], cleared["missing"]) == ("needs_review", ["property_street"])


async def test_confirming_a_draft_creates_the_order_once_and_links_it(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    await deliver(company_engine, tenant, "attachment_pdf")
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    path = f"{DRAFTS}/{draft['id']}"
    assert draft["missing"] == []
    made = http.post(f"{path}/create-order", json={})
    assert made.status_code == 201, made.text
    order = made.json()
    assert order["number"] == "ORD-00001"
    assert order["give_out_pending"] is True
    assert {s["assignee_id"] for s in order["stages"]} == {None}
    assert (order["client_id"], order["product_id"], order["county_id"]) == (
        ids["HAR"],
        ids["UPD"],
        ids["OH/Montgomery"],
    )
    assert (order["client_file_number"], order["tier"], order["fee"]) == (
        "HT-99812",
        "standard",
        "30.00",
    )
    assert (order["property_street"], order["property_city"], order["property_state"]) == (
        "9 Pine Ct",
        "Dayton",
        "OH",
    )
    assert (order["buyers"], order["sellers"]) == ([], ["Estate of Ruth Kline"])
    after = http.get(path).json()
    assert order["received_at"] == after["message"]["received_at"]
    assert (after["status"], after["order_id"], after["order_number"]) == (
        "created",
        order["id"],
        "ORD-00001",
    )
    assert after["decided_at"] is not None
    assert after["decided_by_id"] is not None
    assert [a["filename"] for a in after["message"]["attachments"]] == [
        "Order Form.pdf",
        "viewer.exe",
    ]
    with owner.connect() as db:
        linked = db.execute(
            text(
                "SELECT a.filename FROM intake_drafts d JOIN intake_attachments a"
                " ON a.tenant_id = d.tenant_id AND a.message_id = d.message_id"
                " WHERE d.order_id = :order ORDER BY a.position"
            ),
            {"order": order["id"]},
        ).scalars()
        assert list(linked) == ["Order Form.pdf", "viewer.exe"]
    closed: tuple[tuple[str, dict[str, str]], ...] = (
        ("create-order", {}),
        ("change", {"tier": "rush"}),
        ("dismiss", {"reason": "Late"}),
    )
    for action, sent in closed:
        assert problem(http.post(f"{path}/{action}", json=sent)) == (409, "intake.draft_closed")
    assert problem(http.post(f"{path}/reopen")) == (409, "intake.draft_not_dismissed")
    assert len(http.get("/api/orders").json()) == 1
    assert http.get(f"{DRAFTS}/count").json() == {"count": 0}
    assert [d["id"] for d in drafts(http, status="created")] == [draft["id"]]


async def test_confirming_needs_a_complete_draft_and_the_right_to_create_orders(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    world(http)
    await deliver(company_engine, tenant, "no_rush_noise")
    await deliver(company_engine, tenant, "plain_full")
    ready, partial = drafts(http)
    refused = http.post(f"{DRAFTS}/{partial['id']}/create-order", json={})
    assert problem(refused) == (422, "intake.to_check")
    assert set(refused.json()["fields"]) == {
        "product_id",
        "property_street",
        "property_city",
        "property_state",
    }
    without = acting(served, tenant, *MANAGE)
    assert problem(without.post(f"{DRAFTS}/{ready['id']}/create-order", json={})) == (
        403,
        "permissions.missing",
    )
    http = acting(served, tenant)
    assert http.get("/api/orders").json() == []
    assert http.get(f"{DRAFTS}/{ready['id']}").json()["status"] == "ready"


async def test_a_message_matching_an_open_order_is_flagged_and_needs_confirmation(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    existing = http.post(
        "/api/orders/add",
        json={
            "client_id": ids["KEY"],
            "product_id": ids["FS"],
            "client_file_number": "ks-2026-1184",
            "property_street": "1 Other St",
            "property_city": "Elsewhere",
            "property_state": "PA",
        },
    )
    assert existing.status_code == 201, existing.text
    same_place = http.post(
        "/api/orders/add",
        json={
            "client_id": ids["LIB"],
            "product_id": ids["FS"],
            "property_street": "1500 market street unit 12b",
            "property_city": "PHILADELPHIA",
            "property_state": "PA",
        },
    )
    assert same_place.status_code == 201, same_place.text
    await deliver(company_engine, tenant, "plain_full")
    await deliver(company_engine, tenant, "rush_two_line")
    by_address, by_number = drafts(http)
    assert (by_number["status"], by_number["missing"]) == ("needs_review", [])
    assert by_number["duplicate_of_order_id"] == existing.json()["id"]
    assert by_number["duplicate_of_order_number"] == "ORD-00001"
    assert by_address["duplicate_of_order_id"] == same_place.json()["id"]
    path = f"{DRAFTS}/{by_number['id']}"
    refused = http.post(f"{path}/create-order", json={})
    assert problem(refused) == (409, "intake.duplicate_order")
    assert refused.json()["confirm"] == ["confirm_duplicate"]
    assert "ORD-00001" in refused.json()["detail"]
    assert len(http.get("/api/orders").json()) == 2
    made = http.post(f"{path}/create-order", json={"confirm_duplicate": True})
    assert made.status_code == 201, made.text
    assert made.json()["number"] == "ORD-00003"
    after = http.get(path).json()
    assert (after["status"], after["duplicate_of_order_id"]) == ("created", existing.json()["id"])
    cleared = http.post(
        f"{DRAFTS}/{by_address['id']}/change", json={"property_street": "1502 Market Street"}
    ).json()
    assert (cleared["status"], cleared["duplicate_of_order_id"]) == ("ready", None)


async def test_a_closed_order_is_not_a_duplicate(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    old = http.post(
        "/api/orders/add",
        json={
            "client_id": ids["KEY"],
            "product_id": ids["CO"],
            "client_file_number": "KS-2026-1184",
            "property_street": "412 Maple Ave",
            "property_city": "Doylestown",
            "property_state": "PA",
        },
    ).json()
    cancelled = http.post(
        f"/api/orders/{old['id']}/cancel",
        json={
            "expected_status": old["status"],
            "lock_version": old["lock_version"],
            "reason": "Client withdrew",
        },
    )
    assert cancelled.status_code == 200, cancelled.text
    await deliver(company_engine, tenant, "plain_full")
    [draft] = drafts(http)
    assert (draft["status"], draft["duplicate_of_order_id"]) == ("ready", None)


async def test_a_draft_is_dismissed_with_a_reason_and_reopened(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    world(http)
    await deliver(company_engine, tenant, "plain_full")
    [draft] = drafts(http)
    path = f"{DRAFTS}/{draft['id']}"
    assert http.post(f"{path}/dismiss", json={}).status_code == 422
    assert http.post(f"{path}/dismiss", json={"reason": "   "}).status_code == 422
    assert problem(http.post(f"{path}/reopen")) == (409, "intake.draft_not_dismissed")
    gone = http.post(f"{path}/dismiss", json={"reason": " Not an order "})
    assert gone.status_code == 200, gone.text
    assert (gone.json()["status"], gone.json()["dismiss_reason"]) == ("dismissed", "Not an order")
    assert gone.json()["decided_by_id"] is not None
    assert http.get(f"{DRAFTS}/count").json() == {"count": 0}
    assert problem(http.post(f"{path}/create-order", json={})) == (409, "intake.draft_closed")
    with owner.connect() as db:
        status = text("SELECT status FROM intake_messages WHERE tenant_id = :t")
        assert db.execute(status, {"t": tenant}).scalar_one() == "dismissed"
    back = http.post(f"{path}/reopen")
    assert back.status_code == 200, back.text
    assert (back.json()["status"], back.json()["dismiss_reason"], back.json()["decided_at"]) == (
        "ready",
        None,
        None,
    )
    with owner.connect() as db:
        assert db.execute(status, {"t": tenant}).scalar_one() == "drafted"
    assert http.post(f"{path}/create-order", json={}).status_code == 201


async def test_an_attachment_downloads_as_a_file_with_a_safe_type(
    served: Served, tenant: UUID, company_engine: AsyncEngine, stored: Path
) -> None:
    http = acting(served, tenant, *VIEW)
    await deliver(company_engine, tenant, "attachment_pdf")
    [draft] = drafts(http)
    pdf, program = draft["message"]["attachments"]
    assert (pdf["filename"], pdf["content_type"], pdf["size"]) == (
        "Order Form.pdf",
        "application/pdf",
        77,
    )
    got = http.get(f"/api/intake/attachments/{pdf['id']}")
    assert got.status_code == 200
    assert got.content.startswith(b"%PDF-1.4")
    assert len(got.content) == 77
    assert got.headers["content-type"] == "application/pdf"
    assert got.headers["content-disposition"] == "attachment; filename*=UTF-8''Order%20Form.pdf"
    assert got.headers["x-content-type-options"] == "nosniff"
    unsafe = http.get(f"/api/intake/attachments/{program['id']}")
    assert unsafe.headers["content-type"] == "application/octet-stream"
    assert unsafe.headers["content-disposition"].startswith("attachment;")
    assert unsafe.content.startswith(b"MZ")


async def test_another_company_sees_none_of_it(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    other = await provision(company_engine)
    await deliver(company_engine, other, "attachment_pdf")
    PEOPLE[other] = await person(company_engine, other)
    [theirs] = drafts(acting(served, other))
    mine = acting(served, tenant)
    assert drafts(mine) == []
    assert mine.get(f"{DRAFTS}/count").json() == {"count": 0}
    path = f"{DRAFTS}/{theirs['id']}"
    assert problem(mine.get(path)) == (404, "intake.draft_not_found")
    assert problem(mine.post(f"{path}/change", json={"tier": "rush"})) == (
        404,
        "intake.draft_not_found",
    )
    assert problem(mine.post(f"{path}/create-order", json={})) == (404, "intake.draft_not_found")
    assert problem(mine.post(f"{path}/dismiss", json={"reason": "x"})) == (
        404,
        "intake.draft_not_found",
    )
    file = theirs["message"]["attachments"][0]["id"]
    assert problem(mine.get(f"/api/intake/attachments/{file}")) == (
        404,
        "intake.attachment_not_found",
    )
    assert (
        mine.get(ADDRESS).json()["address"] != acting(served, other).get(ADDRESS).json()["address"]
    )


def test_the_new_permissions_follow_who_sees_every_order_and_who_creates_them(
    owner: Engine,
) -> None:
    with owner.connect() as db:
        rows = dict(
            db.execute(
                text("SELECT key, default_roles FROM capabilities WHERE key LIKE 'intake.%'")
            )
            .tuples()
            .all()
        )
        templates = dict(
            db.execute(
                text(
                    "SELECT key, ARRAY(SELECT k FROM jsonb_object_keys(grants) k"
                    " WHERE k LIKE 'intake.%' ORDER BY k) FROM role_templates"
                )
            )
            .tuples()
            .all()
        )
    assert rows == {"intake.view": ["admin"], "intake.manage": ["admin"]}
    assert {key: held for key, held in templates.items() if held} == {
        "admin": ["intake.manage", "intake.view"],
        "ops": ["intake.manage", "intake.view"],
        "sales": ["intake.view"],
        "accounts": ["intake.view"],
    }
    assert set(EVERYTHING) >= {"intake.view", "intake.manage"}


async def test_a_draft_returns_who_ordered_it(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    world(http)
    await deliver(company_engine, tenant, "forwarded_gmail")
    await deliver(company_engine, tenant, "plain_full")
    found = {
        draft["message"]["from_address"]: (draft["ordered_by_address"], draft["ordered_by_name"])
        for draft in drafts(http)
    }
    assert found == {
        "pat.morgan.closings@gmail.com": ("desk@northwaylending.example", "Lender Desk"),
        "orders@keystonesettlement.example": ("orders@keystonesettlement.example", "Karen Doyle"),
    }
