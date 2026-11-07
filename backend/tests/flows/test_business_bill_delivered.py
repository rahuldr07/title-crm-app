from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any

from fastapi.testclient import TestClient

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture
from tests.invoices.test_invoices import INVOICES, THIS_MONTH, ZONE, deliver, draft, issue
from tests.orders.test_orders import ORDERS, create, move, seed

__all__ = ["crew_fixture", "world_fixture"]

Row = tuple[str, str | None, int, str]


@dataclass
class Work:
    mgr: dict[str, str]
    ntc: dict[str, str]
    one: dict[str, Any]
    two: dict[str, Any]
    first_ntc: dict[str, Any]
    second_ntc: dict[str, Any]


def to_bill(http: TestClient) -> list[Row]:
    return [
        (row["client_code"], row["month"], row["orders"], row["amount"])
        for row in http.get(f"{INVOICES}/to-bill").json()
    ]


def reopen(http: TestClient, order: dict[str, Any], lock_version: int) -> Any:
    return http.post(
        f"{ORDERS}/{order['id']}/reopen",
        json={
            "expected_status": "sent",
            "lock_version": lock_version,
            "reason": "Client sent a new deed",
            "to": "rts",
        },
    )


def deliver_work(world: World) -> Work:
    admin = world.acting("admin")
    mgr = seed(admin, "MGR", billing_email="AP@mgr.example")
    ntc = seed(admin, "NTC", invoices_every_order=True)
    one, two = deliver(admin, mgr), deliver(admin, mgr)
    create(admin, mgr)
    dropped = create(admin, mgr)
    cancelled = admin.post(
        f"{ORDERS}/{dropped['id']}/cancel",
        json={"expected_status": "search", "lock_version": 0, "reason": "Duplicate"},
    )
    assert cancelled.status_code == 200, cancelled.text
    work = Work(mgr, ntc, one, two, deliver(admin, ntc), deliver(admin, ntc))
    waiting = admin.get(f"{INVOICES}/unbilled").json()
    assert {row["order_id"] for row in waiting} == {
        one["id"],
        two["id"],
        work.first_ntc["id"],
        work.second_ntc["id"],
    }
    glance = admin.get(f"{INVOICES}/glance").json()
    assert (glance["unbilled_orders"], glance["unbilled_amount"], glance["clients_to_bill"]) == (
        4,
        "120.00",
        2,
    )
    expected = [("MGR", THIS_MONTH, 2, "60.00"), ("NTC", None, 2, "60.00")]
    assert to_bill(admin) == expected
    billing = world.acting("billing")
    assert to_bill(billing) == expected
    month = {"client_id": mgr["client_id"], "month": THIS_MONTH}
    assert problem(billing.post(f"{INVOICES}/drafts/add", json=month)) == DENIED
    for who in ("lead", "sales", "staff"):
        other = world.acting(who)
        assert problem(other.get(f"{INVOICES}/to-bill")) == DENIED, who
        assert problem(other.get(f"{INVOICES}/unbilled")) == DENIED, who
        assert problem(other.post(f"{INVOICES}/drafts/add", json=month)) == DENIED, who
    return work


def draft_both(world: World, work: Work) -> tuple[dict[str, Any], dict[str, Any]]:
    admin = world.acting("admin")
    made = draft(admin, work.mgr)
    assert (made["status"], made["number"], made["total"], made["line_count"]) == (
        "draft",
        None,
        "60.00",
        2,
    )
    assert {line["order_id"] for line in made["lines"]} == {work.one["id"], work.two["id"]}
    assert {line["unit_amount"] for line in made["lines"]} == {"30.00"}
    assert to_bill(admin) == [("NTC", None, 2, "60.00")]
    month = {"client_id": work.mgr["client_id"], "month": THIS_MONTH}
    again = admin.post(f"{INVOICES}/drafts/add", json=month)
    assert problem(again) == (409, "invoices.nothing_to_bill")
    whole = admin.post(f"{INVOICES}/drafts/add", json={"client_id": work.ntc["client_id"]})
    assert problem(whole) == (409, "invoices.order_needed")
    single = draft(admin, work.ntc, month=None, order_id=work.first_ntc["id"])
    assert (single["period_month"], single["total"]) == (None, "30.00")
    return made, single


def reopen_and_redeliver(world: World, work: Work, made: dict[str, Any]) -> None:
    admin = world.acting("admin")
    current = admin.get(f"{ORDERS}/{work.one['id']}").json()
    stale = reopen(admin, work.one, current["lock_version"] - 1)
    assert problem(stale) == (409, "orders.version_changed")
    reopened = reopen(admin, work.one, current["lock_version"])
    assert reopened.status_code == 200, reopened.text
    blocked = admin.post(f"{INVOICES}/{made['id']}/issue", json={})
    assert problem(blocked) == (409, "invoices.order_changed")
    voided = admin.post(f"{INVOICES}/{made['id']}/void", json={"note": "Order reopened"}).json()
    assert (voided["status"], voided["line_count"], voided["void_note"]) == (
        "void",
        0,
        "Order reopened",
    )
    assert to_bill(admin) == [("MGR", THIS_MONTH, 1, "30.00"), ("NTC", None, 1, "30.00")]
    back = {**work.one, **reopened.json()}
    for to in ("upload", "sent"):
        moved = move(admin, back, to)
        assert moved.status_code == 200, moved.text
        back = {**back, **moved.json()}
    assert to_bill(admin) == [("MGR", THIS_MONTH, 2, "60.00"), ("NTC", None, 1, "30.00")]


def issue_month(world: World, work: Work) -> dict[str, Any]:
    admin = world.acting("admin")
    fresh = draft(admin, work.mgr)
    today = datetime.now(ZONE).date()
    tomorrow = (today + timedelta(days=1)).isoformat()
    future = admin.post(f"{INVOICES}/{fresh['id']}/issue", json={"issued_on": tomorrow})
    assert problem(future) == (409, "invoices.future_date")
    old = (today - timedelta(days=100)).isoformat()
    too_old = admin.post(f"{INVOICES}/{fresh['id']}/issue", json={"issued_on": old})
    assert problem(too_old) == (409, "invoices.date_too_old")
    issued = issue(admin, fresh)
    assert issued["number"] == f"INV-{today.year}-0001"
    assert (issued["status"], issued["issued_on"], issued["due_on"]) == (
        "issued",
        today.isoformat(),
        (today + timedelta(days=30)).isoformat(),
    )
    assert issued["client_snapshot"]["code"] == "MGR"
    assert (issued["sent_at"], issued["total"]) == (None, "60.00")
    twice = admin.post(f"{INVOICES}/{fresh['id']}/issue", json={})
    assert problem(twice) == (409, "invoices.already_issued")
    undo = admin.post(f"{INVOICES}/{fresh['id']}/void", json={"note": "x"})
    assert problem(undo) == (409, "invoices.not_a_draft")
    return issued


def send(world: World, issued: dict[str, Any], per_order: dict[str, Any]) -> None:
    admin = world.acting("admin")
    unaddressed = admin.post(f"{INVOICES}/{per_order['id']}/mark-sent")
    assert problem(unaddressed) == (409, "invoices.no_billing_email")
    assert problem(world.acting("billing").post(f"{INVOICES}/{issued['id']}/mark-sent")) == DENIED
    admin = world.acting("admin")
    sent = admin.post(f"{INVOICES}/{issued['id']}/mark-sent").json()
    assert sent["sent_to"] == "ap@mgr.example"
    assert problem(admin.post(f"{INVOICES}/{issued['id']}/mark-sent")) == (
        409,
        "invoices.already_sent",
    )
    unsent = admin.get(INVOICES, params={"sent": False, "status": "issued"}).json()
    assert [row["id"] for row in unsent] == [per_order["id"]]
    assert to_bill(admin) == [("NTC", None, 1, "30.00")]
    after = admin.get(f"{INVOICES}/glance").json()
    assert (after["unbilled_orders"], after["invoices"], after["billed"], after["owed"]) == (
        1,
        2,
        "90.00",
        "90.00",
    )


def test_delivered_work_is_drafted_issued_and_sent(world: World) -> None:
    work = deliver_work(world)
    made, single = draft_both(world, work)
    reopen_and_redeliver(world, work, made)
    issued = issue_month(world, work)
    per_order = issue(world.acting("admin"), single)
    assert per_order["number"] == f"INV-{datetime.now(ZONE).date().year}-0002"
    send(world, issued, per_order)
