from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.invoices.test_invoices import (
    INVOICES,
    THIS_MONTH,
    admin,
    credit,
    deliver,
    draft,
    issue,
    pay,
)
from tests.invoices.test_invoices import seed as seed_client

LIST = f"{INVOICES}/list"


def ids_of(answer: Any) -> list[str]:
    assert answer.status_code == 200, answer.text
    return [row["id"] for row in answer.json()["rows"]]


def build(http: TestClient) -> dict[str, dict[str, Any]]:
    first, second = seed_client(http, code="AAA"), seed_client(http, code="BBB")
    deliver(http, first)
    deliver(http, first)
    deliver(http, second)
    paid = issue(http, draft(http, first))
    pay(http, paid, "60.00")
    other = issue(http, draft(http, second))
    part = other
    deliver(http, second)
    deliver(http, second)
    open_one = draft(http, second)
    assert credit(http, other, "10.00").status_code == 201
    return {"paid": paid, "other": part, "draft": open_one}


def test_the_list_filters_sorts_pages_and_totals_the_whole_filtered_set(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = build(http)
    got = http.get(LIST)
    everything = got.json()
    assert everything["total"] == 3
    assert everything["counts"]["all"] == 3
    assert everything["counts"]["draft"] == 1
    assert everything["counts"]["paid"] == 1
    issued = http.get(LIST, params={"status": "paid"}).json()
    assert [r["id"] for r in issued["rows"]] == [made["paid"]["id"]]
    assert issued["counts"]["all"] == 3
    assert issued["totals"] == {"billed": "60.00", "paid": "60.00", "due": "0.00"}
    whole = everything["totals"]
    assert whole["billed"] == "90.00"
    assert whole["paid"] == "60.00"
    assert whole["due"] == "20.00"
    by_client = http.get(LIST, params={"client_id": made["paid"]["client_id"]}).json()
    assert [r["id"] for r in by_client["rows"]] == [made["paid"]["id"]]
    assert by_client["totals"]["billed"] == "60.00"
    assert http.get(LIST, params={"q": made["paid"]["number"]}).json()["total"] == 1
    assert http.get(LIST, params={"q": "client bbb"}).json()["total"] == 2
    assert http.get(LIST, params={"month_from": "2200-01"}).json()["total"] == 0
    assert (
        http.get(LIST, params={"month_from": THIS_MONTH, "month_to": THIS_MONTH}).json()["total"]
        == 3
    )
    assert http.get(LIST, params={"limit": 101}).status_code == 422
    for sort in ("owed", "number", "client", "month", "issued", "due", "total", "outstanding"):
        for direction in ("asc", "desc"):
            params = {"sort": sort, "dir": direction}
            whole_order = ids_of(http.get(LIST, params=params))
            assert len(whole_order) == 3
            paged = ids_of(http.get(LIST, params={**params, "limit": 2}))
            paged += ids_of(http.get(LIST, params={**params, "limit": 2, "offset": 2}))
            assert paged == whole_order, (sort, direction)
    owed = ids_of(http.get(LIST))
    assert owed[0] == made["other"]["id"]
    assert set(owed[1:]) == {made["paid"]["id"], made["draft"]["id"]}


def test_an_empty_book_sorts_and_totals_to_zero(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    for sort in ("owed", "client", "number", "outstanding"):
        empty = http.get(LIST, params={"sort": sort}).json()
        assert empty["rows"] == []
        assert empty["total"] == 0
        assert empty["totals"] == {"billed": "0.00", "paid": "0.00", "due": "0.00"}
