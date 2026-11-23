from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision
from tests.intake.conftest import PEOPLE, VIEW, acting, deliver, drafts
from tests.intake.forms import HALE_FORM, HALE_MAIL, mail, pdf, read_all
from tests.intake.test_reading import PDF, samples
from tests.permissions.conftest import person
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity

Served = tuple[FastAPI, TestClient]
INTAKE = "/api/intake"


def as_person(served: Served, tenant: UUID, who: UUID, *capabilities: str) -> TestClient:
    app, http = served
    found = Identity(tenant, UserActor(who), frozenset(capabilities))
    app.dependency_overrides[identity] = lambda: found
    return http


def hale(subject: str) -> bytes:
    return mail(HALE_MAIL, subject=subject, files=[("Order.pdf", PDF, pdf(HALE_FORM))])


def assign(owner: Engine, tenant: UUID, order: str, who: UUID) -> None:
    with owner.begin() as db:
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
            {"key": f"assignment:{tenant}"},
        )
        db.execute(
            text(
                "UPDATE order_stages SET assignee_id = :who, planned_on = current_date,"
                " placed_at = now(), placement_source = 'manual'"
                " WHERE order_id = :order AND stage = 'search'"
            ),
            {"who": who, "order": order},
        )


def files_of(http: TestClient, draft: dict[str, Any]) -> tuple[str, str]:
    documents = http.get(f"{INTAKE}/drafts/{draft['id']}/documents").json()
    [file] = documents["files"]
    return file["id"], file["pages"][0]["id"]


def routes(order: str, attachment: str, page: str) -> list[str]:
    return [
        f"{INTAKE}/orders/{order}/documents",
        f"{INTAKE}/attachments/{attachment}",
        f"{INTAKE}/pages/{page}/image",
        f"{INTAKE}/pages/{page}/image?size=thumb",
    ]


async def test_documents_only_for_visible_orders(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    samples(http)
    for subject in ("First order", "Second order", "Third order"):
        await deliver(company_engine, tenant, hale(subject))
    await read_all(company_engine, tenant)
    third, second, first = drafts(http)
    places = {d["id"]: files_of(http, d) for d in (first, second, third)}
    made = [
        http.post(f"{INTAKE}/drafts/{d['id']}/create-order", json={"confirm_duplicate": True})
        for d in (first, second)
    ]
    assert [m.status_code for m in made] == [201, 201], [m.text for m in made]
    mine, theirs = (m.json()["id"] for m in made)
    worker, stranger = await person(company_engine, tenant), await person(company_engine, tenant)
    assign(owner, tenant, mine, worker)

    on_it = as_person(served, tenant, worker, "orders.view")
    for path in routes(mine, *places[first["id"]]):
        assert on_it.get(path).status_code == 200, path
    listed = on_it.get(f"{INTAKE}/orders/{mine}/documents").json()
    [message] = listed["messages"]
    assert [f["role"] for f in message["files"]] == ["form"]
    assert listed["lender"] == "First Sample Bank"
    image = on_it.get(f"{INTAKE}/pages/{places[first['id']][1]}/image")
    assert (image.headers["content-type"], image.content[:4]) == ("image/png", b"\x89PNG")
    assert problem(on_it.get(f"{INTAKE}/drafts/{first['id']}/documents")) == (
        403,
        "permissions.missing",
    )
    assert on_it.get(f"{INTAKE}/orders/{theirs}/documents").status_code == 404
    for draft in (second, third):
        for path in routes(mine, *places[draft["id"]])[1:]:
            assert on_it.get(path).status_code == 404, path

    not_on_it = as_person(served, tenant, stranger, "orders.view")
    for path in routes(mine, *places[first["id"]]):
        assert not_on_it.get(path).status_code == 404, path

    viewer = acting(served, tenant, *VIEW)
    attachment, page = places[third["id"]]
    assert viewer.get(f"{INTAKE}/attachments/{attachment}").status_code == 200
    assert viewer.get(f"{INTAKE}/pages/{page}/image").status_code == 200
    assert viewer.get(f"{INTAKE}/drafts/{third['id']}/documents").status_code == 200
    assert problem(viewer.get(f"{INTAKE}/orders/{mine}/documents")) == (
        403,
        "permissions.missing",
    )

    other = await provision(company_engine)
    PEOPLE[other] = await person(company_engine, other)
    outsider = acting(served, other)
    for path in routes(mine, *places[first["id"]]):
        assert outsider.get(path).status_code == 404, path
    assert outsider.get(f"{INTAKE}/drafts/{first['id']}/documents").status_code == 404
