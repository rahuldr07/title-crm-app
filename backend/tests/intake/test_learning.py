from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import provision
from tests.intake.conftest import PEOPLE, acting, deliver, drafts, world
from tests.intake.forms import gmail_forward, mail, pdf, read_all
from tests.intake.test_claude import answer, answering, read_with_claude, said
from tests.intake.test_forwards import KEY_ADDRESS
from tests.intake.test_reading import PDF
from tests.intake.test_sorting import line, mailed, parcel
from tests.permissions.conftest import person

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
ALIASES = "/api/intake/aliases"
HELPDESK = "helpdesk@forwarder.example"
OLD = "orders@oldrep.example"
TWO = "Product: Two Owner Search"
HERE = "Property Address: 12 Elm St, Dover, DE 19901"
THERE = "Property Address: 9 Main St, Newtown, PA 18940"
CAMDEN = "Property Address: 5 Oak St, Camden, NJ 08101"


def lines(number: int, *rest: str) -> str:
    return "\n".join((f"File Number: F-{number}", *rest))


async def received(
    http: TestClient, engine: AsyncEngine, tenant: UUID, raw: bytes, number: int
) -> dict[str, Any]:
    await deliver(engine, tenant, raw)
    await read_all(engine, tenant)
    [found] = [d for d in drafts(http) if d["client_file_number"] == f"F-{number}"]
    return found


async def sent(
    http: TestClient,
    engine: AsyncEngine,
    tenant: UUID,
    number: int,
    *rest: str,
    sender: str = KEY_ADDRESS,
) -> dict[str, Any]:
    return await received(http, engine, tenant, mail(lines(number, *rest), sender=sender), number)


async def forwarded(
    http: TestClient,
    engine: AsyncEngine,
    tenant: UUID,
    number: int,
    chain: list[str],
    *rest: str,
) -> dict[str, Any]:
    raw = mail(gmail_forward(chain, lines(number, *rest)), sender="Pat <pat@outer.example>")
    return await received(http, engine, tenant, raw, number)


def change(http: TestClient, draft: dict[str, Any], **body: Any) -> dict[str, Any]:
    done = http.post(f"{DRAFTS}/{draft['id']}/change", json=body)
    assert done.status_code == 200, done.text
    return done.json()


def history(http: TestClient, draft: dict[str, Any]) -> list[dict[str, Any]]:
    return http.get(f"{DRAFTS}/{draft['id']}").json()["history"]


def matches(http: TestClient, draft: dict[str, Any]) -> list[dict[str, Any]]:
    return [e["detail"] for e in history(http, draft) if e["step"] == "matched"]


def learned(http: TestClient, client: str) -> list[dict[str, Any]]:
    found = http.get(ALIASES, params={"client_id": client})
    assert found.status_code == 200, found.text
    return found.json()


def rows(owner: Engine, tenant: UUID) -> list[tuple[str, UUID | None, str, UUID]]:
    with owner.connect() as db:
        return [
            (kind, client, said_text, target)
            for kind, client, said_text, target in db.execute(
                text(
                    "SELECT kind, client_id, text, target_id FROM intake_aliases"
                    " WHERE tenant_id = :t ORDER BY kind, text"
                ),
                {"t": tenant},
            )
        ]


def forwarder(http: TestClient) -> str:
    made = http.post(
        "/api/clients/add",
        json={"code": "FWD", "name": "Forwarding Help", "billing_email": HELPDESK},
    )
    assert made.status_code == 201, made.text
    return made.json()["id"]


async def test_a_client_correction_learns_the_ordering_address_not_the_forwarder(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    fwd = forwarder(http)
    first = await forwarded(
        http, company_engine, tenant, 1, [f"Helpdesk <{HELPDESK}>", f"Orders <{OLD}>"], HERE
    )
    assert (first["client_id"], first["ordered_by_address"]) == (fwd, OLD)
    changed = change(http, first, client_id=ids["KEY"])
    assert [e["detail"] for e in changed["history"] if e["step"] == "changed"] == [
        {"fields": ["client_id"], "learned": ["client_id"]}
    ]
    assert rows(owner, tenant) == [("client_address", None, OLD, UUID(ids["KEY"]))]
    assert [(a["kind"], a["text"]) for a in learned(http, ids["KEY"])] == [("client_address", OLD)]
    assert learned(http, fwd) == []

    other = await forwarded(
        http,
        company_engine,
        tenant,
        2,
        [f"Helpdesk <{HELPDESK}>", "Orders <orders@other.example>"],
        HERE,
    )
    assert other["client_id"] == fwd
    assert matches(http, other) == []

    third = await forwarded(http, company_engine, tenant, 3, [f"Orders <{OLD}>"], HERE)
    assert (third["client_id"], third["client_via"]) == (ids["KEY"], "forward")
    [hit] = matches(http, third)
    assert (hit["field"], hit["text"]) == ("client_id", OLD)

    direct = await sent(http, company_engine, tenant, 4, HERE)
    assert (direct["client_id"], direct["client_via"]) == (ids["KEY"], "sender")
    change(http, direct, client_id=ids["LIB"])
    assert learned(http, ids["LIB"]) == []
    assert len(rows(owner, tenant)) == 1


async def test_a_learned_product_belongs_to_its_client(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await sent(http, company_engine, tenant, 1, TWO, HERE)
    assert first["product_id"] == ids["TO"]
    change(http, first, product_id=ids["FS"])
    assert rows(owner, tenant) == [
        ("product", UUID(ids["KEY"]), "two owner search", UUID(ids["FS"]))
    ]
    again = await sent(http, company_engine, tenant, 2, TWO, HERE)
    assert again["product_id"] == ids["FS"]
    assert [m["field"] for m in matches(http, again)] == ["product_id"]
    theirs = await sent(
        http,
        company_engine,
        tenant,
        3,
        TWO,
        HERE,
        sender="desk@libertyabstract.example",
    )
    assert (theirs["client_id"], theirs["product_id"]) == (ids["LIB"], ids["TO"])
    with owner.connect() as db:
        db.execute(
            text(
                "INSERT INTO intake_aliases (id, tenant_id, kind, client_id, text, target_id)"
                " VALUES (:id, :t, 'product', NULL, 'two owner search', :target)"
            ),
            {"id": uuid7(), "t": tenant, "target": ids["UPD"]},
        )
        db.commit()
    everyone = await sent(
        http,
        company_engine,
        tenant,
        4,
        TWO,
        HERE,
        sender="desk@libertyabstract.example",
    )
    assert everyone["product_id"] == ids["UPD"]
    own = await sent(http, company_engine, tenant, 5, TWO, HERE)
    assert own["product_id"] == ids["FS"]


async def test_aliases_never_cross_companies(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await sent(http, company_engine, tenant, 1, TWO, HERE)
    change(http, first, product_id=ids["FS"])
    [mine] = learned(http, ids["KEY"])

    second = await provision(company_engine)
    PEOPLE[second] = await person(company_engine, second)
    them = acting(served, second)
    theirs = world(them)
    await deliver(company_engine, second, mail(lines(1, TWO, HERE), sender=KEY_ADDRESS))
    await read_all(company_engine, second)
    [draft] = drafts(them)
    assert (draft["client_id"], draft["product_id"]) == (theirs["KEY"], theirs["TO"])
    assert learned(them, ids["KEY"]) == []
    assert learned(them, theirs["KEY"]) == []
    assert problem(them.post(f"{ALIASES}/{mine['id']}/remove")) == (404, "intake.alias_not_found")
    again = acting(served, tenant)
    assert [a["id"] for a in learned(again, ids["KEY"])] == [mine["id"]]
    assert rows(owner, second) == []


async def test_the_latest_correction_wins_and_matching_is_exact(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    text_line = "Product: Ownership Report"
    first = await sent(http, company_engine, tenant, 1, text_line, HERE)
    assert first["product_id"] is None
    change(http, first, product_id=ids["TO"])
    second = await sent(http, company_engine, tenant, 2, text_line, HERE)
    assert second["product_id"] == ids["TO"]
    change(http, second, product_id=ids["FS"])
    assert rows(owner, tenant) == [
        ("product", UUID(ids["KEY"]), "ownership report", UUID(ids["FS"]))
    ]
    spaced = await sent(http, company_engine, tenant, 3, "Product:   OWNERSHIP    report", HERE)
    assert spaced["product_id"] == ids["FS"]
    longer = await sent(http, company_engine, tenant, 4, "Product: Ownership Reports", HERE)
    assert longer["product_id"] is None
    [alias] = learned(http, ids["KEY"])
    removed = http.post(f"{ALIASES}/{alias['id']}/remove")
    assert removed.status_code == 204, removed.text
    assert learned(http, ids["KEY"]) == []
    last = await sent(http, company_engine, tenant, 5, text_line, HERE)
    assert last["product_id"] is None
    assert problem(http.post(f"{ALIASES}/{alias['id']}/remove")) == (404, "intake.alias_not_found")


async def test_what_is_not_learned_or_applied(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    fwd = forwarder(http)

    county = await sent(http, company_engine, tenant, 1, THERE, "County: Buxmont")
    assert county["county_id"] is None
    change(http, county, county_id=ids["PA/Bucks"], product_id=ids["TO"])
    assert [r[0] for r in rows(owner, tenant)] == ["county"]
    cleared = await sent(http, company_engine, tenant, 2, THERE, "County: Buxmont")
    assert cleared["county_id"] == ids["PA/Bucks"]
    assert [m["field"] for m in matches(http, cleared)] == ["county_id"]
    change(http, cleared, county_id=None)
    assert [r[0] for r in rows(owner, tenant)] == ["county"]

    wrong_state = await sent(http, company_engine, tenant, 3, CAMDEN, "County: Buxmont")
    assert wrong_state["county_id"] != ids["PA/Bucks"]
    assert matches(http, wrong_state) == []

    form = pdf([("Product: Full Search", "Property Address: 7 Pine Rd, Dover, DE 19901")])
    raw = mail(
        lines(9, "Product: Two Owner Search"),
        sender=KEY_ADDRESS,
        files=[("form.pdf", PDF, form)],
    )
    conflict = await received(http, company_engine, tenant, raw, 9)
    assert conflict["readings"]["product_id"]["state"] == "conflict"
    picked = change(http, conflict, product_id=ids["TO"])
    assert picked["readings"]["product_id"]["state"] == "chosen"
    assert [r[0] for r in rows(owner, tenant)] == ["county"]

    third = await sent(http, company_engine, tenant, 4, TWO, HERE)
    assert third["product_id"] == ids["TO"]
    change(http, third, product_id=ids["TO"])
    confirmed = change(http, third, confirm=["product_id"])
    assert confirmed["readings"]["product_id"]["state"] == "confirmed"
    assert [r[0] for r in rows(owner, tenant)] == ["county"]

    loose = await sent(http, company_engine, tenant, 5, TWO, HERE, sender="who@nobody.example")
    assert loose["client_id"] is None
    change(http, loose, product_id=ids["FS"])
    assert [r[0] for r in rows(owner, tenant)] == ["county"]

    through = await forwarded(
        http, company_engine, tenant, 6, [f"Helpdesk <{HELPDESK}>"], TWO, HERE
    )
    assert through["client_id"] == fwd
    change(http, through, product_id=ids["FS"])
    assert [r[0] for r in rows(owner, tenant)] == ["county", "product"]
    assert not [r for r in rows(owner, tenant) if r[0] == "client_address"]


async def test_a_persons_value_outlives_a_retry_and_an_inactive_target_is_ignored(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    kept = await sent(http, company_engine, tenant, 7, TWO, HERE)
    change(http, kept, product_id=ids["CO"])
    other = await sent(http, company_engine, tenant, 70, TWO, HERE)
    assert other["product_id"] == ids["CO"]
    change(http, other, product_id=ids["FS"])
    [only] = [r for r in rows(owner, tenant) if r[1] == UUID(ids["KEY"]) and r[0] == "product"]
    assert only[3] == UUID(ids["FS"])
    before = matches(http, kept)
    retried = http.post(f"{DRAFTS}/{kept['id']}/retry")
    assert retried.status_code == 200, retried.text
    await read_all(company_engine, tenant)
    reread = http.get(f"{DRAFTS}/{kept['id']}").json()
    assert reread["reading"] == "done"
    assert reread["product_id"] == ids["CO"]
    assert matches(http, kept) == before

    off = http.post(f"/api/products/{ids['FS']}/deactivate", json={})
    assert off.status_code in {200, 204}, off.text
    after = await sent(http, company_engine, tenant, 8, TWO, HERE)
    assert after["product_id"] == ids["TO"]
    assert matches(http, after) == []


async def test_a_client_alias_is_learned_only_when_the_client_itself_changes(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    forwarder(http)
    first = await forwarded(
        http, company_engine, tenant, 1, [f"Helpdesk <{HELPDESK}>", f"Orders <{OLD}>"], HERE
    )
    change(http, first, product_id=ids["TO"])
    assert rows(owner, tenant) == []


def aliased(owner: Engine, tenant: UUID) -> list[tuple[str, str | None, str | None, UUID | None]]:
    with owner.connect() as db:
        return [
            tuple(found)
            for found in db.execute(
                text(
                    "SELECT a.text, a.learned_via, a.learned_dmarc, a.learned_from_draft_id"
                    " FROM intake_aliases a WHERE a.tenant_id = :t AND a.kind = 'client_address'"
                    " ORDER BY a.text"
                ),
                {"t": tenant},
            )
        ]


def alias_of(owner: Engine, draft: dict[str, Any]) -> UUID | None:
    with owner.connect() as db:
        return db.execute(
            text("SELECT client_alias_id FROM intake_drafts WHERE id = :id"), {"id": draft["id"]}
        ).scalar_one()


async def test_a_learned_address_remembers_its_origin_and_never_outranks_the_admin(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    jo = await sent(http, company_engine, tenant, 1, HERE, sender="jo@libertyabstract.example")
    assert (jo["client_id"], jo["client_via"]) == (ids["LIB"], "sender")
    change(http, jo, client_id=ids["KEY"])
    assert rows(owner, tenant) == []
    again = await sent(http, company_engine, tenant, 2, HERE, sender="jo@libertyabstract.example")
    assert again["client_id"] == ids["LIB"]
    assert alias_of(owner, again) is None

    outer = await sent(http, company_engine, tenant, 3, HERE, sender=f"Pat <{OLD}>")
    assert outer["client_id"] is None
    change(http, outer, client_id=ids["KEY"])
    inner = await forwarded(http, company_engine, tenant, 4, ["Orders <fax@oldrep.example>"], HERE)
    change(http, inner, client_id=ids["KEY"])
    assert [(a[0], a[1], a[2]) for a in aliased(owner, tenant)] == [
        ("fax@oldrep.example", "forward", "unknown"),
        (OLD, "sender", "unknown"),
    ]

    matched = await sent(http, company_engine, tenant, 5, HERE, sender=OLD)
    assert (matched["client_id"], matched["client_via"]) == (ids["KEY"], "sender")
    assert alias_of(owner, matched) is not None
    set_up = http.post(f"/api/clients/{ids['LIB']}/change", json={"billing_email": OLD})
    assert set_up.status_code == 200, set_up.text
    later = await sent(http, company_engine, tenant, 6, HERE, sender=OLD)
    assert (later["client_id"], later["client_via"]) == (ids["LIB"], "sender")
    assert alias_of(owner, later) is None


async def test_an_address_of_the_company_is_never_learned(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    staff = f"{PEOPLE[tenant].hex}@acme.example"
    passed_on = await sent(http, company_engine, tenant, 1, HERE, sender=staff)
    assert passed_on["client_id"] is None
    change(http, passed_on, client_id=ids["KEY"])
    assert rows(owner, tenant) == []


async def test_an_address_used_for_two_clients_is_forgotten(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await sent(http, company_engine, tenant, 1, HERE, sender=OLD)
    change(http, first, client_id=ids["KEY"])
    assert [r[2] for r in rows(owner, tenant)] == [OLD]
    second = await sent(http, company_engine, tenant, 2, HERE, sender=OLD)
    assert second["client_id"] == ids["KEY"]
    changed = change(http, second, client_id=ids["LIB"])
    assert [e["detail"] for e in changed["history"] if e["step"] == "changed"] == [
        {"fields": ["client_id"], "forgotten": [OLD]}
    ]
    assert rows(owner, tenant) == []
    third = await sent(http, company_engine, tenant, 3, HERE, sender=OLD)
    assert third["client_id"] is None


async def test_a_non_client_forwarder_teaches_no_client_when_another_field_changes(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await forwarded(http, company_engine, tenant, 1, [f"Orders <{OLD}>"], HERE)
    change(http, first, client_id=ids["KEY"])
    before = aliased(owner, tenant)
    second = await forwarded(http, company_engine, tenant, 2, [f"Orders <{OLD}>"], HERE)
    assert (second["client_id"], second["client_via"], second["forwarded_by_client"]) == (
        ids["KEY"],
        "forward",
        False,
    )
    change(http, second, product_id=ids["TO"])
    assert aliased(owner, tenant) == before


async def test_relearning_an_address_updates_its_row(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await sent(http, company_engine, tenant, 1, HERE, sender=OLD)
    second = await sent(http, company_engine, tenant, 2, HERE, sender=OLD)
    change(http, first, client_id=ids["KEY"])
    change(http, second, client_id=ids["KEY"])
    assert [(r[0], r[3]) for r in aliased(owner, tenant)] == [(OLD, UUID(second["id"]))]
    assert len(rows(owner, tenant)) == 1


async def test_a_county_or_product_is_learned_only_from_the_text_that_was_read(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    county = await sent(
        http,
        company_engine,
        tenant,
        1,
        THERE,
        "Montgomery County",
        "Bucks County Abstract",
        "County: Montgomery",
    )
    assert county["county_id"] == ids["PA/Montgomery"]
    change(http, county, county_id=ids["PA/Philadelphia"])
    assert rows(owner, tenant) == []

    product = await sent(http, company_engine, tenant, 2, TWO, "Product: Full Search", HERE)
    assert product["product_id"] == ids["TO"]
    change(http, product, product_id=ids["UPD"])
    assert [r[2] for r in rows(owner, tenant)] == ["two owner search"]

    unread = await sent(http, company_engine, tenant, 3, "Product: Alpha", "Product: Beta", HERE)
    assert unread["product_id"] is None
    change(http, unread, product_id=ids["FS"])
    assert [r[2] for r in rows(owner, tenant)] == ["two owner search"]


async def test_an_alias_to_an_inactive_product_is_listed_as_inactive(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await sent(http, company_engine, tenant, 1, "Product: Ownership Report", HERE)
    change(http, first, product_id=ids["FS"])
    off = http.post(f"/api/products/{ids['FS']}/deactivate", json={})
    assert off.status_code in {200, 204}, off.text
    assert [a["target_name"] for a in learned(http, ids["KEY"])] == ["Full Search (inactive)"]


@pytest.mark.usefixtures("keyed")
async def test_claude_names_are_learned_and_matched(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    calls = answering(
        monkeypatch, answer(product=said("Two Owner Deluxe", "Product: Two Owner Deluxe"))
    )
    fax = [("fax.pdf", PDF, pdf([()]))]
    await deliver(company_engine, tenant, mail("Fax.", sender=KEY_ADDRESS, files=fax))
    await read_with_claude(company_engine, tenant)
    [draft] = drafts(http)
    assert draft["product_id"] is None
    with owner.connect() as db:
        held = db.execute(
            text("SELECT said FROM intake_drafts WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()
    assert held["product"] == ["Two Owner Deluxe"]
    change(http, draft, product_id=ids["TO"])
    assert rows(owner, tenant) == [
        ("product", UUID(ids["KEY"]), "two owner deluxe", UUID(ids["TO"]))
    ]
    await deliver(
        company_engine, tenant, mail("Fax again.", sender=KEY_ADDRESS, subject="Order 2", files=fax)
    )
    await read_with_claude(company_engine, tenant)
    [fresh] = [d for d in drafts(http) if d["id"] != draft["id"]]
    assert fresh["product_id"] == ids["TO"]
    assert [m["field"] for m in matches(http, fresh)] == ["product_id"]
    assert len(calls) == 2


@pytest.mark.usefixtures("keyed")
async def test_a_split_draft_learns_from_its_own_read_values(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    streets = ("12 Elm St", "14 Elm St")

    def order(street: str, page: int, product: str) -> Any:
        quote = line(street)
        return answer(
            product=said(product, f"Product: {product}", page),
            parcel_number=said(parcel(street)[15:], parcel(street), page),
            property_street=said(street, quote, page),
            property_city=said("Dover", quote, page),
            property_state=said("DE", quote, page),
            property_zip=said("19901", quote, page),
        )

    calls = answering(
        monkeypatch,
        mailed(order(streets[0], 1, "Alpha Report"), order(streets[1], 2, "Beta Report")),
    )
    pages = [(line(street), parcel(street)) for street in streets]
    raw = mail(
        "Please see the attached orders.",
        sender=KEY_ADDRESS,
        files=[("orders.pdf", PDF, pdf(pages))],
    )
    await deliver(company_engine, tenant, raw)
    await read_with_claude(company_engine, tenant)
    assert len(calls) == 1
    found = sorted(drafts(http), key=lambda d: d["position"])
    assert [d["product_id"] for d in found] == [None, None]
    change(http, found[1], product_id=ids["TO"])
    assert rows(owner, tenant) == [("product", UUID(ids["KEY"]), "beta report", UUID(ids["TO"]))]
    change(http, found[0], product_id=ids["FS"])
    assert [r[2] for r in rows(owner, tenant)] == ["alpha report", "beta report"]


def test_every_alias_route_needs_its_permission(served: Served, tenant: UUID) -> None:
    some = str(uuid7())
    nobody = acting(served, tenant, "orders.view")
    assert problem(nobody.get(ALIASES, params={"client_id": some})) == (
        403,
        "permissions.missing",
    )
    viewer = acting(served, tenant, "clients.view")
    assert viewer.get(ALIASES, params={"client_id": some}).json() == []
    assert problem(viewer.post(f"{ALIASES}/{some}/remove")) == (403, "permissions.missing")
    manager = acting(served, tenant, "clients.manage")
    assert problem(manager.post(f"{ALIASES}/{some}/remove")) == (404, "intake.alias_not_found")


async def test_a_county_alias_needs_the_known_state_of_its_county(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    first = await sent(http, company_engine, tenant, 1, THERE, "County: Buxmont")
    change(http, first, county_id=ids["PA/Bucks"])
    assert [r[2] for r in rows(owner, tenant)] == ["buxmont"]

    unknown = await sent(http, company_engine, tenant, 2, "County: Buxmont")
    assert unknown["county_id"] is None
    assert matches(http, unknown) == []
    known = await sent(http, company_engine, tenant, 3, THERE, "County: Buxmont")
    assert known["county_id"] == ids["PA/Bucks"]


async def test_a_county_that_is_real_in_another_state_is_not_learned(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    other = await sent(http, company_engine, tenant, 1, CAMDEN, "County: Bucks")
    assert other["county_id"] is None
    change(http, other, county_id=ids["NJ/Camden"])
    assert rows(owner, tenant) == []
