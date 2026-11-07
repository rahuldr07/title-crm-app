from collections.abc import Iterator
from decimal import Decimal
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.auth.conftest import client as auth_client
from tests.company.test_company import act_as, problem
from tests.core.test_dependencies import serve
from titlecrm.core.config import settings
from titlecrm.main import create_app
from titlecrm.provision import NewCompany, provision

client = auth_client
CLIENTS = "/api/clients"
PRODUCTS = "/api/products"
RATES = "/api/rate-cards"
PROMISES = "/api/promise-rules"
STATUSES = "/api/statuses"
ALL = (
    "clients.view",
    "clients.manage",
    "rates.view",
    "rates.manage",
    "settings.workflow.view",
    "settings.workflow.manage",
)


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as served_client:
        yield app, served_client
    settings.cache_clear()


def admin(served: tuple[FastAPI, TestClient], tenant: UUID) -> TestClient:
    app, http = served
    act_as(app, tenant, *ALL)
    return http


def new_client(http: TestClient, code: str = "MGR", **extra: Any) -> dict[str, Any]:
    made = http.post(f"{CLIENTS}/add", json={"code": code, "name": f"Client {code}", **extra})
    assert made.status_code == 201
    return made.json()


def new_product(http: TestClient, code: str = "PRLP") -> dict[str, Any]:
    made = http.post(f"{PRODUCTS}/add", json={"code": code, "name": f"Product {code}"})
    assert made.status_code == 201
    return made.json()


def test_a_client_is_created_changed_deactivated_and_listed(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = new_client(http, invoices_every_order=True, rush_divisor=3)
    assert (made["active"], made["timezone"], made["invoices_every_order"]) == (
        True,
        "America/New_York",
        True,
    )
    assert made["rush_divisor"] == 3
    assert problem(http.post(f"{CLIENTS}/add", json={"code": "MGR", "name": "Dup"})) == (
        409,
        "clients.code_taken",
    )
    changed = http.post(
        f"{CLIENTS}/{made['id']}/change", json={"name": "Renamed", "timezone": "America/Chicago"}
    )
    assert changed.json()["name"] == "Renamed"
    assert changed.json()["timezone"] == "America/Chicago"
    assert changed.json()["rush_divisor"] == 3
    other = new_client(http, "ABC")
    assert http.post(f"{CLIENTS}/{other['id']}/deactivate").json()["active"] is False
    assert [row["code"] for row in http.get(CLIENTS).json()] == ["ABC", "MGR"]
    assert [row["code"] for row in http.get(CLIENTS, params={"active": True}).json()] == ["MGR"]
    assert http.get(f"{CLIENTS}/{other['id']}").json()["active"] is False
    assert http.post(f"{CLIENTS}/{other['id']}/activate").json()["active"] is True
    assert problem(http.get(f"{CLIENTS}/{uuid7()}")) == (404, "clients.client_not_found")


def test_bad_client_input_is_refused(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant)
    assert http.post(f"{CLIENTS}/add", json={"code": "x", "name": "N"}).status_code == 422
    assert http.post(f"{CLIENTS}/add", json={"code": "OKAY", "name": ""}).status_code == 422
    assert (
        http.post(
            f"{CLIENTS}/add", json={"code": "OKAY", "name": "N", "timezone": "Mars/X"}
        ).status_code
        == 422
    )
    assert (
        http.post(
            f"{CLIENTS}/add", json={"code": "OKAY", "name": "N", "rush_divisor": 0}
        ).status_code
        == 422
    )


def test_products_follow_the_same_lifecycle(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = new_product(http)
    assert problem(http.post(f"{PRODUCTS}/add", json={"code": "PRLP", "name": "x"})) == (
        409,
        "clients.product_code_taken",
    )
    assert http.post(f"{PRODUCTS}/{made['id']}/change", json={"name": "Full"}).json()["name"] == (
        "Full"
    )
    assert http.post(f"{PRODUCTS}/{made['id']}/deactivate").json()["active"] is False
    assert http.get(PRODUCTS, params={"active": True}).json() == []
    assert len(http.get(PRODUCTS).json()) == 1
    assert http.get(f"{PRODUCTS}/{made['id']}").status_code == 200
    assert problem(http.get(f"{PRODUCTS}/{uuid7()}")) == (404, "clients.product_not_found")


def test_rate_cards_are_effective_dated_and_the_lookup_picks_the_right_one(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    client, product = new_client(http), new_product(http)
    base = {"effective_from": "2026-01-01", "amount": "25.00"}
    list_price = http.post(f"{RATES}/add", json=base)
    assert list_price.status_code == 201
    assert list_price.json()["priority_surcharge"] == "4.00"
    assert problem(http.post(f"{RATES}/add", json=base)) == (409, "clients.rate_exists")
    special = {"client_id": client["id"], "product_id": product["id"], "amount": "29.00"}
    http.post(f"{RATES}/add", json={**special, "effective_from": "2026-01-01"})
    raised = http.post(
        f"{RATES}/add",
        json={**special, "effective_from": "2026-06-01", "amount": "31.50", "rush_surcharge": "10"},
    )
    assert raised.status_code == 201
    ask = {"client_id": client["id"], "product_id": product["id"]}
    before = http.get(f"{RATES}/lookup", params={**ask, "on": "2026-05-31"}).json()
    after = http.get(f"{RATES}/lookup", params={**ask, "on": "2026-06-01"}).json()
    assert (before["standard"], before["priority"], before["rush"]) == ("29.00", "33.00", "38.00")
    assert (after["standard"], after["priority"], after["rush"]) == ("31.50", "35.50", "41.50")
    assert after["card"]["id"] == raised.json()["id"]
    unknown = {"client_id": str(uuid7()), "product_id": product["id"], "on": "2026-05-31"}
    general = http.get(f"{RATES}/lookup", params=unknown).json()
    assert general["card"]["id"] == list_price.json()["id"]
    early = http.get(f"{RATES}/lookup", params={**ask, "on": "2025-12-31"})
    assert problem(early) == (404, "clients.no_rate")
    assert len(http.get(RATES, params={"client_id": client["id"]}).json()) == 2
    assert http.get(RATES, params={"product_id": product["id"]}).json()[0]["amount"] == "31.50"
    page = http.get(RATES, params={"limit": 2}).json()
    assert [row["id"] for row in page] == [raised.json()["id"], page[1]["id"]]
    cursor = {"before_at": page[-1]["created_at"], "before_id": page[-1]["id"]}
    rest = http.get(RATES, params={"limit": 2, **cursor}).json()
    assert [row["id"] for row in rest] == [list_price.json()["id"]]
    assert http.get(RATES, params={"before_id": page[-1]["id"]}).status_code == 422


def test_rate_cards_can_be_changed_and_removed_and_must_name_real_things(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = http.post(
        f"{RATES}/add", json={"effective_from": "2026-01-01", "amount": "25.00"}
    ).json()
    changed = http.post(f"{RATES}/{made['id']}/change", json={"amount": "26.25"})
    assert changed.json()["amount"] == "26.25"
    assert changed.json()["rush_surcharge"] == "9.00"
    assert problem(http.post(f"{RATES}/{uuid7()}/change", json={"amount": "1"})) == (
        404,
        "clients.rate_not_found",
    )
    ghost = {"client_id": str(uuid7()), "effective_from": "2026-01-01", "amount": "1.00"}
    assert problem(http.post(f"{RATES}/add", json=ghost)) == (404, "clients.client_not_found")
    assert (
        http.post(f"{RATES}/add", json={**ghost, "client_id": None, "amount": "1.001"}).status_code
        == 422
    )
    assert (
        http.post(f"{RATES}/add", json={**ghost, "client_id": None, "amount": "-1"}).status_code
        == 422
    )
    assert http.post(f"{RATES}/{made['id']}/remove").status_code == 204
    assert problem(http.post(f"{RATES}/{made['id']}/remove")) == (404, "clients.rate_not_found")
    assert http.get(RATES).json() == []


def test_promise_rules_start_with_a_fallback_and_the_most_specific_applies(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    [fallback] = http.get(PROMISES).json()
    assert (fallback["client_id"], fallback["product_id"], fallback["promise_hours"]) == (
        None,
        None,
        24,
    )
    client, product = new_client(http), new_product(http)
    ask = {"client_id": client["id"], "product_id": product["id"]}
    assert http.get(f"{PROMISES}/lookup", params=ask).json()["promise_hours"] == 24
    made = http.post(
        f"{PROMISES}/add",
        json={"client_id": client["id"], "product_id": product["id"], "promise_hours": 12},
    )
    assert made.status_code == 201
    assert http.get(f"{PROMISES}/lookup", params=ask).json()["promise_hours"] == 12
    assert problem(
        http.post(
            f"{PROMISES}/add",
            json={"client_id": client["id"], "product_id": product["id"], "promise_hours": 5},
        )
    ) == (409, "sla.promise_exists")
    assert (
        http.post(f"{PROMISES}/{made.json()['id']}/change", json={"promise_hours": 8}).json()[
            "promise_hours"
        ]
        == 8
    )
    assert http.post(f"{PROMISES}/add", json={"promise_hours": 0}).status_code == 422
    assert http.post(f"{PROMISES}/add", json={"promise_hours": 721}).status_code == 422
    assert http.post(f"{PROMISES}/{made.json()['id']}/remove").status_code == 204
    assert http.get(f"{PROMISES}/lookup", params=ask).json()["promise_hours"] == 24
    assert problem(http.post(f"{PROMISES}/{made.json()['id']}/remove")) == (
        404,
        "sla.promise_not_found",
    )
    assert problem(http.post(f"{PROMISES}/{fallback['id']}/remove")) == (
        409,
        "sla.fallback_required",
    )
    ghost = {"client_id": str(uuid7()), "promise_hours": 3}
    assert problem(http.post(f"{PROMISES}/add", json=ghost)) == (404, "clients.client_not_found")


def test_a_new_company_has_the_fourteen_default_statuses_and_they_can_be_renamed(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    rows = http.get(STATUSES).json()
    assert [row["code"] for row in rows] == [
        "search",
        "wip",
        "search_qc",
        "typing",
        "typing_qc",
        "rts",
        "upload",
        "doc_req",
        "hold",
        "fee_approval",
        "eff_date",
        "clarification",
        "sent",
        "canceled",
    ]
    by = {row["code"]: row for row in rows}
    assert [by[c]["pauses_clock"] for c in ("search", "hold", "sent")] == [False, True, False]
    assert [by[c]["needs_reason"] for c in ("typing", "doc_req", "canceled", "sent")] == [
        False,
        True,
        True,
        False,
    ]
    assert [by[c]["is_locked"] for c in ("rts", "sent", "canceled")] == [False, True, True]
    renamed = http.post(f"{STATUSES}/{by['wip']['id']}/change", json={"name": "Working"})
    assert renamed.json()["name"] == "Working"
    paused = http.post(f"{STATUSES}/{by['hold']['id']}/change", json={"pauses_clock": False})
    assert paused.json()["pauses_clock"] is False
    assert problem(http.post(f"{STATUSES}/{uuid7()}/change", json={"name": "x"})) == (
        404,
        "company.status_not_found",
    )


def test_every_route_needs_its_capability(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    app, http = served
    id_ = uuid7()
    act_as(app, tenant)
    lookup = {"client_id": str(id_), "product_id": str(id_), "on": "2026-01-01"}
    reads = [
        (CLIENTS, None),
        (f"{CLIENTS}/{id_}", None),
        (PRODUCTS, None),
        (RATES, None),
        (f"{RATES}/lookup", lookup),
        (PROMISES, None),
        (f"{PROMISES}/lookup", lookup),
        (STATUSES, None),
    ]
    for path, params in reads:
        assert problem(http.get(path, params=params)) == (403, "permissions.missing"), path
    writes = [
        (f"{CLIENTS}/add", {"code": "AB", "name": "n"}),
        (f"{CLIENTS}/{id_}/change", {"name": "x"}),
        (f"{CLIENTS}/{id_}/deactivate", None),
        (f"{CLIENTS}/{id_}/remove", None),
        (f"{PRODUCTS}/add", {"code": "AB", "name": "n"}),
        (f"{PRODUCTS}/{id_}/deactivate", None),
        (f"{RATES}/add", {"effective_from": "2026-01-01", "amount": "1.00"}),
        (f"{RATES}/{id_}/remove", None),
        (f"{PROMISES}/add", {"promise_hours": 5}),
        (f"{PROMISES}/{id_}/remove", None),
        (f"{STATUSES}/{id_}/change", {"name": "x"}),
    ]
    for path, body in writes:
        assert problem(http.post(path, json=body)) == (403, "permissions.missing"), path
    act_as(app, tenant, "clients.view", "rates.view", "settings.workflow.view")
    for path, body in writes:
        assert problem(http.post(path, json=body)) == (403, "permissions.missing"), path
    act_as(app, tenant, "clients.manage", "rates.manage", "settings.workflow.manage")
    for path, params in reads:
        assert problem(http.get(path, params=params)) == (403, "permissions.missing"), path


async def test_one_company_never_sees_another_companys_clients_rates_or_statuses(
    client: TestClient,
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    company_engine: AsyncEngine,
) -> None:
    http = admin(served, tenant)
    made_client, product = new_client(http), new_product(http)
    card = http.post(
        f"{RATES}/add", json={"effective_from": "2026-01-01", "amount": "25.00"}
    ).json()
    other = await provision(
        company_engine,
        NewCompany(f"o-{uuid7().hex[:8]}", "Other Co", f"b-{uuid7().hex}@other.example", "Boss"),
    )
    http = admin(served, other)
    assert http.get(CLIENTS).json() == []
    assert http.get(PRODUCTS).json() == []
    assert http.get(RATES).json() == []
    assert len(http.get(STATUSES).json()) == 14
    assert len(http.get(PROMISES).json()) == 1
    assert problem(http.get(f"{CLIENTS}/{made_client['id']}")) == (404, "clients.client_not_found")
    assert problem(http.post(f"{CLIENTS}/{made_client['id']}/deactivate")) == (
        404,
        "clients.client_not_found",
    )
    assert problem(http.post(f"{RATES}/{card['id']}/remove")) == (404, "clients.rate_not_found")
    foreign = {"client_id": made_client["id"], "effective_from": "2026-01-01", "amount": "1.00"}
    assert problem(http.post(f"{RATES}/add", json=foreign)) == (404, "clients.client_not_found")
    foreign_product = {"product_id": product["id"], "promise_hours": 5}
    assert problem(http.post(f"{PROMISES}/add", json=foreign_product)) == (
        404,
        "clients.product_not_found",
    )
    assert new_client(http)["code"] == "MGR"


def test_the_database_refuses_what_the_service_would_not_allow(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    client = new_client(http)
    with owner.begin() as db:
        for sql in (
            "INSERT INTO rate_cards (id, tenant_id, effective_from, amount)"
            " VALUES (gen_random_uuid(), :t, '2026-01-01', 1)",
        ):
            db.execute(text(sql), {"t": tenant})
    with pytest.raises(Exception, match="uq_rate_cards_scope"), owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO rate_cards (id, tenant_id, effective_from, amount)"
                " VALUES (gen_random_uuid(), :t, '2026-01-01', 2)"
            ),
            {"t": tenant},
        )
    assert client["id"]


def test_clearing_a_required_client_field_is_refused_not_a_server_error(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = new_client(http)
    for field in ("name", "timezone", "invoices_every_order"):
        refused = http.post(f"{CLIENTS}/{made['id']}/change", json={field: None})
        assert refused.status_code == 422
    cleared = http.post(
        f"{CLIENTS}/{made['id']}/change", json={"rush_divisor": None, "priority_divisor": None}
    )
    assert cleared.status_code == 200
    assert http.get(f"{CLIENTS}/{made['id']}").json()["name"] == made["name"]


def test_clearing_a_required_rate_card_field_is_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    card = http.post(f"{RATES}/add", json={"effective_from": "2026-01-01", "amount": "5"}).json()
    for field in ("amount", "priority_surcharge", "rush_surcharge"):
        assert http.post(f"{RATES}/{card['id']}/change", json={field: None}).status_code == 422
    assert http.post(f"{RATES}/{card['id']}/change", json={}).status_code == 200


def test_a_rate_card_price_must_fit_the_order_fee(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    biggest = "99999999999.99"
    sent = {"effective_from": "2026-01-01", "amount": biggest}
    for extra in (
        {"amount": "100000000000.00"},
        {"priority_surcharge": "100000000000"},
        {"rush_surcharge": "999999999999.99"},
    ):
        assert http.post(f"{RATES}/add", json={**sent, **extra}).status_code == 422
    top = http.post(
        f"{RATES}/add", json={**sent, "priority_surcharge": biggest, "rush_surcharge": biggest}
    )
    assert top.status_code == 201
    assert (
        http.post(f"{RATES}/{top.json()['id']}/change", json={"rush_surcharge": "100000000000"})
    ).status_code == 422
    ask = {"client_id": str(uuid7()), "product_id": str(uuid7()), "on": "2026-02-01"}
    quoted = http.get(f"{RATES}/lookup", params=ask).json()
    with owner.connect() as db:
        stored = db.execute(
            text("SELECT (:fee)::numeric(14,2)"), {"fee": Decimal(quoted["rush"])}
        ).scalar_one()
    assert stored == Decimal(quoted["rush"]) == Decimal("199999999999.98")


def test_the_lookup_prefers_a_specific_card_over_a_newer_general_one(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    client, product = new_client(http), new_product(http)
    specific = http.post(
        f"{RATES}/add",
        json={
            "client_id": client["id"],
            "product_id": product["id"],
            "effective_from": "2026-01-01",
            "amount": "30.00",
        },
    ).json()
    http.post(f"{RATES}/add", json={"effective_from": "2026-06-01", "amount": "20.00"})
    ask = {"client_id": client["id"], "product_id": product["id"], "on": "2026-07-01"}
    assert http.get(f"{RATES}/lookup", params=ask).json()["card"]["id"] == specific["id"]


def test_a_client_keeps_a_billing_email_a_phone_and_a_deal_value(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    act_as(app, tenant, *ALL, "pricing")
    made = new_client(
        http, billing_email="Billing@MGR.example", phone="+1 555 0100", deal_value="1200.50"
    )
    assert (made["billing_email"], made["phone"], made["deal_value"]) == (
        "billing@mgr.example",
        "+1 555 0100",
        "1200.50",
    )
    changed = http.post(
        f"{CLIENTS}/{made['id']}/change",
        json={"billing_email": "ap@mgr.example", "deal_value": "99.00"},
    ).json()
    assert (changed["billing_email"], changed["phone"], changed["deal_value"]) == (
        "ap@mgr.example",
        "+1 555 0100",
        "99.00",
    )
    cleared = http.post(
        f"{CLIENTS}/{made['id']}/change",
        json={"billing_email": None, "phone": None, "deal_value": None},
    ).json()
    assert (cleared["billing_email"], cleared["phone"], cleared["deal_value"]) == (None, None, None)
    for bad in ({"billing_email": "not-an-email"}, {"phone": ""}, {"deal_value": "-1.00"}):
        assert http.post(f"{CLIENTS}/{made['id']}/change", json=bad).status_code == 422, bad
    assert (
        http.post(
            f"{CLIENTS}/add", json={"code": "BAD", "name": "x", "billing_email": "x@"}
        ).status_code
        == 422
    )


def test_a_deal_value_is_hidden_and_refused_without_pricing(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    app, http = served
    act_as(app, tenant, *ALL, "pricing")
    made = new_client(http, deal_value="500.00")
    act_as(app, tenant, *ALL)
    assert http.get(f"{CLIENTS}/{made['id']}").json()["deal_value"] is None
    assert http.get(CLIENTS).json()[0]["deal_value"] is None
    renamed = http.post(f"{CLIENTS}/{made['id']}/change", json={"name": "Renamed"}).json()
    assert renamed["deal_value"] is None
    refused = http.post(f"{CLIENTS}/{made['id']}/change", json={"deal_value": "1.00"})
    assert problem(refused) == (403, "permissions.missing")
    refused = http.post(f"{CLIENTS}/add", json={"code": "NEW", "name": "n", "deal_value": "1.00"})
    assert problem(refused) == (403, "permissions.missing")
    act_as(app, tenant, *ALL, "pricing")
    assert http.get(f"{CLIENTS}/{made['id']}").json()["deal_value"] == "500.00"
    with owner.connect() as db:
        rows = db.execute(
            text(
                "SELECT coalesce(old_values::text, '') || coalesce(new_values::text, ''),"
                " redacted_changes FROM audit_log WHERE tenant_id = :t AND table_name = 'clients'"
            ),
            {"t": tenant},
        ).all()
    assert rows
    assert all("deal_value" not in values and "500.00" not in values for values, _ in rows)
    assert any("deal_value" in (names or []) for _, names in rows)


def test_only_a_client_nothing_refers_to_can_be_removed(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    unused = new_client(http, "UNU")
    priced = new_client(http, "PRC")
    http.post(
        f"{RATES}/add",
        json={"client_id": priced["id"], "effective_from": "2026-01-01", "amount": "5.00"},
    )
    assert http.post(f"{CLIENTS}/{unused['id']}/remove").status_code == 204
    assert problem(http.get(f"{CLIENTS}/{unused['id']}")) == (404, "clients.client_not_found")
    refused = http.post(f"{CLIENTS}/{priced['id']}/remove")
    assert problem(refused) == (409, "clients.in_use")
    assert "Mark it inactive instead." in refused.json()["detail"]
    assert http.get(f"{CLIENTS}/{priced['id']}").json()["active"] is True
    assert problem(http.post(f"{CLIENTS}/{unused['id']}/remove")) == (
        404,
        "clients.client_not_found",
    )
    with owner.connect() as db:
        done = db.execute(
            text(
                "SELECT operation, command FROM audit_log"
                " WHERE tenant_id = :t AND table_name = 'clients' AND row_id = :r"
                " ORDER BY at"
            ),
            {"t": tenant, "r": unused["id"]},
        ).all()
    assert [tuple(row) for row in done] == [
        ("INSERT", "clients.create"),
        ("DELETE", "clients.remove"),
    ]
