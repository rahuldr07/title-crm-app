import base64
import json
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, update

from tests.orders.test_orders import ORDERS, admin, create, seed, served, staff
from titlecrm.core.dates import local_date, start_of_day, zone
from titlecrm.modules.orders.models import Order
from titlecrm.modules.orders.schemas import OrderSort

__all__ = ["served", "staff"]

LIST = f"{ORDERS}/list"
NOW = datetime.now(UTC)
EXCEPTION = "hold"


def ids_of(answer: Any) -> list[str]:
    assert answer.status_code == 200, answer.text
    return [row["id"] for row in answer.json()["rows"]]


def state(owner: Engine, order: dict[str, Any], **columns: Any) -> None:
    with owner.begin() as db:
        db.execute(update(Order).where(Order.id == UUID(order["id"])).values(**columns))


def book(http: TestClient, owner: Engine) -> dict[str, dict[str, Any]]:
    first, second = seed(http, code="AAA"), seed(http, code="ZZZ")
    base = NOW - timedelta(days=3)
    made = {
        "late": create(http, first, received_at=base.isoformat(), property_street="1 Alder Rd"),
        "soon": create(http, second, received_at=(base + timedelta(hours=1)).isoformat()),
        "later": create(http, first, received_at=(base + timedelta(hours=2)).isoformat()),
        "held": create(http, second, received_at=(base + timedelta(hours=3)).isoformat()),
        "done": create(http, first, received_at=(base + timedelta(hours=4)).isoformat()),
        "off": create(http, second, received_at=(base + timedelta(hours=5)).isoformat()),
    }
    state(owner, made["late"], due_at=NOW - timedelta(hours=5))
    state(owner, made["soon"], due_at=NOW + timedelta(hours=2))
    state(owner, made["later"], due_at=NOW + timedelta(days=4))
    state(owner, made["held"], due_at=NOW + timedelta(days=5))
    state(
        owner,
        made["done"],
        status_code="sent",
        delivered_at=NOW - timedelta(days=1),
        due_at=NOW - timedelta(days=1),
    )
    state(owner, made["off"], due_at=NOW + timedelta(days=6), paused_at=NOW - timedelta(hours=1))
    moved = http.post(
        f"{ORDERS}/{made['held']['id']}/move",
        json={
            "to": EXCEPTION,
            "expected_status": made["held"]["status"],
            "lock_version": made["held"]["lock_version"],
            "reason": "Waiting on a document",
            "waiting_on": "client",
        },
    )
    assert moved.status_code == 200, moved.text
    return made


def test_views_pick_the_orders_the_web_picks_and_count_them_all_at_once(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    wanted = {
        "all": set(made),
        "open": {"late", "soon", "later", "held", "off"},
        "late": {"late"},
        "due_soon": {"soon"},
        "waiting": {"held"},
        "delivered": {"done"},
        "nobody": {"late", "soon", "later", "off"},
    }
    for view, names in wanted.items():
        found = ids_of(http.get(LIST, params={"view": view, "limit": 100}))
        assert set(found) == {made[n]["id"] for n in names}, view
    listed = http.get(LIST, params={"view": "open"}).json()
    assert listed["total"] == 5
    assert listed["counts"]["view"] | {} == {
        "all": 6,
        "open": 5,
        "late": 1,
        "due_soon": 1,
        "waiting": 1,
        "nobody": 4,
        "delivered": 1,
    }


def test_due_windows_and_facet_counts_leave_out_their_own_facet(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    now = datetime.now(UTC)
    tz = zone("Asia/Kolkata")
    end = start_of_day(local_date(now, tz) + timedelta(days=1), tz)
    state(owner, made["soon"], due_at=min(now + timedelta(hours=2), now + (end - now) / 2))
    ours = {made[n]["id"] for n in ("late", "soon", "later", "held", "off")}
    for window, names in {
        "late": {"late"},
        "paused": {"off", "held"},
        "later": {"later"},
    }.items():
        found = set(ids_of(http.get(LIST, params={"view": "open", "due": window, "limit": 100})))
        assert found == {made[n]["id"] for n in names}, window
    today = set(ids_of(http.get(LIST, params={"view": "open", "due": "today", "limit": 100})))
    assert today <= {made["soon"]["id"]}
    both = http.get(LIST, params={"view": "open", "due": ["late", "paused"]}).json()
    assert {r["id"] for r in both["rows"]} == {made[n]["id"] for n in ("late", "off", "held")}
    assert both["counts"]["due"].get("late") == 1
    assert both["counts"]["due"]["paused"] == 2
    assert both["counts"]["due"]["later"] == 1
    by_client = http.get(LIST, params={"view": "open", "client": made["late"]["client_id"]}).json()
    assert by_client["total"] == 2
    assert sum(by_client["counts"]["client"].values()) == 5
    assert set(by_client["counts"]["client"]) == {
        r["client_id"] for r in [made["late"], made["soon"]]
    }
    assert {r["id"] for r in by_client["rows"]} <= ours
    assert by_client["counts"]["stage"]["search"] == 2
    assert by_client["counts"]["with"] == {"nobody": 2}
    by_stage = http.get(LIST, params={"view": "all", "stage": EXCEPTION}).json()
    assert [r["id"] for r in by_stage["rows"]] == [made["held"]["id"]]
    assert by_stage["counts"]["stage"][EXCEPTION] == 1
    assert by_stage["counts"]["stage"]["sent"] == 1


def test_search_covers_number_property_file_number_and_client_name(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    assert ids_of(http.get(LIST, params={"q": "alder"})) == [made["late"]["id"]]
    assert ids_of(http.get(LIST, params={"q": made["soon"]["number"]})) == [made["soon"]["id"]]
    by_name = ids_of(http.get(LIST, params={"q": "client zzz", "limit": 100}))
    assert set(by_name) == {made[n]["id"] for n in ("soon", "held", "off")}
    assert http.get(LIST, params={"q": "a"}).status_code == 422
    assert ids_of(http.get(LIST, params={"q": "%%", "limit": 100})) == ids_of(
        http.get(LIST, params={"limit": 100})
    )


def test_every_sort_pages_the_same_way_by_offset_and_by_cursor(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    everything = {m["id"] for m in made.values()}
    for view in ("all", "open", "delivered"):
        expected = everything if view == "all" else None
        for sort in OrderSort:
            for direction in ("asc", "desc"):
                params = {"view": view, "sort": sort.value, "dir": direction}
                whole = ids_of(http.get(LIST, params={**params, "limit": 100}))
                if expected is not None:
                    assert set(whole) == expected
                by_offset: list[str] = []
                for at in range(0, len(whole), 2):
                    by_offset += ids_of(http.get(LIST, params={**params, "limit": 2, "offset": at}))
                assert by_offset == whole, (view, sort, direction)
                by_cursor: list[str] = []
                after = None
                while True:
                    page = http.get(
                        LIST, params={**params, "limit": 2, **({"after": after} if after else {})}
                    ).json()
                    by_cursor += [r["id"] for r in page["rows"]]
                    after = page["next"]
                    if after is None:
                        break
                assert by_cursor == whole, (view, sort, direction)
    ranked = http.get(LIST, params={"sort": "due", "limit": 100}).json()["rows"]
    assert ranked[-1]["id"] == made["done"]["id"]
    assert ranked[0]["id"] == made["late"]["id"]
    newest = ids_of(http.get(LIST, params={"sort": "received", "dir": "desc", "limit": 100}))
    assert newest[0] == made["off"]["id"]


def test_a_cursor_from_another_list_and_offset_with_cursor_are_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    book(http, owner)
    page = http.get(LIST, params={"limit": 1, "sort": "due"}).json()
    assert http.get(LIST, params={"after": page["next"], "sort": "received"}).status_code == 422
    assert http.get(LIST, params={"after": "!!"}).status_code == 422
    assert http.get(LIST, params={"after": page["next"], "offset": 1}).status_code == 422
    assert http.get(LIST, params={"limit": 101}).status_code == 422
    assert http.get(LIST, params={"counts": "false", "limit": 1}).json()["counts"] is None


def test_neighbours_follow_the_filter_and_the_sort_across_page_edges(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    params = {"view": "open", "sort": "due"}
    order = ids_of(http.get(LIST, params={**params, "limit": 100}))
    for at, one in enumerate(order):
        found = http.get(f"{ORDERS}/{one}/neighbours", params=params).json()
        assert found["position"] == at + 1
        assert found["total"] == len(order)
        assert (found["prev"] or {}).get("id") == (order[at - 1] if at else None)
        after = order[at + 1] if at + 1 < len(order) else None
        assert (found["next"] or {}).get("id") == after
    outside = http.get(f"{ORDERS}/{made['done']['id']}/neighbours", params=params).json()
    assert (outside["prev"], outside["next"], outside["position"]) == (None, None, None)
    assert outside["total"] == len(order)
    backwards = {**params, "dir": "desc"}
    first = http.get(f"{ORDERS}/{order[-1]}/neighbours", params=backwards).json()
    assert (first["position"], first["prev"]) == (1, None)
    missing = http.get(f"{ORDERS}/{UUID(int=1)}/neighbours")
    assert missing.status_code == 404


def test_another_company_and_missing_permissions_see_nothing(
    served: tuple[FastAPI, TestClient], tenant: UUID, other_tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    theirs = admin(served, other_tenant)
    assert theirs.get(LIST).json() == {
        "rows": [],
        "total": 0,
        "counts": theirs.get(LIST).json()["counts"],
        "next": None,
    }
    assert theirs.get(LIST).json()["counts"]["view"]["all"] == 0
    assert theirs.get(f"{ORDERS}/{made['late']['id']}/neighbours").status_code == 404
    admin(served, tenant, "orders.create")
    assert http.get(LIST).status_code == 403
    assert http.get(f"{ORDERS}/{made['late']['id']}/neighbours").status_code == 403


def pack(body: object) -> str:
    return base64.urlsafe_b64encode(json.dumps(body).encode()).decode().rstrip("=")


def test_every_tampered_or_foreign_cursor_is_a_422(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    book(http, owner)
    page = http.get(LIST, params={"limit": 1}).json()
    real = json.loads(base64.urlsafe_b64decode(page["next"] + "=" * (-len(page["next"]) % 4)))
    mark, keys = real["f"], real["v"]
    other = "00000000-0000-0000-0000-000000000000"
    broken = [
        "!!",
        "====",
        base64.urlsafe_b64encode(b"not json").decode(),
        base64.urlsafe_b64encode(b"\xff\xfe").decode(),
        pack([]),
        pack(5),
        pack({"f": mark}),
        pack({"f": "other", "v": keys}),
        pack({"f": mark, "v": keys[:2]}),
        pack({"f": mark, "v": "abc"}),
        pack({"f": mark, "v": [0, keys[1], keys[2]]}),
        pack({"f": mark, "v": [keys[0], 5, keys[2]]}),
        pack({"f": mark, "v": [keys[0], keys[1], 5]}),
        pack({"f": mark, "v": [keys[0], "abc", keys[2]]}),
        pack({"f": mark, "v": [keys[0], "NaN", keys[2]]}),
        pack({"f": mark, "v": [keys[0], "Infinity", keys[2]]}),
        pack({"f": mark, "v": [keys[0], "1e400", keys[2]]}),
        pack({"f": mark, "v": [keys[0], keys[1], "not-a-uuid"]}),
        pack({"f": mark, "v": ["abc", keys[1], other]}),
        pack({"f": mark, "v": ["99999999999", keys[1], other]}),
        pack({"f": mark, "v": [None, keys[1], other]}),
        pack({"f": mark, "v": [[], keys[1], other]}),
    ]
    for cursor in broken:
        assert http.get(LIST, params={"after": cursor}).status_code == 422, cursor
    assert http.get(LIST, params={"after": page["next"]}).status_code == 200
    for changed in (
        {"sort": "stage"},
        {"dir": "desc"},
        {"view": "open"},
        {"stage": "search"},
        {"q": "alder"},
    ):
        got = http.get(LIST, params={"after": page["next"], **changed})
        assert got.status_code == 422, changed
    text = http.get(LIST, params={"sort": "property", "limit": 1}).json()["next"]
    raw = json.loads(base64.urlsafe_b64decode(text + "=" * (-len(text) % 4)))
    raw["v"][0] = 7
    assert http.get(LIST, params={"sort": "property", "after": pack(raw)}).status_code == 422


def test_due_today_splits_at_the_end_of_the_staff_day(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    made = book(http, owner)
    tz = zone("Asia/Kolkata")
    now = datetime.now(UTC)
    end = start_of_day(local_date(now, tz) + timedelta(days=1), tz)
    if not timedelta(minutes=2) < end - now:
        return
    state(owner, made["soon"], due_at=end - timedelta(minutes=1))
    state(owner, made["later"], due_at=end + timedelta(minutes=1))
    today = set(ids_of(http.get(LIST, params={"view": "open", "due": "today", "limit": 100})))
    later = set(ids_of(http.get(LIST, params={"view": "open", "due": "later", "limit": 100})))
    assert made["soon"]["id"] in today
    assert made["later"]["id"] not in today
    assert made["later"]["id"] in later
    assert made["soon"]["id"] not in later


RISKS = f"{ORDERS}/budget-risks"


def test_budget_risks_flag_open_orders_behind_a_stage_checkpoint_or_short_of_time(
    served: tuple[FastAPI, TestClient], tenant: UUID, owner: Engine
) -> None:
    http = admin(served, tenant)
    ids = seed(http)
    now = datetime.now(UTC)
    fresh = create(http, ids, received_at=(now - timedelta(hours=5)).isoformat())
    stale = create(http, ids, received_at=(now - timedelta(hours=20)).isoformat())
    gone = create(http, ids, received_at=(now - timedelta(hours=30)).isoformat())
    state(owner, gone, status_code="sent", delivered_at=now)
    found = http.get(RISKS).json()
    assert found["total"] == 1
    [row] = found["rows"]
    assert row["order_id"] == stale["id"]
    assert (row["stage"], row["behind"], row["doomed"]) == ("search", True, True)
    assert row["budget_hours"] == 10.8
    assert row["checkpoint_hours"] == 10.8
    assert row["turnaround_hours"] == 24
    assert row["needs_hours"] == 10.8
    assert row["remaining_hours"] == 4.0
    assert row["short_hours"] == 6.8
    assert row["in_stage_hours"] == 20.0
    assert row["client_code"] == "MGR"
    shares = {
        "search_bps": 0,
        "search_qc_bps": 0,
        "typing_bps": 0,
        "typing_qc_bps": 0,
        "rts_bps": 10000,
    }
    proposed = http.get(RISKS, params=shares).json()
    assert {r["order_id"] for r in proposed["rows"]} == {fresh["id"], stale["id"]}
    other = http.get(RISKS, params={**shares, "product_id": str(UUID(int=7))}).json()
    assert [r["order_id"] for r in other["rows"]] == [stale["id"]]
    own = http.get(RISKS, params={**shares, "product_id": ids["product_id"]}).json()
    assert own["total"] == 2
    wide = http.get(RISKS, params={"buffer_bps": 5000}).json()
    assert wide["total"] == 1
    assert http.get(RISKS, params={"limit": 1}).json()["total"] == 1
    first = http.get(RISKS, params={**shares, "limit": 1}).json()
    assert (first["total"], [r["order_id"] for r in first["rows"]]) == (2, [stale["id"]])
    assert first["rows"][0]["in_stage_hours"] == 20.0
    assert http.get(RISKS, params={"search_bps": 5000}).status_code == 422
    whole = dict.fromkeys(shares, 10000)
    assert http.get(RISKS, params=whole).status_code == 422
    assert http.get(RISKS, params={**shares, "rts_bps": 9999}).status_code == 422
    assert http.get(RISKS, params={"product_id": ids["product_id"]}).status_code == 422
    admin(served, tenant, "orders.view", "orders.view.all")
    assert http.get(RISKS).status_code == 403
