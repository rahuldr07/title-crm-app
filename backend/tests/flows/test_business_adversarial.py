import asyncio
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision
from tests.flows.business import World, crew_fixture, world_fixture
from tests.invoices.test_invoices import (
    INVOICES,
    LAST_MONTH,
    THIS_MONTH,
    ZONE,
    deliver,
    draft,
    issue,
    month_start,
    move_delivery,
)
from tests.orders.test_orders import seed
from tests.permissions.conftest import held, join_role, person
from titlecrm.core.catalogue import TEMPLATES, capabilities_from
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dates import month_key
from titlecrm.core.dependencies import Identity
from titlecrm.core.errors import Problem
from titlecrm.modules.clients import service as clients
from titlecrm.modules.clients.schemas import ClientCreate, ClientUpdate
from titlecrm.modules.invoices import queries, service
from titlecrm.modules.invoices.schemas import (
    CreditNoteCreate,
    DraftCreate,
    GlanceFilter,
    InvoiceIssue,
    InvoicePage,
    PaymentCreate,
    StatementFilter,
)
from titlecrm.modules.leads import service as leads
from titlecrm.modules.leads.schemas import ContactIn, LeadWin
from titlecrm.modules.permissions.models import BuiltinRole

__all__ = ["crew_fixture", "world_fixture"]

LEADS = "/api/leads"
CLIENTS = "/api/clients"
HONOLULU = ZoneInfo("Pacific/Honolulu")
KOLKATA = ZoneInfo("Asia/Kolkata")
ACH = {"method": "ach"}

type Step[T] = Callable[[RequestContext], Awaitable[T]]


def lead_form(name: str, **extra: Any) -> dict[str, Any]:
    return {
        "company_name": name,
        "first_note": "Inbound call",
        "contacts": [{"full_name": "Jo Main", "email": "jo@main.example", "phone": "+1 555 0100"}],
        **extra,
    }


def add_lead(http: TestClient, name: str, **extra: Any) -> dict[str, Any]:
    made = http.post(f"{LEADS}/add", json=lead_form(name, **extra))
    assert made.status_code == 201, made.text
    return made.json()


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return datetime.combine(day, time(hour, minute), ZONE)


def ny_today() -> date:
    return datetime.now(ZONE).date()


def acting(world: World, who: str, now: datetime | None = None) -> RequestContext:
    chosen = world.people[who]
    return RequestContext(
        scope=Scope.TENANT,
        actor=chosen.actor,
        tenant_id=world.tenant,
        capabilities=chosen.capabilities,
        now=now or datetime.now(UTC),
    )


async def run[T](engine: AsyncEngine, ctx: RequestContext, step: Step[T]) -> T:
    async with transaction(engine, ctx) as scoped:
        return await step(scoped)


async def read[T](engine: AsyncEngine, ctx: RequestContext, step: Step[T]) -> T:
    async with transaction(engine, ctx, read_only=True) as scoped:
        return await step(scoped)


async def refusal(engine: AsyncEngine, ctx: RequestContext, step: Step[Any]) -> tuple[str, str]:
    try:
        await run(engine, ctx, step)
    except Problem as refused:
        return refused.code, refused.detail
    return "done", ""


def month_of(http: TestClient, order: dict[str, Any]) -> str:
    waiting = http.get(f"{INVOICES}/unbilled").json()
    return next(row["month"] for row in waiting if row["order_id"] == order["id"])


async def stranger(engine: AsyncEngine) -> Identity:
    other = await provision(engine)
    account = await person(engine, other)
    await join_role(engine, other, account, BuiltinRole.ADMIN)
    return Identity(other, UserActor(account), await held(engine, other, account))


async def test_a_second_company_cannot_see_or_touch_the_first_companys_business(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "MGR", billing_email="ap@mgr.example", deal_value="900.00")
    deliver(admin, ids)
    made = issue(admin, draft(admin, ids))
    deliver(admin, ids)
    card = admin.get("/api/rate-cards", params={"client_id": ids["client_id"]}).json()[0]
    prospect = add_lead(admin, "Keystone Abstract", expected_value="5000.00")
    world.people["outsider"] = await stranger(company_engine)
    them = world.acting("outsider")

    assert them.get(f"{INVOICES}/to-bill").json() == []
    glance = them.get(f"{INVOICES}/glance", params={"client_id": ids["client_id"]}).json()
    assert (glance["invoices"], glance["billed"], glance["unbilled_orders"]) == (0, "0.00", 0)
    ageing = them.get(f"{INVOICES}/ageing").json()
    assert (ageing["rows"], ageing["totals"]["total"]) == ([], "0.00")
    assert them.get(f"{INVOICES}/summary", params={"by": "client"}).json()["rows"] == []
    assert them.get(f"{INVOICES}/export.csv").text.count("\r\n") == 1
    statement = them.get(f"{INVOICES}/statement", params={"client_id": ids["client_id"]})
    assert problem(statement) == (404, "clients.client_not_found")
    invoice = f"{INVOICES}/{made['id']}"
    for path, body in ((f"{invoice}/mark-sent", None), (f"{invoice}/void", {"note": "x"})):
        assert problem(them.post(path, json=body)) == (404, "invoices.not_found"), path
    month = {"client_id": ids["client_id"], "month": THIS_MONTH}
    assert problem(them.post(f"{INVOICES}/drafts/add", json=month)) == (
        404,
        "clients.client_not_found",
    )

    client = f"{CLIENTS}/{ids['client_id']}"
    assert problem(them.get(client)) == (404, "clients.client_not_found")
    for path, body in (
        (f"{client}/change", {"name": "Hijacked"}),
        (f"{client}/remove", None),
        (f"{client}/deactivate", None),
    ):
        assert problem(them.post(path, json=body)) == (404, "clients.client_not_found"), path
    rate = f"/api/rate-cards/{card['id']}"
    assert problem(them.post(f"{rate}/change", json={"amount": "1.00"})) == (
        404,
        "clients.rate_not_found",
    )
    assert problem(them.post(f"{rate}/remove")) == (404, "clients.rate_not_found")

    url = f"{LEADS}/{prospect['id']}"
    assert problem(them.get(url)) == (404, "leads.not_found")
    for path, body in (
        (f"{url}/win", {"client_code": "STOLE"}),
        (f"{url}/lose", {"reason": "x"}),
        (f"{url}/change", {"flagged": True}),
        (f"{url}/activities/add", {"summary": "x"}),
    ):
        assert problem(them.post(path, json=body)) == (404, "leads.not_found"), path
    for name in ("Keystone Abstract", "Client MGR"):
        warned = them.get(f"{LEADS}/duplicates", params={"company_name": name}).json()
        assert warned == {"leads": [], "clients": []}, name
    assert (
        them.get(f"{LEADS}/duplicates", params={"email": "jo@main.example"}).json()["leads"] == []
    )
    assert {row["count"] for row in them.get(f"{LEADS}/pipeline").json()} == {0}
    assert them.get(f"{LEADS}/export.csv").text.count("\r\n") == 1
    assert them.post(f"{CLIENTS}/add", json={"code": "MGR", "name": "Their MGR"}).status_code == 201

    admin = world.acting("admin")
    assert [row["name"] for row in admin.get(CLIENTS).json()] == ["Client MGR"]
    kept = admin.get(invoice).json()
    assert (kept["sent_at"], kept["voided_at"], kept["total"]) == (None, None, "30.00")
    assert admin.get(url).json()["status"] == "new"


def test_delivery_months_follow_each_clients_zone_not_utc_or_the_staff_zone(
    world: World, owner: Engine
) -> None:
    admin = world.acting("admin")
    east = seed(admin, "EAST")
    west = seed(admin, "WEST", timezone="Pacific/Honolulu")
    first = month_start(0)
    just_after = at(first, 0, 30)
    just_before = at(first - timedelta(days=1), 23, 30)
    last = month_key(LAST_MONTH)
    assert month_key(just_after.astimezone(HONOLULU).date()) == last
    assert month_key(just_before.astimezone(KOLKATA).date()) == THIS_MONTH
    assert month_key(just_before.astimezone(UTC).date()) == THIS_MONTH
    late, early, island = deliver(admin, east), deliver(admin, east), deliver(admin, west)
    for order, instant in ((late, just_before), (early, just_after), (island, just_after)):
        move_delivery(owner, world.tenant, order["id"], instant)

    rows = [
        (row["client_code"], row["month"], row["orders"], row["amount"])
        for row in admin.get(f"{INVOICES}/to-bill").json()
    ]
    assert rows == [
        ("EAST", last, 1, "30.00"),
        ("EAST", THIS_MONTH, 1, "30.00"),
        ("WEST", last, 1, "30.00"),
    ]
    assert [month_of(admin, order) for order in (late, early, island)] == [last, THIS_MONTH, last]
    wrong = admin.post(
        f"{INVOICES}/drafts/add", json={"client_id": west["client_id"], "month": THIS_MONTH}
    )
    assert problem(wrong) == (409, "invoices.nothing_to_bill")
    drafted = [
        draft(admin, west, month=last),
        draft(admin, east, month=last),
        draft(admin, east, month=THIS_MONTH),
    ]
    assert [[line["order_id"] for line in made["lines"]] for made in drafted] == [
        [island["id"]],
        [late["id"]],
        [early["id"]],
    ]
    assert admin.get(f"{INVOICES}/to-bill").json() == []


async def test_issue_payment_and_sending_take_the_day_in_the_clients_zone(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    east = seed(admin, "EAST", billing_email="ap@east.example")
    west = seed(admin, "WEST", timezone="Pacific/Honolulu", billing_email="ap@west.example")
    one, two = deliver(admin, east), deliver(admin, west)
    east_draft = UUID(draft(admin, east, month=month_of(admin, one))["id"])
    west_draft = UUID(draft(admin, west, month=month_of(admin, two))["id"])
    today = ny_today()
    yesterday = today - timedelta(days=1)
    small_hours = at(today, 1)
    assert small_hours.astimezone(HONOLULU).date() == yesterday
    assert small_hours.astimezone(KOLKATA).date() == today
    ctx = acting(world, "admin", small_hours)

    eastern = await run(
        company_engine, ctx, lambda c: service.issue_invoice(c, east_draft, InvoiceIssue())
    )
    assert (eastern.issued_on, eastern.due_on) == (today, today + timedelta(days=30))
    ahead = InvoiceIssue.model_validate({"issued_on": today.isoformat()})
    assert (
        await refusal(company_engine, ctx, lambda c: service.issue_invoice(c, west_draft, ahead))
    )[0] == "invoices.future_date"
    western = await run(
        company_engine, ctx, lambda c: service.issue_invoice(c, west_draft, InvoiceIssue())
    )
    assert (western.issued_on, western.due_on) == (yesterday, yesterday + timedelta(days=30))
    assert western.number == f"INV-{yesterday.year}-0002"

    early = PaymentCreate.model_validate(
        {"amount": "5.00", "received_on": today.isoformat(), **ACH}
    )
    assert (
        await refusal(company_engine, ctx, lambda c: service.record_payment(c, west_draft, early))
    )[0] == "invoices.future_date"
    paid = PaymentCreate.model_validate({"amount": "5.00", **ACH})
    after = await run(company_engine, ctx, lambda c: service.record_payment(c, west_draft, paid))
    assert after.payments[0].received_on == yesterday
    note = CreditNoteCreate.model_validate({"amount": "1.00", "reason_note": "Late"})
    noted = await run(
        company_engine, ctx, lambda c: service.create_credit_note(c, west_draft, note)
    )
    assert noted.credit_notes[0].issued_on == yesterday

    await run(company_engine, ctx, lambda c: service.mark_sent(c, west_draft))
    code, detail = await refusal(company_engine, ctx, lambda c: service.mark_sent(c, west_draft))
    assert (code, detail) == (
        "invoices.already_sent",
        f"{western.number} was already sent on {yesterday.isoformat()}.",
    )
    shown = await read(
        company_engine,
        ctx,
        lambda c: queries.statement(c, StatementFilter(client_id=UUID(west["client_id"]))),
    )
    assert (shown.today, [line.on for line in shown.lines]) == (yesterday, [yesterday] * 3)


async def test_overdue_and_ageing_turn_at_midnight_in_each_clients_zone(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    east = seed(admin, "EAST", payment_terms_days=0)
    west = seed(admin, "WEST", payment_terms_days=0, timezone="Pacific/Honolulu")
    one, two = deliver(admin, east), deliver(admin, west)
    drafts = [
        UUID(draft(admin, east, month=month_of(admin, one))["id"]),
        UUID(draft(admin, west, month=month_of(admin, two))["id"]),
    ]
    today = ny_today()
    noon = acting(world, "admin", at(today, 12))
    for found in drafts:
        issued = await run(
            company_engine, noon, lambda c, i=found: service.issue_invoice(c, i, InvoiceIssue())
        )
        assert issued.due_on == today

    async def standing(now: datetime) -> dict[str, str]:
        ctx = acting(world, "admin", now)
        ageing = await read(company_engine, ctx, queries.ageing)
        return {
            row.client_code: next(
                bucket
                for bucket in ("not_yet_due", "days_1_30", "days_31_60", "days_61_90", "over_90")
                if getattr(row, bucket) > 0
            )
            for row in ageing.rows
        }

    edge = at(today + timedelta(days=1), 1)
    assert edge.astimezone(HONOLULU).date() == today
    assert await standing(at(today, 23, 59)) == {"EAST": "not_yet_due", "WEST": "not_yet_due"}
    assert await standing(edge) == {"EAST": "days_1_30", "WEST": "not_yet_due"}
    for days, bucket in (
        (1, "days_1_30"),
        (30, "days_1_30"),
        (31, "days_31_60"),
        (60, "days_31_60"),
        (61, "days_61_90"),
        (90, "days_61_90"),
        (91, "over_90"),
    ):
        expected = {"EAST": bucket, "WEST": bucket}
        assert await standing(at(today + timedelta(days=days), 12)) == expected, days

    ctx = acting(world, "admin", edge)
    late = await read(
        company_engine, ctx, lambda c: queries.invoices(c, InvoicePage(status="overdue"))
    )
    assert [row.client_code for row in late] == ["EAST"]
    figures = await read(company_engine, ctx, lambda c: queries.glance(c, GlanceFilter()))
    assert (str(figures.overdue), figures.overdue_invoices) == ("30.00", 1)
    for ids, overdue, days in ((east, "30.00", 1), (west, "0.00", 0)):
        wanted = StatementFilter(client_id=UUID(ids["client_id"]))
        shown = await read(company_engine, ctx, lambda c, w=wanted: queries.statement(c, w))
        assert (str(shown.overdue), shown.open[0].days_late) == (overdue, days)


def test_cents_add_up_exactly_through_part_payments_credits_and_the_statement(
    world: World, owner: Engine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "CENT")
    orders = [deliver(admin, ids) for _ in range(3)]
    with owner.begin() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, true)"), {"t": str(world.tenant)})
        for order, fee in zip(orders, ("0.01", "33.33", "66.67"), strict=True):
            db.execute(
                text("UPDATE orders SET fee = :f WHERE id = :o"), {"f": fee, "o": order["id"]}
            )
    made = issue(admin, draft(admin, ids))
    assert made["total"] == "100.01"
    url = f"{INVOICES}/{made['id']}"
    for amount in ("10.001", "1e2", 10.5, "-1.00", "0.00", " 1.00", "0.001", "1000000000000.00"):
        answer = admin.post(f"{url}/payments/add", json={"amount": amount, **ACH})
        assert answer.status_code == 422, amount
    for amount in ("33.33", "0.01"):
        assert admin.post(f"{url}/payments/add", json={"amount": amount, **ACH}).status_code == 201
    credited = admin.post(f"{url}/credit-notes/add", json={"amount": "0.34", "reason_note": "Fee"})
    assert credited.json()["outstanding"] == "66.33"
    over = admin.post(f"{url}/payments/add", json={"amount": "66.34", **ACH})
    assert problem(over) == (409, "invoices.overpayment")
    done = admin.post(f"{url}/payments/add", json={"amount": "66.33", **ACH}).json()
    assert (done["status"], done["paid"], done["credited"], done["outstanding"]) == (
        "paid",
        "99.67",
        "0.34",
        "0.00",
    )
    shown = admin.get(f"{INVOICES}/statement", params={"client_id": ids["client_id"]}).json()
    assert [line["running"] for line in shown["lines"]] == [
        "100.01",
        "66.68",
        "66.67",
        "0.34",
        "0.00",
    ]
    assert (shown["owed"], shown["overdue"], shown["open"]) == ("0.00", "0.00", [])
    glance = admin.get(f"{INVOICES}/glance", params={"client_id": ids["client_id"]}).json()
    assert (glance["billed"], glance["paid"], glance["credited"], glance["owed"]) == (
        "100.01",
        "99.67",
        "0.34",
        "0.00",
    )


def test_a_won_lead_of_any_value_the_lead_takes_becomes_a_client(world: World) -> None:
    admin = world.acting("admin")
    largest = "999999999999.99"
    prospect = add_lead(admin, "Big Ticket Title", expected_value=largest)
    won = admin.post(f"{LEADS}/{prospect['id']}/win", json={"client_code": "BIG"})
    assert won.status_code == 200, won.text
    client = f"{CLIENTS}/{won.json()['client_id']}"
    shown = admin.get(client).json()
    assert (shown["deal_value"], shown["phone"], shown["billing_email"]) == (
        largest,
        "+1 555 0100",
        "jo@main.example",
    )
    for value, status in (("100000000000.00", 200), ("-1.00", 422), ("1000000000000.00", 422)):
        changed = admin.post(f"{client}/change", json={"deal_value": value})
        assert changed.status_code == status, value


def test_each_step_run_twice_is_refused_or_changes_nothing(world: World) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "TWICE", billing_email="ap@twice.example")
    deliver(admin, ids)
    first = draft(admin, ids)
    url = f"{INVOICES}/{first['id']}"
    assert problem(admin.post(f"{url}/mark-sent")) == (409, "invoices.not_issued")
    assert admin.post(f"{url}/void", json={"note": "Wrong month"}).status_code == 200
    assert problem(admin.post(f"{url}/void", json={"note": "Again"})) == (409, "invoices.voided")
    assert problem(admin.post(f"{url}/issue", json={})) == (409, "invoices.voided")
    assert problem(admin.post(f"{url}/mark-sent")) == (409, "invoices.not_issued")
    paying = admin.post(f"{url}/payments/add", json={"amount": "1.00", **ACH})
    assert problem(paying) == (409, "invoices.not_issued")
    assert admin.get(url).json()["void_note"] == "Wrong month"
    issued = issue(admin, draft(admin, ids))
    sent = admin.post(f"{INVOICES}/{issued['id']}/mark-sent").json()
    again = admin.post(f"{INVOICES}/{issued['id']}/mark-sent")
    assert problem(again) == (409, "invoices.already_sent")
    assert admin.get(f"{INVOICES}/{issued['id']}").json()["sent_at"] == sent["sent_at"]
    spare = admin.post(f"{CLIENTS}/add", json={"code": "SPARE", "name": "Typo"}).json()
    assert admin.post(f"{CLIENTS}/{spare['id']}/remove").status_code == 204
    gone = admin.post(f"{CLIENTS}/{spare['id']}/remove")
    assert problem(gone) == (404, "clients.client_not_found")
    lost = add_lead(admin, "Twice Lost Abstract")
    for reason in ("Too small", "Went elsewhere"):
        done = admin.post(f"{LEADS}/{lost['id']}/lose", json={"reason": reason})
        assert done.json()["lost_reason"] == reason


def test_an_issued_and_sent_invoice_keeps_its_terms_price_and_address(
    world: World, app: Engine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "KEEP", payment_terms_days=15, billing_email="ap@keep.example")
    deliver(admin, ids)
    made = issue(admin, draft(admin, ids))
    url = f"{INVOICES}/{made['id']}"
    assert admin.post(f"{url}/mark-sent").status_code == 200
    before = admin.get(url).json()
    client = f"{CLIENTS}/{ids['client_id']}"
    changed = admin.post(
        f"{client}/change",
        json={
            "name": "Renamed",
            "payment_terms_days": 60,
            "timezone": "America/Los_Angeles",
            "billing_email": "new@keep.example",
            "invoices_every_order": True,
        },
    )
    assert changed.status_code == 200, changed.text
    card = admin.get("/api/rate-cards", params={"client_id": ids["client_id"]}).json()[0]
    assert (
        admin.post(f"/api/rate-cards/{card['id']}/change", json={"amount": "99.00"}).status_code
        == 200
    )
    after = admin.get(url).json()
    frozen = ("number", "issued_on", "due_on", "total", "lines", "client_snapshot", "sent_to")
    assert {key: after[key] for key in frozen} == {key: before[key] for key in frozen}
    assert (after["client_name"], after["sent_to"]) == ("Client KEEP", "ap@keep.example")

    def attempt(statement: str) -> str:
        with app.connect() as db:
            db.execute(
                text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(world.tenant)}
            )
            try:
                db.execute(text(statement), {"i": made["id"]})
            except DBAPIError as error:
                return str(error.orig)
            finally:
                db.rollback()
        return "allowed"

    for statement in (
        "UPDATE invoices SET total = total + 1 WHERE id = :i",
        "UPDATE invoices SET due_on = due_on + 1 WHERE id = :i",
        "UPDATE invoices SET client_snapshot = '{}' WHERE id = :i",
        "UPDATE invoices SET sent_at = NULL, sent_to = NULL WHERE id = :i",
        "UPDATE invoices SET sent_at = sent_at + interval '1 day' WHERE id = :i",
        "UPDATE invoices SET sent_to = 'other@keep.example' WHERE id = :i",
        "UPDATE invoices SET sent_by_id = NULL WHERE id = :i",
    ):
        assert "frozen" in attempt(statement), statement


async def test_the_accounts_template_and_the_legacy_keys_both_run_billing(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "TMPL", billing_email="ap@tmpl.example")
    deliver(admin, ids)
    deliver(admin, ids)
    actor = world.people["billing"].actor
    accounts = TEMPLATES["accounts"].grants
    world.people["accounts"] = Identity(
        world.tenant, actor, capabilities_from(accounts), granted=accounts
    )
    legacy = ("invoices.view", "invoices.manage", "payments.record", "pricing")
    world.people["legacy"] = Identity(world.tenant, actor, frozenset(legacy))
    for who in ("accounts", "legacy"):
        http = world.acting(who)
        assert http.get(f"{INVOICES}/to-bill").status_code == 200, who
        made = draft(http, ids)
        issued = issue(http, made)
        assert http.post(f"{INVOICES}/{issued['id']}/mark-sent").status_code == 200, who
        paid = http.post(f"{INVOICES}/{issued['id']}/payments/add", json={"amount": "60.00", **ACH})
        assert paid.json()["status"] == "paid", who
        shown = http.get(f"{INVOICES}/statement", params={"client_id": ids["client_id"]})
        assert shown.status_code == 200, who
        admin = world.acting("admin")
        deliver(admin, ids)
        deliver(admin, ids)
    world.people["reader"] = Identity(world.tenant, actor, frozenset({"invoices.view", "pricing"}))
    reader = world.acting("reader")
    assert reader.get(f"{INVOICES}/ageing").status_code == 200
    month = {"client_id": ids["client_id"], "month": THIS_MONTH}
    assert problem(reader.post(f"{INVOICES}/drafts/add", json=month)) == (
        403,
        "permissions.missing",
    )


@pytest.mark.concurrency
async def test_two_people_sending_the_same_invoice_at_once_send_it_once(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "SEND", billing_email="ap@send.example")
    deliver(admin, ids)
    made = UUID(issue(admin, draft(admin, ids))["id"])
    barrier = asyncio.Barrier(2)

    async def send() -> str:
        try:
            async with transaction(company_engine, acting(world, "admin")) as scoped:
                await barrier.wait()
                await service.mark_sent(scoped, made)
        except Problem as refused:
            return refused.code
        return "sent"

    assert sorted(await asyncio.gather(send(), send())) == ["invoices.already_sent", "sent"]


@pytest.mark.concurrency
async def test_two_people_winning_the_same_lead_at_once_make_one_client(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    prospect = UUID(add_lead(admin, "Race Title Co")["id"])
    barrier = asyncio.Barrier(2)

    async def win(code: str) -> str:
        try:
            async with transaction(company_engine, acting(world, "admin")) as scoped:
                await barrier.wait()
                await leads.win_lead(scoped, prospect, LeadWin(client_code=code))
        except Problem as refused:
            return refused.code
        return "won"

    assert sorted(await asyncio.gather(win("RACEA"), win("RACEB"))) == ["leads.already_won", "won"]
    assert [row["code"] for row in admin.get(CLIENTS).json()] in (["RACEA"], ["RACEB"])


@pytest.mark.concurrency
async def test_two_drafts_for_the_same_month_at_once_leave_one(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "DUPE")
    deliver(admin, ids)
    deliver(admin, ids)
    body = DraftCreate(client_id=UUID(ids["client_id"]), month=THIS_MONTH)
    barrier = asyncio.Barrier(2)

    async def make() -> str:
        try:
            async with transaction(company_engine, acting(world, "admin")) as scoped:
                await barrier.wait()
                await service.create_draft(scoped, body)
        except Problem as refused:
            return refused.code
        return "drafted"

    assert sorted(await asyncio.gather(make(), make())) == ["drafted", "invoices.already_billed"]
    drafts = admin.get(INVOICES, params={"status": "draft"}).json()
    assert [(row["line_count"], row["total"]) for row in drafts] == [(2, "60.00")]


@pytest.mark.concurrency
async def test_a_payment_and_a_credit_note_at_once_cannot_settle_more_than_is_owed(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    ids = seed(admin, "RACE")
    deliver(admin, ids)
    made = UUID(issue(admin, draft(admin, ids))["id"])
    barrier = asyncio.Barrier(2)
    paid = PaymentCreate.model_validate({"amount": "20.00", **ACH})
    noted = CreditNoteCreate.model_validate({"amount": "20.00", "reason_note": "Discount"})

    async def settle(step: Step[Any]) -> str:
        try:
            async with transaction(company_engine, acting(world, "admin")) as scoped:
                await barrier.wait()
                await step(scoped)
        except Problem as refused:
            return refused.code
        return "done"

    outcomes = await asyncio.gather(
        settle(lambda c: service.record_payment(c, made, paid)),
        settle(lambda c: service.create_credit_note(c, made, noted)),
    )
    assert outcomes.count("done") == 1
    assert set(outcomes) - {"done"} <= {"invoices.overpayment", "invoices.credit_too_large"}
    assert admin.get(f"{INVOICES}/{made}").json()["outstanding"] == "10.00"


@pytest.mark.concurrency
async def test_two_people_removing_the_same_client_at_once_remove_it_once(
    world: World, company_engine: AsyncEngine
) -> None:
    admin = world.acting("admin")
    spare = UUID(admin.post(f"{CLIENTS}/add", json={"code": "GONE", "name": "Typo"}).json()["id"])
    barrier = asyncio.Barrier(2)

    async def remove() -> str:
        try:
            async with transaction(company_engine, acting(world, "admin")) as scoped:
                await barrier.wait()
                await clients.remove_client(scoped, spare)
        except Problem as refused:
            return refused.code
        return "removed"

    outcomes = await asyncio.gather(remove(), remove())
    assert sorted(outcomes) == ["clients.client_not_found", "removed"]
    assert admin.get(CLIENTS).json() == []


def test_search_and_duplicate_checks_take_wildcards_and_filler_words_literally(
    world: World,
) -> None:
    admin = world.acting("admin")
    add_lead(admin, "Acme Title")
    add_lead(admin, "100% Abstract_Co")

    def found(q: str) -> list[str]:
        answer = admin.get(LEADS, params={"q": q})
        assert answer.status_code == 200, (q, answer.text)
        return [row["company_name"] for row in answer.json()]

    assert found("0%") == ["100% Abstract_Co"]
    assert found("e_T") == []
    assert found("t_C") == ["100% Abstract_Co"]
    assert found("%%") == []
    assert found("\\\\") == []
    for name in ("The Title Company", "Ac", "LLC Inc"):
        warned = admin.get(f"{LEADS}/duplicates", params={"company_name": name})
        assert warned.json() == {"leads": [], "clients": []}, name
    shared = admin.get(f"{LEADS}/duplicates", params={"email": "JO@MAIN.EXAMPLE"}).json()
    assert sorted(row["company_name"] for row in shared["leads"]) == [
        "100% Abstract_Co",
        "Acme Title",
    ]


def test_an_email_the_contract_allows_is_one_the_server_takes(world: World) -> None:
    patterns = [
        ClientCreate.model_json_schema()["properties"]["billing_email"]["anyOf"][0]["pattern"],
        ClientUpdate.model_json_schema()["properties"]["billing_email"]["anyOf"][0]["pattern"],
        ContactIn.model_json_schema()["properties"]["email"]["anyOf"][0]["pattern"],
        LeadWin.model_json_schema()["properties"]["billing_email"]["anyOf"][0]["pattern"],
    ]
    admin = world.acting("admin")
    for odd in ("\x85", "\ufeff", "\xa0", "\x1c"):
        email = f"a{odd}b@c.example"
        assert [re.fullmatch(found, email, re.ASCII) for found in patterns] == [None] * 4
        made = admin.post(
            f"{CLIENTS}/add", json={"code": "ODD", "name": "Odd", "billing_email": email}
        )
        assert made.status_code == 422, repr(odd)
        contact = lead_form("Odd Abstract", contacts=[{"email": email}])
        assert admin.post(f"{LEADS}/add", json=contact).status_code == 422, repr(odd)
