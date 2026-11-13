from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text, update
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import account, signed_in
from tests.conftest import provision
from tests.orders.test_orders import ORDERS, PEOPLE, create, move, seed
from tests.orders.test_orders import admin as order_admin
from tests.permissions.conftest import join_role, person
from titlecrm.modules.auth.dependencies import COOKIE
from titlecrm.modules.orders.models import Order
from titlecrm.modules.permissions.models import BuiltinRole

FULL = (
    "dashboard.view",
    "reports.view",
    "reports.export",
    "badges.view",
    "orders.view",
    "orders.view.all",
    "orders.create",
    "orders.move",
    "orders.move.own",
    "pricing",
    "clients.manage",
    "rates.manage",
    "rates.view",
    "settings.workflow.manage",
    "settings.workflow.view",
    "company.manage",
    "counties.view",
    "counties.manage",
    "leads.view",
    "leads.manage",
    "invoices.view",
    "departments.view",
    "quality.rate",
)
PIPELINE = ["wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent"]
Served = tuple[FastAPI, TestClient]


def admin(served: Served, tenant: UUID, *capabilities: str) -> TestClient:
    return order_admin(served, tenant, *(capabilities or FULL))


def shift(owner: Engine, order_id: str, **offsets: timedelta | None) -> None:
    moment = datetime.now(UTC)
    values = {name: None if offset is None else moment + offset for name, offset in offsets.items()}
    with owner.begin() as db:
        db.execute(update(Order).where(Order.id == UUID(order_id)).values(**values))


def deliver(http: TestClient, owner: Engine, ids: dict[str, str], late: bool) -> dict[str, Any]:
    order = create(http, ids)
    for to in PIPELINE:
        moved = move(http, order, to)
        assert moved.status_code == 200, moved.text
        order = {**order, **moved.json()}
    if late:
        shift(owner, order["id"], due_at=-timedelta(hours=2))
    return order


@pytest.fixture(autouse=True)
def relax(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    http.post("/api/quality/settings/change", json={"rating_required": False})


def test_both_capabilities_are_in_the_catalog_for_the_right_roles(owner: Engine) -> None:
    with owner.connect() as db:
        rows = dict(
            db.execute(
                text(
                    "SELECT key, default_roles FROM capabilities"
                    " WHERE key IN ('dashboard.view', 'badges.view')"
                )
            )
            .tuples()
            .all()
        )
    assert set(rows["dashboard.view"]) == {"admin", "lead"}
    assert set(rows["badges.view"]) == {"admin", "lead", "staff"}


def test_the_dashboard_counts_orders_by_standing_and_status(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http, hours=24)
    fresh = create(http, ids)
    late = create(http, ids)
    soon = create(http, ids)
    paused = create(http, ids)
    shift(owner, late["id"], due_at=-timedelta(hours=3))
    shift(owner, soon["id"], due_at=timedelta(hours=2))
    shift(owner, paused["id"], due_at=-timedelta(hours=3), paused_at=timedelta(0))
    board = http.get("/api/dashboard").json()
    assert board["open_orders"] == 4
    assert board["past_due"] == 1
    assert board["due_within_4h"] == 1
    assert board["throughput"]["received_today"] == 4
    assert board["throughput"]["delivered_today"] == 0
    assert (
        board["open_by_status"] == [{"status": "wip", "count": 4}]
        or sum(row["count"] for row in board["open_by_status"]) == 4
    )
    assert fresh["id"] != late["id"]


def test_the_dashboard_breaks_down_by_status_department_and_client(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    one = create(http, ids)
    create(http, ids)
    one = {**one, **move(http, one, "wip").json()}
    assert move(http, one, "search_qc").status_code == 200
    board = http.get("/api/dashboard").json()
    by_status = {row["status"]: row["count"] for row in board["open_by_status"]}
    assert sum(by_status.values()) == 2
    assert by_status["search_qc"] == 1
    load = {row["code"]: row["open_orders"] for row in board["department_load"]}
    assert (load["search"], load["search_qc"]) == (1, 1)
    assert board["top_clients"][0]["code"] == "MGR"
    assert board["top_clients"][0]["orders"] == 2
    assert board["top_clients"][0]["revenue"] == "60.00"


def test_the_on_time_rate_counts_late_deliveries_against_the_default_target(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    for late in (False, False, False, True):
        deliver(http, owner, ids, late)
    board = http.get("/api/dashboard").json()
    assert board["on_time"] == {
        "delivered": 4,
        "late": 1,
        "rate_bps": 7500,
        "target_bps": 9800,
        "meets_target": False,
    }
    assert board["throughput"]["delivered_today"] == 4
    assert board["throughput"]["delivered_week"] == 4


def test_deliveries_older_than_thirty_days_leave_the_rate(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    old = deliver(http, owner, ids, late=True)
    shift(owner, old["id"], delivered_at=-timedelta(days=31))
    deliver(http, owner, ids, late=False)
    board = http.get("/api/dashboard").json()["on_time"]
    assert (board["delivered"], board["late"], board["rate_bps"]) == (1, 0, 10000)
    assert board["meets_target"] is True


def test_no_deliveries_means_no_rate(served: Served, tenant: UUID) -> None:
    board = admin(served, tenant).get("/api/dashboard").json()["on_time"]
    assert (board["rate_bps"], board["meets_target"], board["target_bps"]) == (None, None, 9800)


def test_the_target_is_set_under_turnaround_and_sla_and_drives_the_dashboard(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    assert http.get("/api/sla/settings").json()["on_time_target_bps"] == 9800
    ids = seed(http)
    for late in (False, True):
        deliver(http, owner, ids, late)
    changed = http.post("/api/sla/settings/change", json={"on_time_target_bps": 5000})
    assert changed.status_code == 200
    assert changed.json()["on_time_target_bps"] == 5000
    board = http.get("/api/dashboard").json()["on_time"]
    assert (board["rate_bps"], board["target_bps"], board["meets_target"]) == (5000, 5000, True)


def test_the_target_needs_the_workflow_capability_and_a_valid_range(
    served: Served, tenant: UUID
) -> None:
    viewer = admin(served, tenant, "settings.workflow.view")
    denied = viewer.post("/api/sla/settings/change", json={"on_time_target_bps": 9000})
    assert denied.status_code == 403
    manager = admin(served, tenant, "settings.workflow.manage", "settings.workflow.view")
    for bad in (0, 10001, True):
        refused = manager.post("/api/sla/settings/change", json={"on_time_target_bps": bad})
        assert refused.status_code == 422, bad
    assert manager.get("/api/sla/settings").json()["on_time_target_bps"] == 9800


def test_money_appears_only_with_pricing(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    create(http, seed(http))
    priced = http.get("/api/dashboard").json()
    assert {key: priced["money"][key] for key in ("open_value", "delivered_week_value")} == {
        "open_value": "30.00",
        "delivered_week_value": "0.00",
    }
    assert priced["top_clients"][0]["revenue"] == "30.00"
    plain = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    hidden = plain.get("/api/dashboard").json()
    assert hidden["money"] is None
    assert hidden["top_clients"][0]["revenue"] is None
    assert "30.00" not in plain.get("/api/dashboard").text


def test_the_billing_glance_joins_the_money_only_with_invoices_and_pricing(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, owner, ids, late=False)
    create(http, ids)
    billing = http.get("/api/dashboard").json()["money"]["billing"]
    assert billing == {
        "unbilled_orders": 1,
        "unbilled_amount": "30.00",
        "clients_to_bill": 1,
        "owed": "0.00",
        "overdue": "0.00",
        "overdue_invoices": 0,
    }
    glance = http.get("/api/invoices/glance").json()
    assert billing == {key: glance[key] for key in billing}
    unbilled = admin(served, tenant, *(c for c in FULL if c != "invoices.view"))
    money = unbilled.get("/api/dashboard").json()["money"]
    assert (money["open_value"], money["billing"]) == ("30.00", None)
    plain = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    assert plain.get("/api/dashboard").json()["money"] is None


def test_the_dashboard_needs_its_capabilities(served: Served, tenant: UUID) -> None:
    for held in (("orders.view",), ("dashboard.view",), ("badges.view",)):
        assert admin(served, tenant, *held).get("/api/dashboard").status_code == 403
    assert (
        admin(served, tenant, "dashboard.view", "orders.view").get("/api/dashboard").status_code
        == 200
    )
    assert admin(served, tenant, "orders.view").get("/api/alerts").status_code == 403
    assert admin(served, tenant, "dashboard.view").get("/api/badges").status_code == 403


def make_lead(http: TestClient, name: str, **extra: Any) -> None:
    made = http.post(
        "/api/leads/add",
        json={
            "company_name": name,
            "first_note": "Met",
            "contacts": [{"full_name": "Dana Li"}],
            **extra,
        },
    )
    assert made.status_code == 201, made.text


def break_links(owner: Engine, tenant: UUID, statuses: list[str]) -> None:
    with owner.begin() as db:
        db.execute(
            text("UPDATE county_links SET last_status = 'unchecked' WHERE tenant_id = :t"),
            {"t": tenant},
        )
        for i, status in enumerate(statuses):
            db.execute(
                text(
                    "UPDATE county_links SET last_status = :s, last_checked_at = now()"
                    " WHERE tenant_id = :t AND kind = :k"
                ),
                {"s": status, "t": tenant, "k": f"k{i}"},
            )


def seed_links(http: TestClient, count: int) -> None:
    made = http.post("/api/counties/add", json={"state": "PA", "name": "Cambria"})
    for i in range(count):
        http.post(
            f"/api/counties/{made.json()['id']}/links/add",
            json={"kind": f"k{i}", "url": f"https://records{i}.example.gov/"},
        )


def test_the_badges_match_the_lists_they_stand_for(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    late = create(http, ids)
    create(http, ids)
    shift(owner, late["id"], due_at=-timedelta(hours=1))
    done = deliver(http, owner, ids, late=False)
    make_lead(http, "Flagged Co", flagged=True)
    make_lead(http, "Fresh Co")
    seed_links(http, 3)
    break_links(owner, tenant, ["broken", "slow", "ok"])
    badges = http.get("/api/badges").json()
    listed = http.get(ORDERS).json()
    assert badges["past_due"] == sum(1 for o in listed if o["standing"] == "late") == 1
    assert badges["follow_ups"] == http.get("/api/leads/follow-ups/count").json()["count"] == 1
    assert badges["follow_ups"] == len(http.get("/api/leads?needs_follow_up=true").json())
    assert badges["broken_links"] == len(http.get("/api/link-checks").json()["failing"]) == 2
    assert badges["unbilled"] == len(http.get("/api/invoices/unbilled").json()) == 1
    assert done["id"] in {row["order_id"] for row in http.get("/api/invoices/unbilled").json()}


def test_a_billed_order_leaves_the_unbilled_badge(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant, *FULL, "invoices.manage")
    ids = seed(http)
    deliver(http, owner, ids, late=False)
    assert http.get("/api/badges").json()["unbilled"] == 1
    month = http.get("/api/invoices/unbilled").json()[0]["month"]
    drafted = http.post(
        "/api/invoices/drafts/add", json={"client_id": ids["client_id"], "month": month}
    )
    assert drafted.status_code == 201, drafted.text
    assert http.get("/api/badges").json()["unbilled"] == len(
        http.get("/api/invoices/unbilled").json()
    )


def test_each_badge_follows_its_own_visibility(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    create(http, seed(http))
    only = admin(served, tenant, "badges.view")
    assert only.get("/api/badges").json() == {
        "past_due": None,
        "follow_ups": None,
        "broken_links": None,
        "unbilled": None,
        "exceptions": None,
        "intake": None,
    }
    orders = admin(served, tenant, "badges.view", "orders.view", "orders.view.all")
    assert orders.get("/api/badges").json()["past_due"] == 0
    unpriced = admin(served, tenant, "badges.view", "invoices.view")
    assert unpriced.get("/api/badges").json()["unbilled"] is None
    priced = admin(served, tenant, "badges.view", "invoices.view", "pricing")
    assert priced.get("/api/badges").json()["unbilled"] == 0


def test_alerts_carry_a_count_and_a_link_target(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    assert {a["kind"] for a in http.get("/api/alerts").json()} == {"thin_departments"}
    ids = seed(http)
    late = create(http, ids)
    shift(owner, late["id"], due_at=-timedelta(hours=1))
    make_lead(http, "Flagged Co", flagged=True)
    seed_links(http, 2)
    break_links(owner, tenant, ["broken", "moved"])
    found = {a["kind"]: a for a in http.get("/api/alerts").json()}
    assert found["broken_links"]["count"] == 2
    assert found["broken_links"]["names"] == ["Cambria"]
    assert (found["broken_links"]["severity"], found["broken_links"]["target"]) == (
        "bad",
        "linkcheck",
    )
    assert found["past_due"]["count"] == 1
    assert found["past_due"]["target"] == "orders"
    assert (found["follow_up"]["count"], found["follow_up"]["target"]) == (1, "leads")
    assert found["follow_up"]["severity"] == "warn"
    assert found["thin_departments"]["target"] == "company"
    assert "link_check_due" not in found


def test_the_link_check_is_due_when_it_has_not_run_in_a_day(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    seed_links(http, 1)
    due = {a["kind"]: a for a in http.get("/api/alerts").json()}["link_check_due"]
    assert (due["severity"], due["target"]) == ("warn", "linkcheck")
    with owner.begin() as db:
        db.execute(
            text("UPDATE county_links SET last_checked_at = now() WHERE tenant_id = :t"),
            {"t": tenant},
        )
    assert "link_check_due" not in {a["kind"] for a in http.get("/api/alerts").json()}
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE county_links SET last_checked_at = now() - interval '2 days'"
                " WHERE tenant_id = :t"
            ),
            {"t": tenant},
        )
    assert "link_check_due" in {a["kind"] for a in http.get("/api/alerts").json()}


def test_a_department_stays_flagged_while_nobody_in_it_is_at_work_today(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant, *FULL, "people.manage", "people.view", "departments.manage")
    first = {a["kind"]: a for a in http.get("/api/alerts").json()}["thin_departments"]
    assert "Search" in first["names"]
    departments = {d["code"]: d["id"] for d in http.get("/api/departments").json()}
    added = http.post(
        "/api/staff/add",
        json={
            "full_name": "Ravi K",
            "joined_on": "2026-01-05",
            "department_ids": [departments["search"]],
        },
    )
    assert added.status_code == 201, added.text
    later = {a["kind"]: a for a in http.get("/api/alerts").json()}["thin_departments"]
    assert "Search" in later["names"]
    assert later["count"] == first["count"]


def test_alerts_only_include_what_the_viewer_can_see(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    seed_links(http, 1)
    make_lead(http, "Flagged Co", flagged=True)
    narrow = admin(served, tenant, "dashboard.view", "leads.view")
    assert [a["kind"] for a in narrow.get("/api/alerts").json()] == ["follow_up"]


@pytest.fixture
async def other_tenant(company_engine: AsyncEngine) -> UUID:
    made = await provision(company_engine)
    PEOPLE[made] = await person(company_engine, made)
    return made


def test_another_company_sees_none_of_it(
    served: Served, tenant: UUID, other_tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    late = create(http, ids)
    shift(owner, late["id"], due_at=-timedelta(hours=1))
    deliver(http, owner, ids, late=False)
    make_lead(http, "Flagged Co", flagged=True)
    seed_links(http, 1)
    break_links(owner, tenant, ["broken"])
    mine = http.get("/api/dashboard").json()
    assert mine["open_orders"] == 1
    other = admin(served, other_tenant)
    board = other.get("/api/dashboard").json()
    assert (board["open_orders"], board["past_due"], board["top_clients"]) == (0, 0, [])
    assert board["on_time"]["delivered"] == 0
    assert other.get("/api/badges").json() == {
        "past_due": 0,
        "follow_ups": 0,
        "broken_links": 0,
        "unbilled": 0,
        "exceptions": None,
        "intake": None,
    }
    assert {a["kind"] for a in other.get("/api/alerts").json()} == {"thin_departments"}


async def test_a_poll_does_not_keep_the_session_alive(
    client: TestClient,
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
) -> None:
    who = await account(company_engine, tenant, f"badge-{tenant.hex}@acme.example")
    await join_role(company_engine, tenant, who, BuiltinRole.STAFF)
    client.cookies.set(COOKIE, await signed_in(company_engine, tenant, who))
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE account_sessions SET last_seen_at = now() - interval '20 minutes'"
                " WHERE tenant_id = :t"
            ),
            {"t": tenant},
        )
    polled = client.get("/api/badges", headers={"x-poll": "1"})
    assert polled.status_code == 200
    assert polled.json()["past_due"] == 0
    assert client.get("/api/dashboard", headers={"x-poll": "1"}).status_code == 403
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE account_sessions SET last_seen_at = last_seen_at - interval '11 minutes'"
                " WHERE tenant_id = :t"
            ),
            {"t": tenant},
        )
    assert client.get("/api/badges").json()["code"] == "auth.session_idle"


def test_the_open_order_indexes_are_partial(owner: Engine) -> None:
    with owner.connect() as db:
        found = dict(
            db.execute(
                text(
                    "SELECT indexname, indexdef FROM pg_indexes WHERE indexname IN"
                    " ('ix_orders_open_due', 'ix_orders_delivered', 'ix_leads_open',"
                    " 'ix_county_links_failing')"
                )
            )
            .tuples()
            .all()
        )
    assert len(found) == 4
    assert all("WHERE" in definition for definition in found.values())


def test_the_follow_up_badge_counts_quiet_leads_the_way_the_list_does(
    served: Served, tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    make_lead(http, "Fresh Co")
    make_lead(http, "Quiet Co")
    make_lead(http, "Resting Co")
    make_lead(http, "Due Co", next_follow_up_on="2020-01-01")
    rows = {lead["company_name"]: lead["id"] for lead in http.get("/api/leads").json()}
    http.post(f"/api/leads/{rows['Resting Co']}/change", json={"status": "not_now"})
    with owner.begin() as db:
        db.execute(
            text("UPDATE leads SET created_at = now() - interval '40 days' WHERE id = ANY(:ids)"),
            {"ids": [UUID(rows["Quiet Co"]), UUID(rows["Resting Co"])]},
        )
        db.execute(
            text(
                "UPDATE lead_activities SET occurred_at = now() - interval '40 days'"
                " WHERE lead_id = ANY(:ids)"
            ),
            {"ids": [UUID(rows["Quiet Co"]), UUID(rows["Resting Co"])]},
        )
    listed = http.get("/api/leads?needs_follow_up=true").json()
    assert {lead["company_name"] for lead in listed} == {"Quiet Co", "Due Co"}
    assert http.get("/api/badges").json()["follow_ups"] == len(listed)


def test_unpriced_rankings_do_not_order_equal_volumes_by_revenue(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    cheap = seed(http, "AAA")
    dear = seed(http, "ZZZ")
    rate = http.post(
        "/api/rate-cards/add", json={**dear, "effective_from": "2021-01-01", "amount": "90.00"}
    )
    assert rate.status_code in {200, 201}, rate.text
    create(http, cheap)
    create(http, dear)
    priced = [c["code"] for c in http.get("/api/dashboard").json()["top_clients"]]
    plain = admin(served, tenant, *(c for c in FULL if c != "pricing"))
    hidden = [c["code"] for c in plain.get("/api/dashboard").json()["top_clients"]]
    assert priced == ["ZZZ", "AAA"]
    assert hidden == ["AAA", "ZZZ"]
