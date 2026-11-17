from dataclasses import dataclass
from typing import Any, override
from uuid import UUID

from fastapi.testclient import TestClient

from tests.assignment.conftest import base, codes, crew, served
from tests.attendance.conftest import Someone
from tests.flows.production import Acting, Desk, add, desk, ok, refused
from tests.flows.test_work_marks import start
from titlecrm.core.catalogue import TEMPLATES, capabilities_from
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity

__all__ = ["base", "crew", "desk", "served"]

DESK = "/api/orders/desk"


@dataclass(frozen=True)
class AsRole(Acting):
    template: str = "processor"

    @override
    def _client(self) -> TestClient:
        app, http = self.served
        grants = TEMPLATES[self.template].grants
        found = Identity(
            self.tenant, UserActor(self.who.account), capabilities_from(grants), granted=grants
        )
        app.dependency_overrides[identity] = lambda: found
        return http


def as_role(desk: Desk, who: Someone | str, template: str) -> AsRole:
    person = desk.crew[who] if isinstance(who, str) else who
    return AsRole(desk.served, desk.tenant, person, template)


def seen_people(http: Acting, **params: str) -> dict[UUID, dict[str, Any]]:
    return {UUID(p["account_id"]): p for p in ok(http.get(DESK, params=params))["people"]}


def accounts(desk: Desk, *names: str) -> set[UUID]:
    return {desk.crew[n].account for n in names}


def test_staff_see_only_themselves(desk: Desk) -> None:
    assert set(seen_people(as_role(desk, "sam", "processor"))) == accounts(desk, "sam")


def test_search_qc_sees_search_people(desk: Desk) -> None:
    seen = set(seen_people(as_role(desk, "quin", "processor")))
    assert seen == accounts(desk, "quin", "sam", "sue")


def test_each_person_is_listed_once(desk: Desk) -> None:
    people = ok(as_role(desk, "quin", "lead").get(DESK))["people"]
    ids = [p["account_id"] for p in people]
    assert len(ids) == len(set(ids))


def test_lead_sees_their_department_and_the_one_it_checks(desk: Desk) -> None:
    seen = set(seen_people(as_role(desk, "quin", "lead")))
    assert seen == accounts(desk, "quin", "quill", "sam", "sue")


def test_admin_sees_everyone(desk: Desk) -> None:
    seen = set(seen_people(as_role(desk, desk.admin, "admin")))
    assert accounts(desk, *desk.crew.people) <= seen


async def test_a_department_out_of_reach_is_refused(desk: Desk) -> None:
    typing = str((await codes(desk.engine, desk.tenant))["typing"])
    search = str((await codes(desk.engine, desk.tenant))["search"])
    refused(
        as_role(desk, "quin", "processor").get(DESK, params={"department_id": typing}),
        403,
        "orders.desk_not_yours",
    )
    narrowed = set(seen_people(as_role(desk, "quin", "processor"), department_id=search))
    assert narrowed == accounts(desk, "sam", "sue")


def test_a_worker_shows_the_order_they_are_on(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    worker = desk.holder(order, "search")
    ok(start(as_role(desk, worker, "processor"), order))
    other = next(n for n in ("sam", "sue") if desk.crew[n] != worker)
    people = seen_people(as_role(desk, "quin", "processor"))
    shown = people[worker.account]
    assert shown["state"] == "working"
    assert shown["working"]["number"] == order["number"]
    assert shown["working"]["stage"] == "search"
    assert shown["working"]["address"].startswith(order["property_street"])
    assert people[desk.crew[other].account]["state"] == "off"
    assert shown["last_action"] is not None


def test_the_desk_never_shows_fees(desk: Desk) -> None:
    order = add(desk.as_(desk.admin), desk.ids)
    ok(start(as_role(desk, desk.holder(order, "search"), "processor"), order))
    body = ok(as_role(desk, desk.admin, "admin").get(DESK))

    def keys(value: Any) -> set[str]:
        if isinstance(value, dict):
            return set(value) | {k for v in value.values() for k in keys(v)}
        if isinstance(value, list):
            return {k for v in value for k in keys(v)}
        return set()

    assert not [k for k in keys(body) if "fee" in k or "price" in k]
