from typing import Any

from tests.company.test_company import problem
from tests.flows.business import DENIED, World, crew_fixture, world_fixture

__all__ = ["crew_fixture", "world_fixture"]

LEADS = "/api/leads"


def lead(world: World, name: str, **extra: Any) -> dict[str, Any]:
    made = world.acting("admin").post(
        f"{LEADS}/add",
        json={
            "company_name": name,
            "first_note": "Inbound call",
            "contacts": [
                {"full_name": "Pat Doe", "email": "pat@other.example"},
                {"full_name": "Jo Main", "email": "Jo@Maverick.example", "is_main": True},
            ],
            **extra,
        },
    )
    assert made.status_code == 201, made.text
    return made.json()


def test_lost_needs_a_reason_and_won_becomes_one_client(world: World) -> None:
    admin = world.acting("admin")
    losing = lead(world, "Lone Star Abstract", flagged=True)
    url = f"{LEADS}/{losing['id']}"
    assert admin.post(f"{url}/change", json={"status": "lost"}).status_code == 422
    assert admin.post(f"{url}/lose", json={"reason": ""}).status_code == 422
    lost = admin.post(f"{url}/lose", json={"reason": "Went with a competitor"}).json()
    assert (lost["status"], lost["lost_reason"], lost["flagged"], lost["needs_follow_up"]) == (
        "lost",
        "Went with a competitor",
        False,
        False,
    )
    assert lost["activities"][0]["summary"] == "Lost: Went with a competitor"
    still = admin.post(f"{url}/change", json={"flagged": True}).json()
    assert (still["status"], still["flagged"]) == ("lost", False)
    assert problem(admin.post(f"{url}/win", json={"client_code": "LONE"})) == (409, "leads.lost")
    reopened = admin.post(f"{url}/change", json={"status": "interested"}).json()
    assert (reopened["status"], reopened["lost_reason"]) == ("interested", None)

    winning = lead(world, "Maverick Title of Texas", expected_value="7200.00")
    url = f"{LEADS}/{winning['id']}"
    sales = world.acting("sales")
    assert problem(sales.post(f"{url}/win", json={"client_code": "MAVT"})) == DENIED
    for who in ("lead", "billing", "staff"):
        other = world.acting(who)
        assert problem(other.post(f"{url}/win", json={"client_code": "MAVT"})) == DENIED, who
        assert problem(other.post(f"{url}/lose", json={"reason": "x"})) == DENIED, who
    admin = world.acting("admin")
    admin.post("/api/clients/add", json={"code": "TAKEN", "name": "Someone Else"})
    clash = admin.post(f"{url}/win", json={"client_code": "TAKEN"})
    assert problem(clash) == (409, "clients.code_taken")
    assert admin.get(url).json()["status"] == "new"
    won = admin.post(f"{url}/win", json={"client_code": "MAVT"})
    assert won.status_code == 200, won.text
    assert (won.json()["status"], won.json()["flagged"]) == ("won", False)
    assert won.json()["activities"][0]["summary"] == "Won. Client MAVT created."
    client = admin.get(f"/api/clients/{won.json()['client_id']}").json()
    assert (client["code"], client["name"], client["billing_email"], client["deal_value"]) == (
        "MAVT",
        "Maverick Title of Texas",
        "jo@maverick.example",
        "7200.00",
    )
    assert problem(admin.post(f"{url}/win", json={"client_code": "MAV2"})) == (
        409,
        "leads.already_won",
    )
    assert problem(admin.post(f"{url}/lose", json={"reason": "x"})) == (409, "leads.already_won")
    assert problem(admin.post(f"{url}/change", json={"status": "new"})) == (
        409,
        "leads.already_won",
    )
    assert [row["code"] for row in admin.get("/api/clients").json()] == ["MAVT", "TAKEN"]
    closed = admin.get(LEADS, params={"status": "won"}).json()
    assert [(row["id"], row["client_id"]) for row in closed] == [(winning["id"], client["id"])]
    warned = admin.get(f"{LEADS}/duplicates", params={"company_name": "Maverick"}).json()
    assert [row["code"] for row in warned["clients"]] == ["MAVT"]
    assert [row["id"] for row in warned["leads"]] == [winning["id"]]
    stages = {row["status"]: row["count"] for row in admin.get(f"{LEADS}/pipeline").json()}
    assert (stages["won"], stages["lost"], stages["interested"]) == (1, 0, 1)
