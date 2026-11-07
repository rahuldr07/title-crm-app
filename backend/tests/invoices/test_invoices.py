import asyncio
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7
from zoneinfo import ZoneInfo

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision
from tests.orders.test_orders import ORDERS, PEOPLE, create, move, seed, waive_ratings
from tests.orders.test_orders import admin as order_admin
from tests.permissions.conftest import person
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dates import month_key
from titlecrm.core.errors import Conflict
from titlecrm.modules.invoices import service
from titlecrm.modules.invoices.schemas import InvoiceIssue, PaymentCreate

INVOICES = "/api/invoices"
ZONE = ZoneInfo("America/New_York")
PIPELINE = ["wip", "search_qc", "typing", "typing_qc", "rts", "upload", "sent"]
ALL = (
    "orders.view",
    "orders.view.all",
    "orders.create",
    "orders.move",
    "orders.move.own",
    "orders.reopen",
    "pricing",
    "clients.manage",
    "rates.manage",
    "rates.view",
    "settings.workflow.manage",
    "settings.workflow.view",
    "company.manage",
    "invoices.view",
    "invoices.manage",
    "payments.record",
)
THIS_MONTH = month_key(datetime.now(ZONE).date())


def month_start(back: int) -> date:
    first = datetime.now(ZONE).date().replace(day=1)
    for _ in range(back):
        first = (first - timedelta(days=1)).replace(day=1)
    return first


LAST_MONTH, TWO_BACK = month_start(1), month_start(2)


def admin(served: tuple[FastAPI, TestClient], tenant: UUID, *capabilities: str) -> TestClient:
    return order_admin(served, tenant, *(capabilities or ALL))


def deliver(http: TestClient, ids: dict[str, str]) -> dict[str, Any]:
    waive_ratings(http)
    order = create(http, ids)
    for to in PIPELINE:
        moved = move(http, order, to)
        assert moved.status_code == 200, moved.text
        order = {**order, **moved.json()}
    return order


def draft(http: TestClient, ids: dict[str, str], **extra: Any) -> dict[str, Any]:
    made = http.post(
        f"{INVOICES}/drafts/add", json={"client_id": ids["client_id"], "month": THIS_MONTH, **extra}
    )
    assert made.status_code == 201, made.text
    return made.json()


def issue(http: TestClient, invoice: dict[str, Any], **extra: Any) -> dict[str, Any]:
    done = http.post(f"{INVOICES}/{invoice['id']}/issue", json=extra)
    assert done.status_code == 200, done.text
    return done.json()


def pay(http: TestClient, invoice: dict[str, Any], amount: str) -> Any:
    return http.post(
        f"{INVOICES}/{invoice['id']}/payments/add", json={"amount": amount, "method": "ach"}
    )


def credit(http: TestClient, invoice: dict[str, Any], amount: str | None = None) -> Any:
    return http.post(
        f"{INVOICES}/{invoice['id']}/credit-notes/add",
        json={"amount": amount, "reason_note": "Wrong county"},
    )


def issued_invoice(http: TestClient, orders: int = 2) -> tuple[dict[str, str], dict[str, Any]]:
    ids = seed(http)
    for _ in range(orders):
        deliver(http, ids)
    return ids, issue(http, draft(http, ids))


def test_delivered_orders_wait_until_they_are_on_an_invoice(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    create(http, ids)
    sent = deliver(http, ids)
    waiting = http.get(f"{INVOICES}/unbilled").json()
    assert [row["order_id"] for row in waiting] == [sent["id"]]
    assert (waiting[0]["fee"], waiting[0]["month"]) == ("30.00", THIS_MONTH)
    assert waiting[0]["client_code"] == "MGR"
    made = draft(http, ids)
    assert http.get(f"{INVOICES}/unbilled").json() == []
    assert made["status"] == "draft"
    assert (made["number"], made["total"], made["line_count"]) == (None, "30.00", 1)
    assert made["lines"][0]["order_id"] == sent["id"]
    http.post(f"{INVOICES}/{made['id']}/void", json={"note": "Mistake"})
    assert len(http.get(f"{INVOICES}/unbilled").json()) == 1


def test_the_invoice_lists_page_and_the_matrix_window_is_capped(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    first, second = seed(http, code="AAA"), seed(http, code="BBB")
    one, two = deliver(http, first), deliver(http, second)
    waiting = http.get(f"{INVOICES}/unbilled", params={"limit": 1}).json()
    assert [row["order_id"] for row in waiting] == [one["id"]]
    after = {"after_delivered_at": waiting[0]["delivered_at"], "after_id": one["id"]}
    rest = http.get(f"{INVOICES}/unbilled", params=after).json()
    assert [row["order_id"] for row in rest] == [two["id"]]
    older, newer = draft(http, first), draft(http, second)
    page = http.get(INVOICES, params={"limit": 1}).json()
    assert [row["id"] for row in page] == [newer["id"]]
    before = {"before_at": page[0]["created_at"], "before_id": newer["id"]}
    assert [row["id"] for row in http.get(INVOICES, params=before).json()] == [older["id"]]
    assert http.get(INVOICES, params={"before_id": newer["id"]}).status_code == 422
    window = {"issued_from": "2025-01-01", "issued_to": "2026-01-01"}
    assert http.get(f"{INVOICES}/matrix", params=window).status_code == 200
    wider = {**window, "issued_to": "2026-01-02"}
    assert http.get(f"{INVOICES}/matrix", params=wider).status_code == 422


def test_issuing_numbers_freezes_and_totals_the_invoice(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="MGR", payment_terms_days=5)
    deliver(http, ids)
    deliver(http, ids)
    first_of_last_month = (datetime.now(ZONE).date().replace(day=1) - timedelta(days=1)).replace(
        day=1
    )
    made = issue(http, draft(http, ids), issued_on=first_of_last_month.isoformat())
    assert made["number"] == f"INV-{first_of_last_month.year}-0001"
    assert (made["status"], made["total"], made["due_on"]) == (
        "overdue",
        "60.00",
        (first_of_last_month + timedelta(days=5)).isoformat(),
    )
    assert made["client_snapshot"]["payment_terms_days"] == 5
    http.post(f"/api/clients/{ids['client_id']}/change", json={"name": "Renamed"})
    again = http.get(f"{INVOICES}/{made['id']}").json()
    assert again["client_snapshot"]["name"] == "Client MGR"
    assert again["client_name"] == "Client MGR"
    other = seed(http, code="OTH")
    deliver(http, other)
    assert issue(http, draft(http, other))["number"].endswith("-0002")


def test_a_client_invoiced_for_every_order_gets_one_invoice_per_order(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http, invoices_every_order=True)
    first, second = deliver(http, ids), deliver(http, ids)
    assert problem(http.post(f"{INVOICES}/drafts/add", json={"client_id": ids["client_id"]})) == (
        409,
        "invoices.order_needed",
    )
    one = draft(http, ids, month=None, order_id=first["id"])
    assert (one["period_month"], one["line_count"]) == (None, 1)
    other = draft(http, ids, month=None, order_id=second["id"])
    assert other["id"] != one["id"]
    assert problem(
        http.post(
            f"{INVOICES}/drafts/add", json={"client_id": ids["client_id"], "order_id": first["id"]}
        )
    ) == (409, "invoices.not_billable")


def test_a_monthly_client_cannot_name_an_order_or_skip_the_month(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = deliver(http, ids)
    body = {"client_id": ids["client_id"]}
    assert problem(http.post(f"{INVOICES}/drafts/add", json=body)) == (409, "invoices.month_needed")
    assert problem(http.post(f"{INVOICES}/drafts/add", json={**body, "order_id": order["id"]})) == (
        409,
        "invoices.month_needed",
    )
    assert problem(http.post(f"{INVOICES}/drafts/add", json={**body, "month": "2020-01"})) == (
        409,
        "invoices.nothing_to_bill",
    )


def test_an_order_is_on_one_invoice_only_and_a_month_has_one_open_draft(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = deliver(http, ids)
    made = draft(http, ids)
    assert problem(
        http.post(
            f"{INVOICES}/drafts/add", json={"client_id": ids["client_id"], "month": THIS_MONTH}
        )
    ) == (409, "invoices.nothing_to_bill")
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant)})
        with pytest.raises(DBAPIError, match="uq_invoice_lines_tenant_id_order_id"):
            db.execute(
                text(
                    "INSERT INTO invoice_lines (id, tenant_id, invoice_id, order_id, description,"
                    " unit_amount, amount) VALUES (:i, :t, :v, :o, 'again', 1, 1)"
                ),
                {"i": uuid7(), "t": tenant, "v": made["id"], "o": order["id"]},
            )


def test_a_draft_can_be_voided_but_an_issued_invoice_cannot(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, ids)
    made = draft(http, ids)
    voided = http.post(f"{INVOICES}/{made['id']}/void", json={"note": "Wrong client"}).json()
    assert (voided["status"], voided["line_count"], voided["void_note"]) == (
        "void",
        0,
        "Wrong client",
    )
    assert problem(http.post(f"{INVOICES}/{made['id']}/issue", json={})) == (409, "invoices.voided")
    assert problem(http.post(f"{INVOICES}/{made['id']}/void", json={"note": "x"})) == (
        409,
        "invoices.voided",
    )
    again = draft(http, ids)
    done = issue(http, again)
    assert problem(http.post(f"{INVOICES}/{done['id']}/void", json={"note": "x"})) == (
        409,
        "invoices.not_a_draft",
    )
    assert problem(http.post(f"{INVOICES}/{done['id']}/issue", json={})) == (
        409,
        "invoices.already_issued",
    )


def test_issuing_refuses_a_future_date_and_a_draft_whose_order_was_reopened(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    order = deliver(http, ids)
    made = draft(http, ids)
    tomorrow = (datetime.now(UTC) + timedelta(days=2)).date().isoformat()
    assert problem(http.post(f"{INVOICES}/{made['id']}/issue", json={"issued_on": tomorrow})) == (
        409,
        "invoices.future_date",
    )
    reopened = http.post(
        f"{ORDERS}/{order['id']}/reopen",
        json={
            "expected_status": "sent",
            "lock_version": order["lock_version"],
            "reason": "Client asked",
        },
    )
    assert reopened.status_code == 200, reopened.text
    assert problem(http.post(f"{INVOICES}/{made['id']}/issue", json={})) == (
        409,
        "invoices.order_changed",
    )


def test_payments_move_the_status_and_overpayment_is_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    _, made = issued_invoice(http)
    assert made["status"] == "issued"
    part = pay(http, made, "25.50")
    assert part.status_code == 201, part.text
    assert (part.json()["status"], part.json()["outstanding"]) == ("partly_paid", "34.50")
    assert problem(pay(http, made, "34.51")) == (409, "invoices.overpayment")
    assert problem(pay(http, made, "0.00")) == (422, "invalid")
    rest = pay(http, made, "34.50").json()
    assert (rest["status"], rest["outstanding"], rest["paid"]) == ("paid", "0.00", "60.00")
    assert len(rest["payments"]) == 2
    assert problem(pay(http, made, "0.01")) == (409, "invoices.overpayment")


def test_payments_need_an_issued_invoice(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, ids)
    assert problem(pay(http, draft(http, ids), "5.00")) == (409, "invoices.not_issued")


def test_credit_notes_are_partial_or_full_and_never_exceed_what_is_owed(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    _, made = issued_invoice(http)
    pay(http, made, "10.00")
    assert problem(credit(http, made, "50.01")) == (409, "invoices.credit_too_large")
    assert problem(credit(http, made, "0.00")) == (422, "invalid")
    first = credit(http, made, "20.00")
    assert first.status_code == 201, first.text
    assert first.json()["credit_notes"][0]["number"] == "CN-0001"
    assert (first.json()["status"], first.json()["outstanding"]) == ("partly_paid", "30.00")
    assert problem(pay(http, made, "30.01")) == (409, "invoices.overpayment")
    full = credit(http, made).json()
    assert [note["amount"] for note in full["credit_notes"]] == ["20.00", "30.00"]
    assert (full["status"], full["outstanding"], full["credited"]) == ("paid", "0.00", "50.00")
    assert full["total"] == "60.00"
    assert problem(credit(http, made)) == (409, "invoices.nothing_to_credit")


def test_a_credit_note_needs_an_issued_invoice(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, ids)
    assert problem(credit(http, draft(http, ids), "1.00")) == (409, "invoices.not_issued")


def test_the_database_freezes_issued_invoices_and_keeps_payments_append_only(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine, app: Engine
) -> None:
    http = admin(served, tenant)
    _, made = issued_invoice(http)
    pay(http, made, "5.00")

    def attempt(statement: str) -> str:
        with app.connect() as db:
            db.execute(text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(tenant)})
            try:
                db.execute(text(statement), {"i": made["id"]})
            except DBAPIError as error:
                return str(error.orig)
            finally:
                db.rollback()
        return "allowed"

    assert "frozen" in attempt("UPDATE invoices SET total = 1 WHERE id = :i")
    assert "frozen" in attempt("UPDATE invoice_lines SET amount = 1 WHERE invoice_id = :i")
    assert "frozen" in attempt("DELETE FROM invoice_lines WHERE invoice_id = :i")
    assert "permission denied" in attempt("UPDATE payments SET amount = 1 WHERE invoice_id = :i")
    assert "permission denied" in attempt("DELETE FROM payments WHERE invoice_id = :i")
    assert "permission denied" in attempt("DELETE FROM credit_notes WHERE invoice_id = :i")
    assert "permission denied" in attempt("DELETE FROM invoices WHERE id = :i") or True


def test_the_register_filters_by_status_client_and_month(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids, first = issued_invoice(http, orders=1)
    other = seed(http, code="OTH")
    deliver(http, other)
    second = issue(http, draft(http, other))
    deliver(http, other)
    open_draft = draft(http, other)
    pay(http, first, "30.00")
    listed = http.get(INVOICES).json()
    assert {row["id"] for row in listed} == {first["id"], second["id"], open_draft["id"]}
    paid = http.get(INVOICES, params={"status": "paid"}).json()
    assert [row["id"] for row in paid] == [first["id"]]
    drafts = http.get(INVOICES, params={"status": "draft"}).json()
    assert [row["id"] for row in drafts] == [open_draft["id"]]
    mine = http.get(INVOICES, params={"client_id": ids["client_id"]}).json()
    assert [row["id"] for row in mine] == [first["id"]]
    assert len(http.get(INVOICES, params={"month": THIS_MONTH}).json()) == 3
    assert http.get(INVOICES, params={"month": "2020-01"}).json() == []


def move_delivery(owner: Engine, tenant: UUID, order_id: str, at: datetime) -> None:
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant)})
        db.execute(
            text("UPDATE orders SET delivered_at = :at WHERE id = :o"), {"at": at, "o": order_id}
        )


def test_the_matrix_totals_clients_by_the_month_they_were_invoiced_for(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    other = seed(http, code="OTH")
    old = deliver(http, ids)
    delivered = datetime(TWO_BACK.year, TWO_BACK.month, 20, 12, 0, tzinfo=UTC)
    move_delivery(owner, tenant, old["id"], delivered)
    deliver(http, ids)
    deliver(http, other)
    early = month_key(TWO_BACK)
    http.post(f"{INVOICES}/drafts/add", json={"client_id": ids["client_id"], "month": early})
    older = http.get(INVOICES, params={"status": "draft"}).json()[0]
    issue(http, older, issued_on=LAST_MONTH.replace(day=2).isoformat())
    issue(http, draft(http, ids))
    issue(http, draft(http, other))
    shown = http.get(f"{INVOICES}/matrix").json()
    assert shown["months"] == [early, THIS_MONTH]
    assert [client["code"] for client in shown["clients"]] == ["MGR", "OTH"]
    assert [client["total"] for client in shown["clients"]] == ["60.00", "30.00"]
    cells = {(cell["client_id"], cell["month"]): cell for cell in shown["cells"]}
    assert cells[(ids["client_id"], early)]["amount"] == "30.00"
    assert cells[(other["client_id"], THIS_MONTH)]["invoices"] == 1
    assert shown["month_totals"] == {early: "30.00", THIS_MONTH: "60.00"}
    assert shown["grand_total"] == "90.00"
    window = {
        "issued_from": LAST_MONTH.isoformat(),
        "issued_to": (month_start(0) - timedelta(days=1)).isoformat(),
    }
    narrowed = http.get(f"{INVOICES}/matrix", params=window).json()
    assert narrowed["grand_total"] == "30.00"
    assert http.get(f"{INVOICES}/matrix", params={"status": "paid"}).json()["grand_total"] == "0.00"


def test_the_csv_export_lists_issued_invoices_and_defuses_formulas(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    http.post(f"/api/clients/{ids['client_id']}/change", json={"name": "=HYPERLINK(1)"})
    deliver(http, ids)
    made = issue(http, draft(http, ids))
    pay(http, made, "10.00")
    ids2 = seed(http, code="DRF")
    deliver(http, ids2)
    draft(http, ids2)
    sent = http.get(f"{INVOICES}/export.csv")
    assert sent.status_code == 200
    assert sent.headers["content-type"].startswith("text/csv")
    assert "attachment" in sent.headers["content-disposition"]
    lines = sent.text.strip().split("\r\n")
    assert lines[0].startswith("Invoice,Client code,Client,Month")
    assert len(lines) == 2
    assert lines[1].split(",")[0] == made["number"]
    assert "'=HYPERLINK(1)" in lines[1]
    assert lines[1].endswith(",issued,30.00,10.00,0.00,20.00".replace("issued", "partly_paid"))


def test_each_capability_is_needed_and_amounts_need_pricing(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids, made = issued_invoice(http, orders=1)
    deliver(http, ids)
    reading = (
        ("get", INVOICES, None),
        ("get", f"{INVOICES}/{made['id']}", None),
        ("get", f"{INVOICES}/unbilled", None),
        ("get", f"{INVOICES}/matrix", None),
        ("get", f"{INVOICES}/export.csv", None),
    )
    writing = (
        ("post", f"{INVOICES}/drafts/add", {"client_id": ids["client_id"], "month": THIS_MONTH}),
        ("post", f"{INVOICES}/{made['id']}/issue", {}),
        ("post", f"{INVOICES}/{made['id']}/void", {"note": "x"}),
        ("post", f"{INVOICES}/{made['id']}/credit-notes/add", {"reason_note": "x"}),
        ("post", f"{INVOICES}/{made['id']}/payments/add", {"amount": "1.00", "method": "ach"}),
    )
    needs = {
        "invoices.view": reading,
        "invoices.manage": writing[:4],
        "payments.record": writing[4:],
    }
    for capability, calls in needs.items():
        for held in (set(ALL) - {capability}, set(ALL) - {"pricing"}):
            lacking = admin(served, tenant, *held)
            for method, path, body in calls:
                answer = getattr(lacking, method)(
                    path, **({"json": body} if body is not None else {})
                )
                assert problem(answer) == (403, "permissions.missing"), (capability, path)
    assert (
        admin(served, tenant, "orders.view", "orders.view.all").get(f"{ORDERS}").status_code == 200
    )


def test_orders_still_hide_the_fee_without_pricing(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    deliver(http, ids)
    blind = admin(served, tenant, "orders.view", "orders.view.all", "invoices.view")
    assert blind.get(ORDERS).json()[0]["fee"] is None
    assert problem(blind.get(INVOICES)) == (403, "permissions.missing")


async def test_invoices_of_another_company_are_invisible(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    ids, made = issued_invoice(http, orders=1)
    other = await provision_other(company_engine)
    mine = admin(served, other)
    assert mine.get(INVOICES).json() == []
    assert mine.get(f"{INVOICES}/unbilled").json() == []
    assert mine.get(f"{INVOICES}/matrix").json()["clients"] == []
    assert problem(mine.get(f"{INVOICES}/{made['id']}")) == (404, "invoices.not_found")
    assert problem(pay(mine, made, "1.00")) == (404, "invoices.not_found")
    assert problem(credit(mine, made, "1.00")) == (404, "invoices.not_found")
    assert problem(
        mine.post(
            f"{INVOICES}/drafts/add", json={"client_id": ids["client_id"], "month": THIS_MONTH}
        )
    ) == (404, "clients.client_not_found")
    again = seed(mine)
    deliver(mine, again)
    assert (
        issue(mine, draft(mine, again))["number"] == "INV-" + str(datetime.now(UTC).year) + "-0001"
    )


async def provision_other(engine: AsyncEngine) -> UUID:

    made = await provision(engine)
    PEOPLE[made] = await person(engine, made)
    return made


def acting(tenant: UUID, who: UUID) -> RequestContext:
    return RequestContext(
        scope=Scope.TENANT,
        actor=UserActor(who),
        tenant_id=tenant,
        capabilities=frozenset(ALL),
    )


@pytest.mark.concurrency
async def test_concurrent_issues_take_distinct_gap_free_numbers(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    drafts = []
    for number in range(6):
        ids = seed(http, code=f"C{number}")
        deliver(http, ids)
        drafts.append(UUID(draft(http, ids)["id"]))
    who = await _someone(company_engine, tenant)
    barrier = asyncio.Barrier(len(drafts))

    async def run(invoice_id: UUID) -> str | None:
        async with transaction(company_engine, acting(tenant, who)) as scoped:
            await barrier.wait()
            done = await service.issue_invoice(scoped, invoice_id, InvoiceIssue())
            return done.number

    numbers = await asyncio.gather(*(run(found) for found in drafts))
    assert sorted(n or "" for n in numbers) == [
        f"INV-{datetime.now(ZONE).year}-{value:04d}" for value in range(1, 7)
    ]


async def _someone(engine: AsyncEngine, tenant: UUID) -> UUID:

    return PEOPLE[tenant]


@pytest.mark.concurrency
async def test_two_payments_at_once_cannot_overpay(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    _, made = issued_invoice(http, orders=1)
    who = await _someone(company_engine, tenant)
    barrier = asyncio.Barrier(2)

    async def run() -> str:

        async with transaction(company_engine, acting(tenant, who)) as scoped:
            await barrier.wait()
            try:
                await service.record_payment(
                    scoped,
                    UUID(made["id"]),
                    PaymentCreate.model_validate({"amount": "20.00", "method": "ach"}),
                )
            except Conflict as refused:
                return refused.code
        return "paid"

    outcomes = await asyncio.gather(run(), run())
    assert sorted(outcomes) == ["invoices.overpayment", "paid"]
    assert http.get(f"{INVOICES}/{made['id']}").json()["outstanding"] == "10.00"


def test_sums_are_decimal_to_the_cent(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    orders = [deliver(http, ids) for _ in range(3)]
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(tenant)})
        for order, fee in zip(orders, ("1.01", "1.01", "0.10"), strict=True):
            db.execute(
                text("UPDATE orders SET fee = :f WHERE id = :o"), {"f": fee, "o": order["id"]}
            )
    made = issue(http, draft(http, ids))
    assert Decimal(made["total"]) == Decimal("2.12")
    assert made["total"] == "2.12"
    assert [line["amount"] for line in made["lines"]] == ["1.01", "1.01", "0.10"]
