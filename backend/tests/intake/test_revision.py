from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.intake.conftest import EVERYTHING, MANAGE, acting, deliver, drafts
from tests.intake.forms import REVISED_FORM, REVISED_MAIL, mail, pdf, read_all
from tests.intake.test_reading import PDF, samples

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
EDITOR = (*EVERYTHING, "orders.edit")


def ordered(http: TestClient, ids: dict[str, str], **over: Any) -> dict[str, Any]:
    made = http.post(
        "/api/orders/add",
        json={
            "client_id": ids["HW"],
            "product_id": ids["TO"],
            "tier": "rush",
            "county_id": ids["New Castle"],
            "client_file_number": "HW-26-0977",
            "property_street": "27 Birch Court",
            "property_city": "Newark",
            "property_state": "DE",
            "property_zip": "19711",
            "parcel_number": "09-018.40-221",
            "sellers": ["Robert T. Hale"],
            "buyers": ["Anita Desai"],
            **over,
        },
    )
    assert made.status_code == 201, made.text
    return made.json()


async def revised(engine: AsyncEngine, tenant: UUID, http: TestClient) -> dict[str, Any]:
    raw = mail(
        REVISED_MAIL,
        subject="REVISED order HW-26-0977",
        files=[("Order_HW-26-0977_rev.pdf", PDF, pdf(REVISED_FORM))],
    )
    await deliver(engine, tenant, raw)
    await read_all(engine, tenant)
    [draft] = drafts(http)
    return draft


def seen(order: dict[str, Any]) -> dict[str, Any]:
    return {"expected_status": order["status"], "lock_version": order["lock_version"]}


async def test_revision_lists_changes_and_applies(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant, *EDITOR)
    ids = samples(http)
    order = ordered(http, ids)
    draft = await revised(company_engine, tenant, http)
    assert draft["duplicate_of_order_id"] == order["id"]
    assert draft["changes"] == [
        {"field": "buyers", "order": "Anita Desai", "draft": "Anita R. Desai-Kapoor"}
    ]
    assert "tier" not in draft["readings"]
    path = f"{DRAFTS}/{draft['id']}/apply-to-order"
    without = acting(served, tenant, *EVERYTHING)
    assert problem(without.post(path, json=seen(order))) == (403, "permissions.missing")
    http = acting(served, tenant, *EDITOR)
    stale = {**seen(order), "lock_version": order["lock_version"] + 1}
    assert problem(http.post(path, json=stale)) == (409, "orders.version_changed")
    applied = http.post(path, json=seen(order))
    assert applied.status_code == 200, applied.text
    assert applied.json()["buyers"] == ["Anita R. Desai-Kapoor"]
    assert applied.json()["tier"] == "rush"
    after = http.get(f"{DRAFTS}/{draft['id']}").json()
    assert (after["status"], after["order_id"], after["applied"]) == ("created", order["id"], True)
    with owner.connect() as db:
        events = db.execute(
            text("SELECT data FROM order_events WHERE order_id = :o AND kind = 'changed'"),
            {"o": order["id"]},
        ).scalars()
        assert list(events) == [{"fields": ["buyers"], "from_intake": draft["id"]}]
    assert problem(http.post(path, json=seen(applied.json()))) == (409, "intake.nothing_to_apply")


async def test_a_product_tier_or_county_change_is_listed_but_not_applied(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant, *EDITOR)
    ids = samples(http)
    order = ordered(
        http, ids, product_id=ids["FS"], county_id=ids["Kent"], buyers=["Anita R. Desai-Kapoor"]
    )
    draft = await revised(company_engine, tenant, http)
    assert [change["field"] for change in draft["changes"]] == ["product_id", "county_id"]
    refused = http.post(f"{DRAFTS}/{draft['id']}/apply-to-order", json=seen(order))
    assert problem(refused) == (409, "intake.nothing_to_apply")


async def test_an_order_the_person_cannot_see_is_never_revised(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant, *EDITOR)
    ids = samples(http)
    order = ordered(http, ids)
    draft = await revised(company_engine, tenant, http)
    blind = acting(served, tenant, *MANAGE, "orders.view", "orders.edit")
    shown = blind.get(f"{DRAFTS}/{draft['id']}").json()
    assert shown["changes"] == []
    assert shown["duplicate_of_order_status"] is None
    refused = blind.post(f"{DRAFTS}/{draft['id']}/apply-to-order", json=seen(order))
    assert problem(refused) == (409, "intake.nothing_to_apply")
    http = acting(served, tenant, *EDITOR)
    assert http.get(f"/api/orders/{order['id']}").json()["buyers"] == ["Anita Desai"]
