import re
from uuid import UUID, uuid7

from fastapi import FastAPI
from fastapi.testclient import TestClient

from tests.orders.test_orders import ALL, ORDERS, PEOPLE, served, staff
from titlecrm.core.context import UserActor
from titlecrm.core.dependencies import Identity, identity

__all__ = ["served", "staff"]
PARAM = re.compile(r"\{[^}]+\}")
MEMBER_READS = ["GET /api/permissions/catalogue -> 200", "GET /api/appearance -> 200"]


def test_a_signed_in_person_without_capabilities_gets_nothing_from_any_route(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    app, http = served
    nobody = Identity(tenant, UserActor(PEOPLE[tenant]), frozenset())
    app.dependency_overrides[identity] = lambda: nobody
    answered: list[str] = []
    tried = 0
    for template, operations in app.openapi()["paths"].items():
        if not template.startswith("/api/") or template.startswith(
            ("/api/auth/", "/api/platform/")
        ):
            continue
        path = PARAM.sub(str(uuid7()), template)
        for method in operations:
            label = f"{method.upper()} {template}"
            status = http.request(method, path, json={}).status_code
            tried += 1
            if 200 <= status < 300:
                answered.append(f"{label} -> {status}")
    assert answered == MEMBER_READS
    assert tried > 250
    everything = Identity(tenant, UserActor(PEOPLE[tenant]), frozenset(ALL))
    app.dependency_overrides[identity] = lambda: everything
    assert http.get(ORDERS).status_code == 200
