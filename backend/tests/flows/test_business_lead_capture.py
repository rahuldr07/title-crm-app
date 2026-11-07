from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture

__all__ = ["crew_fixture", "world_fixture"]

LEADS = "/api/leads"
KOLKATA = ZoneInfo("Asia/Kolkata")
FILE = (
    "company_name,location_note,contact_name,contact_email,expected_value,note\n"
    "Bluebonnet Abstract,Waco TX,Ana Ruiz,ana@bluebonnet.example,900.00,Called from the list\n"
    "{second},Dallas TX,Ben Cole,ben@cole.example,,Walk-in\n"
)


def form(world: World) -> dict[str, Any]:
    return {
        "company_name": "Ridgeline Title Services",
        "location_note": "Austin, TX",
        "owner_id": str(world.id_of("admin")),
        "expected_value": "4800.00",
        "contacts": [{"full_name": "Dana Li", "email": "Dana@Ridgeline.example", "role": "Owner"}],
    }


def capture(world: World) -> dict[str, Any]:
    admin = world.acting("admin")
    nobody = admin.get(f"{LEADS}/duplicates", params={"company_name": "Ridgeline Title Services"})
    assert nobody.json() == {"leads": [], "clients": []}
    body = form(world)
    assert admin.post(f"{LEADS}/add", json=body).status_code == 422
    unreachable = {**body, "first_note": "Met at the conference", "contacts": [{"role": "Owner"}]}
    assert admin.post(f"{LEADS}/add", json=unreachable).status_code == 422
    made = admin.post(f"{LEADS}/add", json={**body, "first_note": "Met at the conference"})
    assert made.status_code == 201, made.text
    lead = made.json()
    assert (lead["status"], lead["staleness"], lead["days_idle"], lead["needs_follow_up"]) == (
        "new",
        "ok",
        0,
        False,
    )
    assert (lead["expected_value"], lead["main_contact"]["email"]) == (
        "4800.00",
        "dana@ridgeline.example",
    )
    assert [activity["summary"] for activity in lead["activities"]] == ["Met at the conference"]
    warned = admin.get(
        f"{LEADS}/duplicates", params={"company_name": "ridgeline title services, inc."}
    ).json()
    assert [row["id"] for row in warned["leads"]] == [lead["id"]]
    by_email = admin.get(f"{LEADS}/duplicates", params={"email": "DANA@ridgeline.example"}).json()
    assert [row["id"] for row in by_email["leads"]] == [lead["id"]]
    return lead


def follow_up(world: World, lead: dict[str, Any]) -> None:
    admin = world.acting("admin")
    url = f"{LEADS}/{lead['id']}"
    called = admin.post(f"{url}/activities/add", json={"kind": "call", "summary": "Rang Dana"})
    assert called.json()["status"] == "contacted"
    later = (datetime.now(UTC) + timedelta(days=1)).isoformat()
    future = admin.post(f"{url}/activities/add", json={"summary": "x", "occurred_at": later})
    assert problem(future) == (422, "leads.activity_in_future")
    today = datetime.now(KOLKATA).date().isoformat()
    moved = admin.post(
        f"{url}/change", json={"status": "interested", "next_follow_up_on": today, "flagged": True}
    ).json()
    assert (moved["status"], moved["flagged"], moved["needs_follow_up"]) == (
        "interested",
        True,
        True,
    )
    assert admin.post(f"{url}/change", json={"status": "lost"}).status_code == 422
    parked = admin.post(f"{url}/change", json={"status": "not_now"}).json()
    assert (parked["flagged"], parked["needs_follow_up"]) == (True, True)
    assert admin.get(f"{LEADS}/follow-ups/count").json() == {"count": 1}
    due = admin.get(LEADS, params={"needs_follow_up": True}).json()
    assert [row["id"] for row in due] == [lead["id"]]
    admin.post(f"{url}/change", json={"status": "interested", "flagged": False})
    assert admin.get(f"{LEADS}/follow-ups/count").json() == {"count": 1}
    admin.post(f"{url}/change", json={"next_follow_up_on": None})
    assert admin.get(f"{LEADS}/follow-ups/count").json() == {"count": 0}
    for q in ("dana", "austin", "ridgeline.example"):
        assert [row["id"] for row in admin.get(LEADS, params={"q": q}).json()] == [lead["id"]], q


def import_and_export(world: World) -> None:
    admin = world.acting("admin")
    clash = FILE.format(second="Ridgeline Title Services")
    dry = admin.post(f"{LEADS}/import", json={"csv": clash}).json()
    assert (dry["rows"], dry["valid"], dry["created"]) == (2, 1, 0)
    assert dry["problems"][0]["row"] == 3
    whole = admin.post(f"{LEADS}/import", json={"csv": clash, "dry_run": False})
    assert problem(whole) == (409, "leads.import_has_problems")
    assert len(admin.get(LEADS).json()) == 1
    done = admin.post(
        f"{LEADS}/import", json={"csv": FILE.format(second="Cole & Sons"), "dry_run": False}
    ).json()
    assert (done["valid"], done["created"]) == (2, 2)
    stages = {row["status"]: row for row in admin.get(f"{LEADS}/pipeline").json()}
    assert (stages["interested"]["count"], stages["interested"]["value"]) == (1, "4800.00")
    assert (stages["new"]["count"], stages["new"]["value"]) == (2, "900.00")
    exported = admin.get(f"{LEADS}/export.csv").text.splitlines()
    assert exported[0].endswith("Follow up,Expected value")
    assert len(exported) == 4
    ridgeline = next(line for line in exported if line.startswith("Ridgeline"))
    assert "Austin, TX" in ridgeline
    assert ridgeline.endswith(",4800.00")


def others(world: World, lead: dict[str, Any]) -> None:
    sales = world.acting("sales")
    seen = sales.get(LEADS).json()
    assert {row["company_name"] for row in seen} == {
        "Ridgeline Title Services",
        "Bluebonnet Abstract",
        "Cole & Sons",
    }
    assert {row["expected_value"] for row in seen} == {None}
    priced = {**form(world), "company_name": "Priced", "first_note": "x"}
    assert problem(sales.post(f"{LEADS}/add", json=priced)) == DENIED
    plain = {**priced, "company_name": "Sales Lead Co"}
    del plain["expected_value"]
    assert sales.post(f"{LEADS}/add", json=plain).status_code == 201
    assert "Expected value" not in sales.get(f"{LEADS}/export.csv").text
    assert {row["value"] for row in sales.get(f"{LEADS}/pipeline").json()} == {None}
    url = f"{LEADS}/{lead['id']}"
    for who in ("lead", "billing", "staff"):
        other = world.acting(who)
        assert problem(other.get(LEADS)) == DENIED, who
        assert problem(other.get(f"{LEADS}/export.csv")) == DENIED, who
        assert problem(other.post(f"{LEADS}/add", json=plain)) == DENIED, who
        assert problem(other.post(f"{url}/activities/add", json={"summary": "x"})) == DENIED, who


def test_a_lead_is_captured_followed_up_found_imported_and_exported(world: World) -> None:
    lead = capture(world)
    follow_up(world, lead)
    import_and_export(world)
    others(world, lead)
