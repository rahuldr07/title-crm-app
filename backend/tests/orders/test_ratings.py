from datetime import UTC, datetime, timedelta
from decimal import Decimal
from itertools import count
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.orders.test_orders import ALL, ORDERS, create, move, seed, served
from tests.permissions.conftest import person
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity

RATE = "quality.rate"
VIEW = "quality.view"
OWN = "quality.own"
OPS = (
    "orders.view",
    "orders.view.all",
    "orders.create",
    "orders.move",
    "orders.move.own",
    "clients.manage",
    "rates.manage",
)
SETUP = tuple(ALL)
__all__ = ["served"]
CODES = count(1)
GOOD = {"accuracy": 5, "completeness": 5, "format": 5}
WRONG = "Vesting deed date, page 2"


class Crew:
    def __init__(self, searcher: UUID, checker: UUID, typist: UUID, typing_checker: UUID) -> None:
        self.searcher = searcher
        self.checker = checker
        self.typist = typist
        self.typing_checker = typing_checker


@pytest.fixture
async def crew(company_engine: AsyncEngine, tenant: UUID) -> Crew:
    return Crew(*[await person(company_engine, tenant) for _ in range(4)])


def acting(
    served: tuple[FastAPI, TestClient], tenant: UUID, who: UUID, *capabilities: str
) -> TestClient:
    app, http = served
    held = Identity(
        tenant,
        UserActor(who),
        frozenset((*capabilities, "orders.view.all", "orders.move.own", "quality.rate.own")),
    )
    app.dependency_overrides[identity] = lambda: held
    return http


def rate(
    http: TestClient, order: dict[str, Any], stage: str = "search", **scores: int | str | None
) -> Any:
    return http.post(
        f"{ORDERS}/{order['id']}/ratings/rate", json={"stage": stage, **GOOD, **scores}
    )


def advance(
    served: tuple[FastAPI, TestClient],
    tenant: UUID,
    who: UUID,
    order: dict[str, Any],
    to: str,
) -> dict[str, Any]:
    http = acting(served, tenant, who, *OPS)
    moved = move(http, order, to)
    assert moved.status_code == 200, moved.text
    return {**order, **moved.json()}


def up_to_search_qc(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew, **made: Any
) -> dict[str, Any]:
    setup = acting(served, tenant, crew.searcher, *SETUP)
    order = create(setup, seed(setup, code=f"C{next(CODES)}"), **made)
    order = advance(served, tenant, crew.searcher, order, "wip")
    return advance(served, tenant, crew.searcher, order, "search_qc")


def through_typing(served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew) -> dict[str, Any]:
    order = up_to_search_qc(served, tenant, crew)
    assert rate(acting(served, tenant, crew.checker, RATE), order).status_code == 200
    order = advance(served, tenant, crew.checker, order, "typing")
    order = advance(served, tenant, crew.typist, order, "typing_qc")
    assert (
        rate(acting(served, tenant, crew.typing_checker, RATE), order, "typing").status_code == 200
    )
    return order


def test_a_qc_person_rates_the_searcher_and_the_pairing_is_stored(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    http = acting(served, tenant, crew.checker, RATE, "orders.view", "orders.view.all")
    made = rate(http, order, accuracy=5, completeness=4, format=4, note="Index spelling")
    assert made.status_code == 200, made.text
    body = made.json()
    assert (body["rated_id"], body["rater_id"]) == (str(crew.searcher), str(crew.checker))
    assert (body["overall"], body["defect"], body["lowest_criterion"]) == (
        "4.33",
        False,
        "completeness",
    )
    assert (body["revision"], body["revisions"], body["note"]) == (1, [], "Index spelling")
    listed = http.get(f"{ORDERS}/{order['id']}/ratings").json()
    assert [r["stage"] for r in listed] == ["search"]
    events = http.get(f"{ORDERS}/{order['id']}").json()["events"]
    assert events[-1]["kind"] == "rated"
    assert events[-1]["data"]["overall"] == "4.33"


def test_three_or_below_on_a_criterion_is_stored_as_a_defect(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    made = rate(acting(served, tenant, crew.checker, RATE), order, format=3, note=WRONG).json()
    assert (made["defect"], made["lowest_criterion"], made["overall"]) == (True, "format", "4.33")


def post_rating(http: TestClient, order: dict[str, Any], **body: Any) -> Any:
    return http.post(f"{ORDERS}/{order['id']}/ratings/rate", json={"stage": "search", **body})


def test_one_score_is_stored_in_every_criterion(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    made = post_rating(acting(served, tenant, crew.checker, RATE), order, score=4)
    assert made.status_code == 200, made.text
    body = made.json()
    assert body["score"] == body["accuracy"] == body["completeness"] == body["format"] == 4
    assert (body["overall"], body["defect"]) == ("4.00", False)


def test_three_criteria_still_rate_with_the_least(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    made = rate(
        acting(served, tenant, crew.checker, RATE),
        order,
        accuracy=5,
        completeness=2,
        format=4,
        note=WRONG,
    )
    assert (made.json()["score"], made.json()["defect"]) == (2, True)


def test_score_and_criteria_together_are_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    http = acting(served, tenant, crew.checker, RATE)
    assert rate(http, order, score=4).status_code == 422
    assert post_rating(http, order, score=4, accuracy=4).status_code == 422
    assert post_rating(http, order).status_code == 422
    assert post_rating(http, order, score=6).status_code == 422
    assert (
        "Send one score, or all three criteria." in post_rating(http, order, score=4, format=4).text
    )


def test_the_person_who_worked_the_stage_cannot_rate_it(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    http = acting(served, tenant, crew.searcher, RATE)
    assert problem(rate(http, order)) == (403, "quality.self_rating")


def test_a_rating_needs_the_capability_and_finished_work(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    setup = acting(served, tenant, crew.searcher, *SETUP)
    fresh = create(setup, seed(setup, code=f"C{next(CODES)}"))
    assert problem(rate(acting(served, tenant, crew.checker, RATE), fresh)) == (
        409,
        "quality.nothing_to_rate",
    )
    order = up_to_search_qc(served, tenant, crew)
    assert problem(rate(acting(served, tenant, crew.checker, VIEW, OWN), order)) == (
        403,
        "quality.not_qc_holder",
    )


def test_scores_outside_one_to_five_are_invalid(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    http = acting(served, tenant, crew.checker, RATE)
    assert rate(http, order, accuracy=0).status_code == 422
    assert rate(http, order, accuracy=6).status_code == 422
    assert (
        http.post(
            f"{ORDERS}/{order['id']}/ratings/rate", json={"stage": "search", "accuracy": 5}
        ).status_code
        == 422
    )


def test_a_second_rating_revises_and_keeps_the_history(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    http = acting(served, tenant, crew.checker, RATE, "orders.view", "orders.view.all")
    rate(http, order, accuracy=2, completeness=2, format=2, note=WRONG)
    again = rate(http, order, accuracy=4, completeness=4, format=4, note="Second look").json()
    assert (again["revision"], again["overall"], again["defect"]) == (2, "4.00", False)
    assert [(r["revision"], r["score"], r["defect"]) for r in again["revisions"]] == [(1, 2, True)]
    assert len(http.get(f"{ORDERS}/{order['id']}/ratings").json()) == 1


def test_one_rating_per_order_and_stage_is_enforced_by_the_database(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew, owner: Engine
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order)
    with pytest.raises(IntegrityError), owner.begin() as db:
        db.execute(
            text(
                "INSERT INTO order_ratings (id, tenant_id, order_id, stage, rated_id, rater_id,"
                " accuracy, completeness, format, score, overall, defect, rated_at)"
                " SELECT gen_random_uuid(), tenant_id, order_id, stage, rated_id, rater_id,"
                " accuracy, completeness, format, score, overall, defect, rated_at"
                " FROM order_ratings"
            )
        )


def test_the_database_refuses_a_self_rating_and_a_score_of_six(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew, owner: Engine
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order)
    for change in (
        text("UPDATE order_ratings SET rater_id = rated_id"),
        text("UPDATE order_ratings SET accuracy = 6"),
        text("UPDATE order_ratings SET score = 6"),
        text("UPDATE order_ratings SET score = NULL"),
    ):
        with pytest.raises(IntegrityError), owner.begin() as db:
            db.execute(change)


def test_the_qc_stage_cannot_finish_without_a_rating(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    http = acting(served, tenant, crew.checker, *OPS)
    assert problem(move(http, order, "typing")) == (409, "quality.rating_required")
    still = http.get(f"{ORDERS}/{order['id']}").json()
    assert still["status"] == "search_qc"
    assert {s["stage"]: s["status"] for s in still["stages"]}["search_qc"] == "in_progress"


def test_someone_else_finishing_the_qc_stage_does_not_use_the_raters_rating(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order)
    other = acting(served, tenant, crew.typist, *OPS)
    assert problem(move(other, order, "typing")) == (409, "quality.rating_required")
    assert advance(served, tenant, crew.checker, order, "typing")["status"] == "typing"


def test_a_rating_of_one_searcher_does_not_clear_a_stage_finished_by_another(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order)
    back = advance(served, tenant, crew.checker, order, "search")
    redo = advance(served, tenant, crew.typist, back, "wip")
    redo = advance(served, tenant, crew.typist, redo, "search_qc")
    http = acting(served, tenant, crew.checker, *OPS)
    assert problem(move(http, redo, "typing")) == (409, "quality.rating_required")
    revised = rate(acting(served, tenant, crew.checker, RATE), redo).json()
    assert (revised["rated_id"], revised["revision"]) == (str(crew.typist), 2)
    assert advance(served, tenant, crew.checker, redo, "typing")["status"] == "typing"


def test_an_order_with_both_ratings_goes_through_to_sent(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = through_typing(served, tenant, crew)
    order = advance(served, tenant, crew.typing_checker, order, "rts")
    order = advance(served, tenant, crew.typist, order, "upload")
    assert advance(served, tenant, crew.typist, order, "sent")["status"] == "sent"


def test_sending_is_refused_when_a_rating_is_missing(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew, owner: Engine
) -> None:
    order = through_typing(served, tenant, crew)
    order = advance(served, tenant, crew.typing_checker, order, "rts")
    order = advance(served, tenant, crew.typist, order, "upload")
    with owner.begin() as db:
        db.execute(text("DELETE FROM order_rating_revisions"))
        db.execute(text("DELETE FROM order_ratings WHERE stage = 'typing'"))
    http = acting(served, tenant, crew.typist, *OPS)
    refused = problem(move(http, order, "sent"))
    assert refused == (409, "quality.rating_required")
    assert http.get(f"{ORDERS}/{order['id']}").json()["status"] == "upload"


def test_a_company_may_switch_the_requirement_off(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    setup = acting(served, tenant, crew.searcher, *SETUP)
    assert setup.get("/api/quality/settings").json() == {
        "rating_required": True,
        "defect_threshold": 3,
    }
    off = setup.post("/api/quality/settings/change", json={"rating_required": False})
    assert off.json()["rating_required"] is False
    order = create(setup, seed(setup, code=f"C{next(CODES)}"))
    for to in ("wip", "search_qc", "typing"):
        order = advance(served, tenant, crew.searcher, order, to)
    assert order["status"] == "typing"


def test_the_defect_line_setting_changes_what_counts_as_a_defect(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    setup = acting(served, tenant, crew.searcher, *SETUP)
    assert (
        setup.post("/api/quality/settings/change", json={"defect_threshold": 5}).status_code == 422
    )
    assert (
        setup.post("/api/quality/settings/change", json={"defect_threshold": 4}).status_code == 200
    )
    order = up_to_search_qc(served, tenant, crew)
    made = rate(acting(served, tenant, crew.checker, RATE), order, format=4, note=WRONG).json()
    assert made["defect"] is True


def test_settings_need_workflow_capabilities(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    http = acting(served, tenant, crew.searcher, OWN)
    assert problem(http.get("/api/quality/settings")) == (403, "permissions.missing")
    assert problem(http.post("/api/quality/settings/change", json={})) == (
        403,
        "permissions.missing",
    )


def figures(row: dict[str, Any]) -> tuple[Any, ...]:
    return (
        row["count"],
        row["accuracy"],
        row["completeness"],
        row["format"],
        row["overall"],
        row["score"],
        row["defects"],
        row["defect_rate"],
    )


def test_the_statistics_math_for_three_ratings(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    first = up_to_search_qc(served, tenant, crew)
    for scores in ((5, 4, 3), (4, 4, 5), (3, 5, 4)):
        order = first if scores == (5, 4, 3) else up_to_search_qc(served, tenant, crew)
        rate(
            acting(served, tenant, crew.checker, RATE),
            order,
            accuracy=scores[0],
            completeness=scores[1],
            format=scores[2],
            note=WRONG if min(scores) <= 3 else None,
        )
    http = acting(served, tenant, crew.checker, VIEW, OWN)
    people = http.get("/api/quality/people").json()
    assert len(people) == 1
    assert figures(people[0]) == (3, "4.00", "4.33", "4.00", "4.11", "3.33", 2, "66.67")
    departments = http.get("/api/quality/departments").json()
    assert [(d["department"], d["count"], d["overall"]) for d in departments] == [
        ("search", 3, "4.11")
    ]
    clients = http.get("/api/quality/clients").json()
    assert sum(c["count"] for c in clients) == 3
    assert all(Decimal(c["overall"]) > 0 for c in clients)


def test_figures_average_the_score(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    for score in (5, 2):
        order = up_to_search_qc(served, tenant, crew)
        assert (
            post_rating(
                acting(served, tenant, crew.checker, RATE), order, score=score, note=WRONG
            ).status_code
            == 200
        )
    http = acting(served, tenant, crew.checker, VIEW, OWN)
    person = http.get("/api/quality/people").json()[0]
    assert (person["score"], person["overall"], person["defects"]) == ("3.50", "3.50", 1)
    entries = http.get("/api/quality/entries").json()
    assert sorted(entry["score"] for entry in entries) == [2, 5]


def test_statistics_split_search_and_typing_departments(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    through_typing(served, tenant, crew)
    http = acting(served, tenant, crew.checker, VIEW, OWN)
    departments = {d["department"]: d for d in http.get("/api/quality/departments").json()}
    assert set(departments) == {"search", "typing"}
    only = http.get("/api/quality/departments", params={"stage": "typing"}).json()
    assert [d["department"] for d in only] == ["typing"]
    people = {p["person_id"] for p in http.get("/api/quality/people").json()}
    assert people == {str(crew.searcher), str(crew.typist)}


def test_a_date_range_includes_whole_staff_days(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order)
    http = acting(served, tenant, crew.checker, VIEW, OWN)
    today = datetime.now(UTC).date()
    inside = http.get(
        "/api/quality/people",
        params={
            "since": (today - timedelta(days=1)).isoformat(),
            "until": (today + timedelta(days=1)).isoformat(),
        },
    ).json()
    assert len(inside) == 1
    past = http.get(
        "/api/quality/people",
        params={"since": "2020-01-01", "until": "2020-01-31"},
    ).json()
    assert past == []
    future = http.get(
        "/api/quality/departments", params={"since": (today + timedelta(days=2)).isoformat()}
    )
    assert future.json() == []


def test_staff_see_only_their_own_statistics_and_viewers_see_all(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    through_typing(served, tenant, crew)
    mine = acting(served, tenant, crew.searcher, OWN)
    seen = mine.get("/api/quality/people").json()
    assert [p["person_id"] for p in seen] == [str(crew.searcher)]
    assert problem(mine.get("/api/quality/people", params={"person_id": str(crew.typist)})) == (
        403,
        "permissions.missing",
    )
    entries = mine.get("/api/quality/entries").json()
    assert {e["rated_id"] for e in entries} == {str(crew.searcher)}
    assert problem(mine.get("/api/quality/departments")) == (403, "permissions.missing")
    assert problem(mine.get("/api/quality/clients")) == (403, "permissions.missing")
    wide = acting(served, tenant, crew.checker, VIEW, OWN)
    everyone = wide.get("/api/quality/people").json()
    assert {p["person_id"] for p in everyone} == {str(crew.searcher), str(crew.typist)}
    one = wide.get("/api/quality/people", params={"person_id": str(crew.typist)}).json()
    assert [p["person_id"] for p in one] == [str(crew.typist)]
    both = wide.get("/api/quality/entries").json()
    assert len(both) == 2
    first = wide.get("/api/quality/entries", params={"limit": 1}).json()
    cursor = {"before_at": first[0]["rated_at"], "before_id": first[0]["id"]}
    rest = wide.get("/api/quality/entries", params=cursor).json()
    assert [e["id"] for e in first + rest] == [e["id"] for e in both]
    assert wide.get("/api/quality/entries", params={"before_id": both[0]["id"]}).status_code == 422


def test_statistics_need_a_quality_capability(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    http = acting(served, tenant, crew.searcher, "orders.view", "orders.view.all")
    for path in ("people", "departments", "clients", "entries"):
        assert problem(http.get(f"/api/quality/{path}")) == (403, "permissions.missing")


def test_a_range_outside_the_calendar_is_refused_not_a_crash(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    http = acting(
        served,
        tenant,
        crew.checker,
        "quality.view",
        "quality.own",
        "orders.view",
        "orders.view.all",
    )
    for path in ("people", "departments", "clients", "entries"):
        for since in ("0001-01-01", "9999-12-31"):
            assert http.get(f"/api/quality/{path}", params={"since": since}).status_code == 422
        assert http.get(f"/api/quality/{path}", params={"since": "2026-01-01"}).status_code == 200


def test_entries_carry_the_defect_flag_the_weakest_criterion_and_the_order(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order, completeness=2, note="Open mortgage")
    http = acting(served, tenant, crew.checker, VIEW, OWN)
    (entry,) = http.get("/api/quality/entries").json()
    assert (entry["order_number"], entry["defect"], entry["lowest_criterion"]) == (
        order["number"],
        True,
        "completeness",
    )
    assert (entry["note"], entry["overall"], entry["rater_id"]) == (
        "Open mortgage",
        "4.00",
        str(crew.checker),
    )


def test_a_company_cannot_see_or_rate_another_companys_orders(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew, other_tenant: UUID
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    rate(acting(served, tenant, crew.checker, RATE), order)
    stranger = acting(
        served, other_tenant, crew.checker, RATE, VIEW, OWN, "orders.view", "orders.view.all"
    )
    assert problem(rate(stranger, order)) == (404, "orders.not_found")
    assert problem(stranger.get(f"{ORDERS}/{order['id']}/ratings")) == (404, "orders.not_found")
    assert stranger.get("/api/quality/people").json() == []
    assert stranger.get("/api/quality/departments").json() == []
    assert stranger.get("/api/quality/clients").json() == []
    assert stranger.get("/api/quality/entries").json() == []


def test_rating_a_canceled_order_is_refused(
    served: tuple[FastAPI, TestClient], tenant: UUID, crew: Crew
) -> None:
    order = up_to_search_qc(served, tenant, crew)
    cancel = acting(served, tenant, crew.searcher, "orders.cancel")
    done = cancel.post(
        f"{ORDERS}/{order['id']}/cancel",
        json={"expected_status": "search_qc", "lock_version": order["lock_version"], "reason": "x"},
    )
    assert done.status_code == 200, done.text
    assert problem(rate(acting(served, tenant, crew.checker, RATE), order)) == (
        409,
        "orders.locked",
    )
