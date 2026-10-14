from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.company.test_company import problem
from tests.orders.test_orders import ORDERS
from tests.orders.test_ratings import (
    OPS,
    RATE,
    Crew,
    acting,
    advance,
    crew,
    move,
    rate,
    served,
    up_to_search_qc,
)

__all__ = ["crew", "served"]


def test_ratings_of_an_order_are_limited_to_the_persons_own_without_quality_view(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    assert rate(acting(served, tenant, crew.checker, RATE), order).status_code == 200
    path = f"{ORDERS}/{order['id']}/ratings"
    nosy = acting(served, tenant, crew.typist, "orders.view")
    assert nosy.get(path).json() == []
    rated = acting(served, tenant, crew.searcher, "orders.view")
    assert [r["rated_id"] for r in rated.get(path).json()] == [str(crew.searcher)]
    viewer = acting(served, tenant, crew.typist, "orders.view", "quality.view")
    assert [r["rated_id"] for r in viewer.get(path).json()] == [str(crew.searcher)]


def test_a_rating_given_before_a_stage_was_redone_does_not_count_after_the_redo(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    assert rate(acting(served, tenant, crew.checker, RATE), order).status_code == 200
    back = advance(served, tenant, crew.checker, order, "search")
    redo = advance(served, tenant, crew.searcher, back, "wip")
    redo = advance(served, tenant, crew.searcher, redo, "search_qc")
    http = acting(served, tenant, crew.checker, *OPS)
    assert problem(move(http, redo, "typing")) == (409, "quality.rating_required")
    assert rate(acting(served, tenant, crew.checker, RATE), redo).json()["revision"] == 2
    assert advance(served, tenant, crew.checker, redo, "typing")["status"] == "typing"
