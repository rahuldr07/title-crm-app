from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.orders.test_orders import ADDRESS, ORDERS, admin, create, seed, served, staff

__all__ = ["served", "staff"]
Served = tuple[FastAPI, TestClient]
DETAILS = {
    "parcel_number": "12-34",
    "effective_on": "2026-09-15",
    "instructions": "Hold for DOT",
    "buyers": ["Jane Doe", "Ann Lee"],
    "sellers": ["John Roe"],
}


def test_an_order_keeps_its_parcel_dates_instructions_and_parties(
    served: Served, tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = create(http, seed(http), **DETAILS)
    found = http.get(f"{ORDERS}/{made['id']}").json()
    assert {k: found[k] for k in DETAILS} == DETAILS
    listed = http.get(ORDERS).json()[0]
    assert listed["parcel_number"] == "12-34"
    assert "buyers" not in listed


def test_a_blank_party_name_is_refused(served: Served, tenant: UUID) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    answer = http.post(f"{ORDERS}/add", json={**ids, **ADDRESS, "buyers": ["  "]})
    assert answer.status_code == 422
