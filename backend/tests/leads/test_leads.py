import asyncio
from collections import Counter
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision
from tests.core.test_dependencies import serve
from tests.permissions.conftest import person
from titlecrm.core.catalogue import TEMPLATES, capabilities_from
from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext, Scope, UserActor
from titlecrm.core.database import transaction
from titlecrm.core.dependencies import Identity, identity
from titlecrm.core.errors import Problem
from titlecrm.main import create_app
from titlecrm.modules.clients.models import Client
from titlecrm.modules.leads import queries, service
from titlecrm.modules.leads.models import LeadConversion
from titlecrm.modules.leads.schemas import LeadFilter, LeadWin

PEOPLE: dict[UUID, UUID] = {}
LEADS = "/api/leads"
ALL = ("leads.view", "leads.manage", "clients.manage", "clients.view", "pricing")


@pytest.fixture(autouse=True)
async def staff(company_engine: AsyncEngine, tenant: UUID) -> None:
    PEOPLE[tenant] = await person(company_engine, tenant)


@pytest.fixture
def served(app_url: str, monkeypatch: pytest.MonkeyPatch) -> Iterator[tuple[FastAPI, TestClient]]:
    app = create_app()
    with serve(app, app_url, monkeypatch) as http:
        yield app, http
    settings.cache_clear()


def admin(served: tuple[FastAPI, TestClient], tenant: UUID, *capabilities: str) -> TestClient:
    app, http = served
    who = Identity(tenant, UserActor(PEOPLE[tenant]), frozenset(capabilities or ALL))
    app.dependency_overrides[identity] = lambda: who
    return http


def lead_body(name: str = "Acme Title", **extra: Any) -> dict[str, Any]:
    return {
        "company_name": name,
        "first_note": "Met at the conference",
        "contacts": [{"full_name": "Dana Li", "email": "Dana@Acme.example", "role": "Owner"}],
        **extra,
    }


def make(http: TestClient, name: str = "Acme Title", **extra: Any) -> dict[str, Any]:
    made = http.post(f"{LEADS}/add", json=lead_body(name, **extra))
    assert made.status_code == 201, made.text
    return made.json()


def test_creating_a_lead_keeps_contacts_and_the_first_note(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http, expected_value="12500.50", next_follow_up_on="2026-12-01")
    assert made["status"] == "new"
    assert made["expected_value"] == "12500.50"
    assert made["staleness"] == "ok"
    assert made["days_idle"] == 0
    assert made["contacts"][0]["email"] == "dana@acme.example"
    assert made["contacts"][0]["is_main"] is True
    assert [a["summary"] for a in made["activities"]] == ["Met at the conference"]
    assert made["client_id"] is None


def test_logging_an_activity_moves_a_new_lead_to_contacted(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http)
    logged = http.post(
        f"{LEADS}/{made['id']}/activities/add", json={"kind": "call", "summary": "Rang Dana"}
    )
    assert logged.status_code == 201
    assert logged.json()["status"] == "contacted"
    assert logged.json()["activities"][0]["kind"] == "call"
    future = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    refused = http.post(
        f"{LEADS}/{made['id']}/activities/add", json={"summary": "x", "occurred_at": future}
    )
    assert problem(refused) == (422, "leads.activity_in_future")


def test_validation_refuses_an_unreachable_contact_and_two_main_contacts(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    bare = lead_body(contacts=[{"role": "Owner"}])
    assert http.post(f"{LEADS}/add", json=bare).status_code == 422
    two = lead_body(
        contacts=[{"full_name": "A", "is_main": True}, {"full_name": "B", "is_main": True}]
    )
    assert http.post(f"{LEADS}/add", json=two).status_code == 422
    badmail = lead_body(contacts=[{"full_name": "A", "email": "nope"}])
    assert http.post(f"{LEADS}/add", json=badmail).status_code == 422


def test_contacts_can_be_added_changed_and_removed_with_one_main(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http)
    first = made["contacts"][0]["id"]
    second = http.post(
        f"{LEADS}/{made['id']}/contacts/add", json={"full_name": "Eli", "is_main": True}
    ).json()
    detail = http.get(f"{LEADS}/{made['id']}").json()
    assert [c["is_main"] for c in detail["contacts"]] == [True, False]
    assert detail["main_contact"]["id"] == second["id"]
    changed = http.post(
        f"{LEADS}/{made['id']}/contacts/{first}/change", json={"phone": "+15550100"}
    )
    assert changed.json()["phone"] == "+15550100"
    assert http.post(f"{LEADS}/{made['id']}/contacts/{second['id']}/remove").status_code == 204
    detail = http.get(f"{LEADS}/{made['id']}").json()
    assert [(c["id"], c["is_main"]) for c in detail["contacts"]] == [(first, True)]
    last = http.post(f"{LEADS}/{made['id']}/contacts/{first}/remove")
    assert problem(last) == (409, "leads.last_contact")


def test_losing_needs_a_reason_and_a_lost_lead_can_be_reopened(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http)
    assert http.post(f"{LEADS}/{made['id']}/lose", json={"reason": ""}).status_code == 422
    lost = http.post(f"{LEADS}/{made['id']}/lose", json={"reason": "Went with a competitor"})
    assert lost.json()["status"] == "lost"
    assert lost.json()["lost_reason"] == "Went with a competitor"
    assert lost.json()["needs_follow_up"] is False
    win = http.post(f"{LEADS}/{made['id']}/win", json={"client_code": "ACME"})
    assert problem(win) == (409, "leads.lost")
    reopened = http.post(f"{LEADS}/{made['id']}/change", json={"status": "interested"})
    assert reopened.json()["status"] == "interested"
    assert reopened.json()["lost_reason"] is None


def test_winning_creates_one_client_and_a_second_win_is_a_409(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http)
    won = http.post(f"{LEADS}/{made['id']}/win", json={"client_code": "ACME"})
    assert won.status_code == 200, won.text
    assert won.json()["status"] == "won"
    client_id = won.json()["client_id"]
    client = http.get(f"/api/clients/{client_id}").json()
    assert (client["code"], client["name"]) == ("ACME", "Acme Title")
    again = http.post(f"{LEADS}/{made['id']}/win", json={"client_code": "ACM2"})
    assert problem(again) == (409, "leads.already_won")
    assert len(http.get("/api/clients").json()) == 1
    assert problem(http.post(f"{LEADS}/{made['id']}/change", json={"status": "new"})) == (
        409,
        "leads.already_won",
    )


def test_a_taken_client_code_rolls_the_whole_win_back(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    http.post("/api/clients/add", json={"code": "ACME", "name": "Existing"})
    made = make(http)
    refused = http.post(f"{LEADS}/{made['id']}/win", json={"client_code": "ACME"})
    assert problem(refused) == (409, "clients.code_taken")
    after = http.get(f"{LEADS}/{made['id']}").json()
    assert (after["status"], after["client_id"]) == ("new", None)


def test_winning_also_needs_the_clients_permission(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant, "leads.view", "leads.manage")
    made = make(http)
    refused = http.post(f"{LEADS}/{made['id']}/win", json={"client_code": "ACME"})
    assert problem(refused) == (403, "permissions.missing")


@pytest.mark.concurrency
async def test_a_lead_won_twice_at_once_makes_exactly_one_client(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http)
    lead_id = UUID(made["id"])

    async def win(gate: asyncio.Barrier, code: str) -> str:
        who = RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(PEOPLE[tenant]),
            tenant_id=tenant,
            capabilities=frozenset(ALL),
        )
        try:
            async with transaction(company_engine, who) as scoped:
                await gate.wait()
                await service.win_lead(scoped, lead_id, LeadWin(client_code=code))
        except Problem as error:
            return error.code
        return "won"

    gate = asyncio.Barrier(4)
    outcomes = await asyncio.gather(*(win(gate, f"RC{n}") for n in range(4)))
    assert sorted(outcomes) == ["leads.already_won"] * 3 + ["won"]
    reader = RequestContext(scope=Scope.TENANT, actor=UserActor(PEOPLE[tenant]), tenant_id=tenant)
    async with transaction(company_engine, reader, read_only=True) as scoped:
        assert await scoped.db.scalar(select(func.count()).select_from(Client)) == 1
        assert await scoped.db.scalar(select(func.count()).select_from(LeadConversion)) == 1


async def test_staleness_and_follow_up_are_computed_at_read_time(
    served: tuple[FastAPI, TestClient], company_engine: AsyncEngine, tenant: UUID
) -> None:
    http = admin(served, tenant)
    fresh = make(http, "Fresh Co")
    flagged = make(http, "Flagged Co", flagged=True)
    resting = make(http, "Resting Co", status="not_now")
    due = make(http, "Due Co", next_follow_up_on="2020-01-01", owner_id=str(PEOPLE[tenant]))
    base = datetime.now(UTC)

    async def read(days: int) -> dict[str, Any]:
        who = RequestContext(
            scope=Scope.TENANT,
            actor=UserActor(PEOPLE[tenant]),
            tenant_id=tenant,
            capabilities=frozenset(ALL),
            now=base + timedelta(days=days, hours=1),
        )
        async with transaction(company_engine, who, read_only=True) as scoped:
            shown = await queries.leads(scoped, LeadFilter())
            count = await queries.follow_up_count(scoped)
            due = await queries.leads(scoped, LeadFilter(needs_follow_up=True))
            owners = await queries.follow_ups_by_owner(scoped)
        assert {s.id for s in due} == {s.id for s in shown if s.needs_follow_up}
        assert {f.owner_id: f.count for f in owners} == Counter(
            s.owner_id for s in shown if s.needs_follow_up
        )
        return {s.company_name: s for s in shown} | {"count": count.count}

    now = await read(0)
    assert now["Fresh Co"].staleness == "ok"
    assert now["Fresh Co"].needs_follow_up is False
    assert now["Flagged Co"].needs_follow_up is True
    assert now["Due Co"].needs_follow_up is True
    assert now["count"] == 2
    warn = await read(14)
    assert (warn["Fresh Co"].staleness, warn["Fresh Co"].days_idle) == ("warn", 14)
    assert warn["Resting Co"].staleness == "ok"
    assert warn["count"] == 4 - 1
    bad = await read(30)
    assert bad["Fresh Co"].staleness == "bad"
    assert bad["Resting Co"].needs_follow_up is False
    assert {fresh["id"], flagged["id"], resting["id"], due["id"]}


def test_the_thresholds_are_a_setting(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant)
    assert http.get(f"{LEADS}/settings").json() == {"stale_warn_days": 14, "stale_bad_days": 30}
    saved = http.post(f"{LEADS}/settings/change", json={"stale_warn_days": 3, "stale_bad_days": 5})
    assert saved.json() == {"stale_warn_days": 3, "stale_bad_days": 5}
    assert http.get(f"{LEADS}/settings").json()["stale_warn_days"] == 3
    bad = http.post(f"{LEADS}/settings/change", json={"stale_warn_days": 5, "stale_bad_days": 5})
    assert bad.status_code == 422


def test_the_follow_up_count_is_served_for_the_badge(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    make(http, "A", flagged=True)
    make(http, "B")
    assert http.get(f"{LEADS}/follow-ups/count").json() == {"count": 1}
    only = http.get(LEADS, params={"needs_follow_up": True}).json()
    assert [row["company_name"] for row in only] == ["A"]
    assert http.get(LEADS, params={"q": "A"}).status_code == 422


def test_the_list_pages_newest_first_and_filters_follow_ups_in_the_query(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    make(http, "A", flagged=True)
    make(http, "B")
    make(http, "C")
    page = http.get(LEADS, params={"limit": 2}).json()
    assert [row["company_name"] for row in page] == ["C", "B"]
    cursor = {"before_at": page[-1]["created_at"], "before_id": page[-1]["id"]}
    rest = http.get(LEADS, params={"limit": 2, **cursor}).json()
    assert [row["company_name"] for row in rest] == ["A"]
    quiet = http.get(LEADS, params={"needs_follow_up": False}).json()
    assert [row["company_name"] for row in quiet] == ["C", "B"]
    assert http.get(LEADS, params={"before_id": page[-1]["id"]}).status_code == 422
    assert http.get(LEADS, params={"limit": 201}).status_code == 422


CSV_HEAD = (
    "company_name,location_note,status,owner_email,expected_value,next_follow_up_on,"
    "contact_name,contact_email,contact_phone,contact_role,note\n"
)


def test_import_dry_run_reports_each_bad_row_and_writes_nothing(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    make(http, "Existing Co")
    rows = (
        CSV_HEAD
        + "Good One,Albany,new,,100.00,2026-12-01,Pat,pat@good.example,,Owner,Cold call\n"
        + ",Albany,new,,,,Pat,,,,Missing name\n"
        + "Bad Mail,,new,,,,Pat,not-an-email,,,Hello\n"
        + "Bad Status,,sleeping,,,,Pat,,,,Hello\n"
        + "Bad Money,,new,,12.345,,Pat,,,,Hello\n"
        + "No Contact,,new,,,,,,,,Hello\n"
        + "No Note,,new,,,,Pat,,,,\n"
        + "Existing Co,,new,,,,Pat,,,,Hello\n"
        + "Ghost Owner,,new,ghost@nowhere.example,,,Pat,,,,Hello\n"
        + "Good One,,new,,,,Pat,,,,Repeated\n"
    )
    report = http.post(f"{LEADS}/import", json={"csv": rows}).json()
    assert (report["dry_run"], report["rows"], report["valid"], report["created"]) == (
        True,
        10,
        1,
        0,
    )
    by_row = {p["row"]: p["errors"] for p in report["problems"]}
    assert sorted(by_row) == [3, 4, 5, 6, 7, 8, 9, 10, 11]
    assert any("company_name" in e for e in by_row[3])
    assert any("email" in e for e in by_row[4])
    assert any("status" in e for e in by_row[5])
    assert any("expected_value" in e for e in by_row[6])
    assert any("contacts" in e for e in by_row[7])
    assert any("first_note" in e for e in by_row[8])
    assert any("already exists" in e for e in by_row[9])
    assert any("owner_email" in e for e in by_row[10])
    assert any("repeated" in e for e in by_row[11])
    assert len(http.get(LEADS).json()) == 1


def test_import_commit_creates_leads_only_when_every_row_is_valid(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    good = (
        CSV_HEAD
        + "One Co,,new,,1000.00,,Pat,pat@one.example,,,First touch\n"
        + "Two Co,,interested,,,2026-12-31,Sam,,555,Buyer,Second touch\n"
    )
    done = http.post(f"{LEADS}/import", json={"csv": good, "dry_run": False}).json()
    assert (done["created"], done["problems"]) == (2, [])
    shown = {row["company_name"]: row for row in http.get(LEADS).json()}
    assert shown["One Co"]["expected_value"] == "1000.00"
    assert shown["Two Co"]["status"] == "interested"
    assert shown["Two Co"]["next_follow_up_on"] == "2026-12-31"
    bad = good.replace("One Co", "Three Co") + "Broken,,new,,,,,,,,x\n"
    refused = http.post(f"{LEADS}/import", json={"csv": bad, "dry_run": False})
    assert problem(refused) == (409, "leads.import_has_problems")
    assert len(http.get(LEADS).json()) == 2


def test_import_refuses_a_file_without_the_required_columns(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    refused = http.post(f"{LEADS}/import", json={"csv": "name,city\nA,B\n"})
    assert problem(refused) == (422, "leads.import_header")


def test_leads_of_another_company_are_invisible(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = admin(served, tenant)
    mine = make(http, "Mine Co")
    other = asyncio.run(provision(company_engine))
    PEOPLE[other] = asyncio.run(person(company_engine, other))
    http = admin(served, other)
    assert http.get(LEADS).json() == []
    assert problem(http.get(f"{LEADS}/{mine['id']}")) == (404, "leads.not_found")
    assert problem(http.post(f"{LEADS}/{mine['id']}/lose", json={"reason": "x"})) == (
        404,
        "leads.not_found",
    )
    assert http.get(f"{LEADS}/follow-ups/count").json() == {"count": 0}


def test_every_route_needs_its_capability(served: tuple[FastAPI, TestClient], tenant: UUID) -> None:
    http = admin(served, tenant)
    made = make(http)
    lid = made["id"]
    cid = made["contacts"][0]["id"]
    reading = admin(served, tenant, "leads.view")
    assert reading.get(LEADS).status_code == 200
    assert reading.get(f"{LEADS}/{lid}").status_code == 200
    assert reading.get(f"{LEADS}/follow-ups/count").status_code == 200
    writes = [
        (f"{LEADS}/add", lead_body("Z")),
        (f"{LEADS}/{lid}/change", {"notes": "x"}),
        (f"{LEADS}/{lid}/activities/add", {"summary": "x"}),
        (f"{LEADS}/{lid}/contacts/add", {"full_name": "x"}),
        (f"{LEADS}/{lid}/contacts/{cid}/change", {"role": "x"}),
        (f"{LEADS}/{lid}/contacts/{cid}/remove", None),
        (f"{LEADS}/{lid}/win", {"client_code": "ZZ"}),
        (f"{LEADS}/{lid}/lose", {"reason": "x"}),
        (f"{LEADS}/import", {"csv": CSV_HEAD}),
        (f"{LEADS}/settings/change", {"stale_warn_days": 2, "stale_bad_days": 4}),
    ]
    for path, body in writes:
        response = reading.post(path, json=body) if body is not None else reading.post(path)
        assert problem(response) == (403, "permissions.missing"), path
    blind = admin(served, tenant, "leads.manage")
    for path in (LEADS, f"{LEADS}/{lid}", f"{LEADS}/follow-ups/count", f"{LEADS}/settings"):
        assert problem(blind.get(path)) == (403, "permissions.missing"), path


def test_the_expected_value_is_hidden_and_unsettable_without_pricing(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http, expected_value="900.00")
    plain = admin(served, tenant, "leads.view", "leads.manage")
    assert plain.get(f"{LEADS}/{made['id']}").json()["expected_value"] is None
    assert plain.get(LEADS).json()[0]["expected_value"] is None
    refused = plain.post(f"{LEADS}/add", json=lead_body("Priced", expected_value="5.00"))
    assert problem(refused) == (403, "permissions.missing")
    refused = plain.post(f"{LEADS}/{made['id']}/change", json={"expected_value": "1.00"})
    assert problem(refused) == (403, "permissions.missing")
    allowed = plain.post(f"{LEADS}/{made['id']}/change", json={"notes": "fine"})
    assert allowed.status_code == 200
    assert admin(served, tenant).get(f"{LEADS}/{made['id']}").json()["expected_value"] == "900.00"


def test_an_unknown_owner_is_refused_and_a_known_one_is_kept(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    bad = http.post(f"{LEADS}/add", json=lead_body(owner_id="00000000-0000-7000-8000-000000000000"))
    assert problem(bad) == (422, "leads.owner_unknown")
    made = make(http, owner_id=str(PEOPLE[tenant]))
    assert made["owner_id"] == str(PEOPLE[tenant])
    assert len(http.get(LEADS, params={"owner_id": str(PEOPLE[tenant])}).json()) == 1


def test_a_change_cannot_win_or_lose_a_lead(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http)
    for status in ("won", "lost"):
        refused = http.post(f"{LEADS}/{made['id']}/change", json={"status": status})
        assert refused.status_code == 422, status
    assert http.get(f"{LEADS}/{made['id']}").json()["status"] == "new"


def test_an_open_stage_move_keeps_the_flag(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(http, flagged=True)
    for status in ("contacted", "interested", "not_now", "new"):
        moved = http.post(f"{LEADS}/{made['id']}/change", json={"status": status}).json()
        assert (moved["status"], moved["flagged"], moved["needs_follow_up"]) == (
            status,
            True,
            True,
        )
    lost = http.post(f"{LEADS}/{made['id']}/lose", json={"reason": "No budget"}).json()
    assert lost["flagged"] is False


def test_a_win_starts_the_client_from_the_main_contact_and_the_deal_value(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    made = make(
        http,
        expected_value="12500.50",
        contacts=[
            {"full_name": "Eli", "email": "eli@acme.example"},
            {
                "full_name": "Dana",
                "email": "Dana@Acme.example",
                "phone": "+1 555 0100",
                "is_main": True,
            },
        ],
    )
    won = http.post(f"{LEADS}/{made['id']}/win", json={"client_code": "ACME"}).json()
    client = http.get(f"/api/clients/{won['client_id']}").json()
    assert (client["billing_email"], client["phone"], client["deal_value"]) == (
        "dana@acme.example",
        "+1 555 0100",
        "12500.50",
    )
    chosen = make(http, "Beta Title", expected_value="10.00")
    won = http.post(
        f"{LEADS}/{chosen['id']}/win",
        json={"client_code": "BETA", "billing_email": "Billing@Beta.example"},
    ).json()
    assert http.get(f"/api/clients/{won['client_id']}").json()["billing_email"] == (
        "billing@beta.example"
    )
    unpriced = make(http, "Gamma Title", expected_value="99.00")
    plain = admin(served, tenant, "leads.view", "leads.manage", "clients.manage", "clients.view")
    won = plain.post(f"{LEADS}/{unpriced['id']}/win", json={"client_code": "GAMA"}).json()
    assert plain.get(f"/api/clients/{won['client_id']}").json()["deal_value"] is None
    assert (
        admin(served, tenant).get(f"/api/clients/{won['client_id']}").json()["deal_value"] is None
    )


def test_the_search_reaches_the_location_and_every_contact(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    make(http, "Acme Title", location_note="Albany, NY")
    other = make(
        http,
        "Beta Abstract",
        contacts=[{"full_name": "Quinn Ortiz", "email": "q@beta.example"}],
    )
    gone = http.post(
        f"{LEADS}/{other['id']}/contacts/add", json={"full_name": "Zed Former", "is_main": True}
    ).json()
    http.post(f"{LEADS}/{other['id']}/contacts/{gone['id']}/remove")

    def names(q: str) -> list[str]:
        return [row["company_name"] for row in http.get(LEADS, params={"q": q}).json()]

    assert names("albany") == ["Acme Title"]
    assert names("quinn") == ["Beta Abstract"]
    assert names("beta.example") == ["Beta Abstract"]
    assert names("dana@") == ["Acme Title"]
    assert names("zed former") == []
    assert names("100%") == []


def test_the_export_writes_the_seed_columns_and_the_value_only_with_pricing(
    served: tuple[FastAPI, TestClient], tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    http = admin(served, tenant)
    make(http, "=HYPERLINK(1)", expected_value="250.00", next_follow_up_on="2026-12-01")
    make(http, "Plain Title", owner_id=str(PEOPLE[tenant]))
    shown = http.get(f"{LEADS}/export.csv")
    assert shown.headers["content-type"].startswith("text/csv")
    lines = shown.text.splitlines()
    assert lines[0] == (
        "Company,Location,Status,Owner email,Main contact,Email,Last contact,Days idle,"
        "Follow up,Expected value"
    )
    first = next(line for line in lines if "HYPERLINK" in line)
    assert first.startswith("'=HYPERLINK(1)")
    assert first.endswith(",0,2026-12-01,250.00")
    assert f"{PEOPLE[tenant].hex}@acme.example" in next(line for line in lines if "Plain" in line)
    plain = admin(served, tenant, "leads.view")
    unpriced = plain.get(f"{LEADS}/export.csv").text.splitlines()
    assert unpriced[0].endswith("Days idle,Follow up")
    assert "250.00" not in "".join(unpriced)
    narrowed = http.get(f"{LEADS}/export.csv", params={"q": "plain"}).text.splitlines()
    assert len(narrowed) == 2
    monkeypatch.setattr(queries, "EXPORT_LIMIT", 1)
    assert problem(http.get(f"{LEADS}/export.csv")) == (422, "leads.export_too_large")
    assert problem(admin(served, tenant, "leads.manage").get(f"{LEADS}/export.csv")) == (
        403,
        "permissions.missing",
    )


def test_duplicates_warn_of_a_similar_lead_a_shared_email_and_an_existing_client(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    maverick = make(http, "Maverick Title of Texas")
    shared = make(http, "Lone Star", contacts=[{"full_name": "Jo", "email": "jo@star.example"}])
    make(http, "Mavis Abstract")
    http.post("/api/clients/add", json={"code": "MORR", "name": "Morris James"})

    def found(**params: str) -> tuple[list[str], list[str]]:
        body = http.get(f"{LEADS}/duplicates", params=params).json()
        return [row["id"] for row in body["leads"]], [row["code"] for row in body["clients"]]

    assert found(company_name="Maverick") == ([maverick["id"]], [])
    assert found(company_name="Maver") == ([], [])
    assert found(company_name="Morris") == ([], ["MORR"])
    assert found(email="JO@star.example") == ([shared["id"]], [])
    assert found(company_name="Maverick", email="jo@star.example") == (
        [shared["id"], maverick["id"]],
        [],
    )
    assert found() == ([], [])
    assert http.post(f"{LEADS}/add", json=lead_body("Maverick")).status_code == 201
    assert problem(admin(served, tenant, "leads.manage").get(f"{LEADS}/duplicates")) == (
        403,
        "permissions.missing",
    )


def test_the_pipeline_counts_and_values_every_stage_past_one_page(
    served: tuple[FastAPI, TestClient], tenant: UUID
) -> None:
    http = admin(served, tenant)
    make(http, "A", expected_value="100.00")
    make(http, "B", expected_value="50.50", status="interested")
    make(http, "C", status="interested")
    lost = make(http, "D", expected_value="7.00")
    http.post(f"{LEADS}/{lost['id']}/lose", json={"reason": "Price"})
    totals = {
        row["status"]: (row["count"], row["value"]) for row in http.get(f"{LEADS}/pipeline").json()
    }
    assert totals == {
        "new": (1, "100.00"),
        "contacted": (0, "0.00"),
        "interested": (2, "50.50"),
        "not_now": (0, "0.00"),
        "won": (0, "0.00"),
        "lost": (1, "7.00"),
    }
    listed = http.get(LEADS).json()
    assert sum(count for count, _ in totals.values()) == len(listed)
    plain = admin(served, tenant, "leads.view")
    assert {row["value"] for row in plain.get(f"{LEADS}/pipeline").json()} == {None}


def as_template(
    served: tuple[FastAPI, TestClient], tenant: UUID, template: str, account: UUID
) -> TestClient:
    app, http = served
    grants = TEMPLATES[template].grants
    who = Identity(tenant, UserActor(account), capabilities_from(grants), granted=grants)
    app.dependency_overrides[identity] = lambda: who
    return http


async def test_a_role_from_the_sales_template_works_only_the_leads_it_owns(
    served: tuple[FastAPI, TestClient], tenant: UUID, company_engine: AsyncEngine
) -> None:
    assert {"leads.view", "leads.manage"} <= capabilities_from(TEMPLATES["sales"].grants)
    rep = await person(company_engine, tenant)
    boss = admin(served, tenant)
    theirs = make(boss, "Elsewhere Title", owner_id=str(PEOPLE[tenant]))
    make(boss, "Nobody Title")
    sales = as_template(served, tenant, "sales", rep)
    mine = make(sales, "Rep Title")
    assert mine["owner_id"] == str(rep)
    assert [row["id"] for row in sales.get(LEADS).json()] == [mine["id"]]
    assert problem(sales.get(f"{LEADS}/{theirs['id']}")) == (404, "leads.not_found")
    assert sales.get(f"{LEADS}/follow-ups/count").status_code == 200
    url = f"{LEADS}/{mine['id']}"
    logged = sales.post(f"{url}/activities/add", json={"kind": "call", "summary": "Called"})
    assert logged.status_code == 201, logged.text
    assert sales.post(f"{url}/change", json={"flagged": True}).status_code == 200
    given = sales.post(f"{url}/change", json={"owner_id": str(PEOPLE[tenant])})
    assert problem(given) == (403, "leads.not_yours")
    assert problem(sales.post(f"{url}/change", json={"owner_id": None})) == (
        403,
        "leads.not_yours",
    )
    other = sales.post(f"{LEADS}/add", json=lead_body("Gift Title", owner_id=str(PEOPLE[tenant])))
    assert problem(other) == (403, "leads.not_yours")
    assert problem(sales.post(f"{url}/change", json={"expected_value": "10.00"})) == (
        403,
        "permissions.missing",
    )
    assert problem(sales.post(f"{url}/win", json={"client_code": "REP"})) == (
        403,
        "permissions.missing",
    )
    assert sales.post(f"{url}/lose", json={"reason": "Went elsewhere"}).status_code == 200
    stages = {row["status"]: row["count"] for row in sales.get(f"{LEADS}/pipeline").json()}
    assert sum(stages.values()) == stages["lost"] == 1
    assert problem(sales.post(f"{LEADS}/import", json={"csv": CSV_HEAD})) == (
        403,
        "leads.company_only",
    )
    thresholds = {"stale_warn_days": 2, "stale_bad_days": 4}
    assert problem(sales.post(f"{LEADS}/settings/change", json=thresholds)) == (
        403,
        "leads.company_only",
    )
    assert len(admin(served, tenant).get(LEADS).json()) == 3
