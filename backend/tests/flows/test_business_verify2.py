import asyncio
from collections.abc import Iterable
from decimal import Decimal
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.flows.test_orders_adversarial import Step, attempt
from tests.invoices.test_billing import overdue_invoice
from tests.invoices.test_invoices import (
    ALL,
    INVOICES,
    acting,
    admin,
    deliver,
    draft,
    issue,
    pay,
    provision_other,
)
from tests.leads.test_leads import LEADS, lead_body
from tests.orders.test_orders import ORDERS, PEOPLE, create, seed, served, staff
from tests.permissions.conftest import company, person, resolved
from tests.permissions.test_resolver import custom_role
from titlecrm.core.catalogue import TEMPLATES
from titlecrm.core.context import UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.modules.invoices import service
from titlecrm.modules.permissions.models import RoleMember

__all__ = ["served", "staff"]

Served = tuple[FastAPI, TestClient]
BOARD = (*ALL, "dashboard.view", "orders.cancel")
REPORTS = ("badges.view", "dashboard.view", "orders.view")
BILLING_ZERO = {
    "unbilled_orders": 0,
    "unbilled_amount": "0.00",
    "clients_to_bill": 0,
    "owed": "0.00",
    "overdue": "0.00",
    "overdue_invoices": 0,
}
LATE = "2020-01-01"


def as_who(
    served: Served,
    tenant: UUID,
    account: UUID,
    capabilities: Iterable[str],
    granted: Any = None,
) -> TestClient:
    app, http = served
    who = Identity(tenant, UserActor(account), frozenset(capabilities), granted=granted)
    app.dependency_overrides[identity] = lambda: who
    return http


async def member_of(engine: AsyncEngine, tenant: UUID, grants: dict[str, str]) -> UUID:
    account = await person(engine, tenant)
    role = await custom_role(engine, tenant, grants)
    async with transaction(engine, company(tenant)) as ctx:
        ctx.db.add(RoleMember(tenant_id=tenant, role_id=role, account_id=account))
    return account


async def signed_in(
    served: Served, engine: AsyncEngine, tenant: UUID, account: UUID, *extra: str
) -> TestClient:
    found = await resolved(engine, tenant, account)
    return as_who(served, tenant, account, found.held | set(extra), found.grants)


def made(http: TestClient, name: str, **extra: Any) -> dict[str, Any]:
    answer = http.post(f"{LEADS}/add", json=lead_body(name, **extra))
    assert answer.status_code == 201, answer.text
    return answer.json()


def names(http: TestClient) -> list[str]:
    answer = http.get(LEADS)
    assert answer.status_code == 200, answer.text
    return sorted(row["company_name"] for row in answer.json())


def test_one_product_at_two_prices_stays_two_lines_that_add_up_to_the_total(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="TWO")
    deliver(http, ids)
    card = http.get("/api/rate-cards", params={"client_id": ids["client_id"]}).json()[0]
    changed = http.post(f"/api/rate-cards/{card['id']}/change", json={"amount": "45.50"})
    assert changed.status_code == 200, changed.text
    deliver(http, ids)
    deliver(http, ids)
    made_draft = draft(http, ids)
    grouped = [
        {
            "product_code": "PTWO",
            "product_name": "Product",
            "quantity": 1,
            "unit_amount": "30.00",
            "amount": "30.00",
        },
        {
            "product_code": "PTWO",
            "product_name": "Product",
            "quantity": 2,
            "unit_amount": "45.50",
            "amount": "91.00",
        },
    ]
    assert made_draft["by_product"] == grouped
    issued = issue(http, made_draft)
    assert sum(Decimal(g["amount"]) for g in issued["by_product"]) == Decimal(issued["total"])
    assert issued["total"] == "121.00"
    url = f"{INVOICES}/{issued['id']}"
    plain = admin(served, tenant, *(c for c in ALL if c != "pricing"))
    assert problem(plain.get(url)) == (403, "permissions.missing")
    assert admin(served, tenant).get(url).json()["by_product"] == grouped


async def test_lifetime_orders_follow_a_cancel_and_a_reopen_and_stay_inside_the_company(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant, *BOARD)
    ids = seed(http, code="LIFE")
    create(http, ids)
    gone = create(http, ids)
    glance = {"client_id": ids["client_id"]}

    def lifetime(client: TestClient, **params: Any) -> int:
        answer = client.get(f"{INVOICES}/glance", params=params)
        assert answer.status_code == 200, answer.text
        return answer.json()["lifetime_orders"]

    assert lifetime(http, **glance) == 2
    seen = {"expected_status": gone["status"], "lock_version": gone["lock_version"]}
    cancelled = http.post(f"{ORDERS}/{gone['id']}/cancel", json={**seen, "reason": "Duplicate"})
    assert cancelled.status_code == 200, cancelled.text
    assert lifetime(http, **glance) == 1
    back = {"expected_status": "canceled", "lock_version": cancelled.json()["lock_version"]}
    reopened = http.post(f"{ORDERS}/{gone['id']}/reopen", json={**back, "reason": "Sent again"})
    assert reopened.status_code == 200, reopened.text
    assert lifetime(http, **glance) == 2
    other = await provision_other(company_engine)
    them = admin(served, other, *BOARD)
    assert (lifetime(them), lifetime(them, **glance)) == (0, 0)


async def test_the_dashboard_billing_matches_the_glance_and_another_company_sees_none_of_it(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant, *BOARD)
    late = overdue_invoice(http, "LATE")
    assert pay(http, late, "10.00").status_code == 201
    fresh = seed(http, code="NEW")
    deliver(http, fresh)
    billing = http.get("/api/dashboard").json()["money"]["billing"]
    assert billing == {
        "unbilled_orders": 1,
        "unbilled_amount": "30.00",
        "clients_to_bill": 1,
        "owed": "50.00",
        "overdue": "50.00",
        "overdue_invoices": 1,
    }
    glance = http.get(f"{INVOICES}/glance").json()
    assert billing == {key: glance[key] for key in billing}
    plain = admin(served, tenant, *(c for c in BOARD if c != "pricing"))
    assert plain.get("/api/dashboard").json()["money"] is None
    assert "50.00" not in plain.get("/api/dashboard").text
    other = await provision_other(company_engine)
    them = admin(served, other, *BOARD)
    assert them.get("/api/dashboard").json()["money"]["billing"] == BILLING_ZERO


@pytest.mark.concurrency
async def test_two_people_marking_one_invoice_sent_at_once_send_it_once(
    served: Served, tenant: UUID, company_engine: AsyncEngine, app: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http, code="SND", billing_email="ap@snd.example")
    deliver(http, ids)
    made_invoice = issue(http, draft(http, ids))
    second = await person(company_engine, tenant)
    gate = asyncio.Barrier(2)

    def send() -> Step:
        return lambda ctx: service.mark_sent(ctx, UUID(made_invoice["id"]))

    outcomes = await asyncio.gather(
        attempt(company_engine, acting(tenant, PEOPLE[tenant]), gate, send()),
        attempt(company_engine, acting(tenant, second), gate, send()),
    )
    assert sorted(outcomes) == ["done", "invoices.already_sent"]
    sent = http.get(f"{INVOICES}/{made_invoice['id']}").json()
    assert sent["sent_to"] == "ap@snd.example"
    third = await person(company_engine, tenant)
    with app.connect() as db:
        db.execute(text("SELECT set_config('app.tenant_id', :t, false)"), {"t": str(tenant)})
        with pytest.raises(DBAPIError, match="frozen"):
            db.execute(
                text("UPDATE invoices SET sent_by_id = :s WHERE id = :i"),
                {"s": third, "i": made_invoice["id"]},
            )
        db.rollback()


async def test_the_sales_template_resolved_from_the_database_works_only_its_own_leads(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    sales = {key: scope.value for key, scope in TEMPLATES["sales"].grants.items()}
    rep_id = await member_of(company_engine, tenant, sales)
    boss_id = await person(company_engine, tenant)
    boss_keys = ("leads.view", "leads.manage", "clients.manage", "clients.view", "pricing")
    boss = as_who(served, tenant, boss_id, (*boss_keys, *REPORTS))
    theirs = made(boss, "Theirs Title", owner_id=str(boss_id), next_follow_up_on=LATE)
    made(boss, "Nobody Title", next_follow_up_on=LATE)
    given = made(boss, "Given Title", owner_id=str(rep_id), expected_value="900.00")
    rep = await signed_in(served, company_engine, tenant, rep_id, *REPORTS)
    mine = made(rep, "Mine Title", next_follow_up_on=LATE)
    assert mine["owner_id"] == str(rep_id)
    assert names(rep) == ["Given Title", "Mine Title"]
    assert rep.get(f"{LEADS}/{given['id']}").json()["expected_value"] is None
    url = f"{LEADS}/{theirs['id']}"
    contact = theirs["contacts"][0]["id"]
    for answer in (
        rep.get(url),
        rep.post(f"{url}/activities/add", json={"kind": "call", "summary": "Rang"}),
        rep.post(f"{url}/contacts/add", json={"full_name": "Pat"}),
        rep.post(f"{url}/contacts/{contact}/change", json={"full_name": "Pat"}),
        rep.post(f"{url}/contacts/{contact}/remove"),
        rep.post(f"{url}/lose", json={"reason": "Not ours"}),
        rep.post(f"{url}/change", json={"flagged": True}),
    ):
        assert problem(answer) == (404, "leads.not_found")
    exported = rep.get(f"{LEADS}/export.csv")
    assert exported.status_code == 200, exported.text
    assert ("Mine Title" in exported.text, "Theirs Title" in exported.text) == (True, False)
    assert rep.get(f"{LEADS}/follow-ups/count").json()["count"] == 1
    assert rep.get("/api/badges").json()["follow_ups"] == 1
    alert = {a["kind"]: a for a in rep.get("/api/alerts").json()}["follow_up"]
    assert alert["count"] == 1
    stages = {row["status"]: row["count"] for row in rep.get(f"{LEADS}/pipeline").json()}
    assert sum(stages.values()) == 2
    boss = as_who(served, tenant, boss_id, (*boss_keys, *REPORTS))
    assert names(boss) == ["Given Title", "Mine Title", "Nobody Title", "Theirs Title"]
    assert boss.get("/api/badges").json()["follow_ups"] == 3
    other = await provision_other(company_engine)
    stranger = as_who(served, other, PEOPLE[other], boss_keys)
    assert names(stranger) == []
    assert problem(stranger.get(url)) == (404, "leads.not_found")


async def test_a_role_that_sees_every_lead_but_works_its_own_cannot_change_anyone_elses(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    grants = {"leads.view": "company", "leads.manage": "own", "clients.manage": "company"}
    rep_id = await member_of(company_engine, tenant, grants)
    boss_id = await person(company_engine, tenant)
    boss = as_who(served, tenant, boss_id, ("leads.view", "leads.manage", "clients.manage"))
    theirs = made(boss, "Theirs Title", owner_id=str(boss_id))
    rep = await signed_in(served, company_engine, tenant, rep_id)
    assert {"leads.view", "leads.manage", "clients.manage"} <= set(
        (await resolved(company_engine, tenant, rep_id)).held
    )
    url = f"{LEADS}/{theirs['id']}"
    assert rep.get(url).status_code == 200
    for answer in (
        rep.post(f"{url}/change", json={"flagged": True}),
        rep.post(f"{url}/activities/add", json={"kind": "call", "summary": "Rang"}),
        rep.post(f"{url}/win", json={"client_code": "THR"}),
        rep.post(f"{url}/change", json={"owner_id": str(rep_id)}),
    ):
        assert problem(answer) == (403, "leads.not_yours")
    assert boss.get(url).json()["owner_id"] == str(boss_id)
    assert boss.get(url).json()["status"] == "new"


def test_the_old_lead_keys_still_reach_every_lead_and_the_company_settings(
    served: Served, tenant: UUID
) -> None:
    legacy = as_who(served, tenant, PEOPLE[tenant], ("leads.view", "leads.manage"))
    nobody = made(legacy, "Unowned Title")
    assert nobody["owner_id"] is None
    other_owner = made(legacy, "Owned Title", owner_id=str(PEOPLE[tenant]))
    assert other_owner["owner_id"] == str(PEOPLE[tenant])
    assert names(legacy) == ["Owned Title", "Unowned Title"]
    changed = legacy.post(f"{LEADS}/{nobody['id']}/change", json={"flagged": True})
    assert changed.status_code == 200, changed.text
    thresholds = {"stale_warn_days": 2, "stale_bad_days": 4}
    assert legacy.post(f"{LEADS}/settings/change", json=thresholds).status_code == 200
    head = (
        "company_name,location_note,status,owner_email,expected_value,next_follow_up_on,"
        "contact_name,contact_email,contact_phone,contact_role,note\n"
    )
    dry = legacy.post(f"{LEADS}/import", json={"csv": head + "Fresh Co,,new,,,,Pat,,,,Hi\n"})
    assert dry.status_code == 200, dry.text
