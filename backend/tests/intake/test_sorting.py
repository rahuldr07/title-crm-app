import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.intake.conftest import acting, company, deliver, drafts, world
from tests.intake.forms import gmail_forward, mail, pdf
from tests.intake.test_claude import answer, answering, read_with_claude, said
from tests.intake.test_forwards import FORM, KEY_ADDRESS
from tests.intake.test_reading import PDF, hale, samples
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.modules.intake import jobs
from titlecrm.modules.intake.history import Step
from titlecrm.modules.intake.models import DraftKind, IntakeDraft, IntakeEvent
from titlecrm.modules.intake.schemas import ClaudeMail, ClaudeReading

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
FEWER = "A new reading of this mail found fewer orders."
STREETS = ("12 Elm St", "14 Elm St", "16 Elm St")
FILE = "26-0412"


def mailed(*orders: ClaudeReading, kind: str = "new_order") -> ClaudeMail:
    return ClaudeMail(kind=DraftKind(kind), orders=list(orders))


def line(street: str) -> str:
    return f"Property Address: {street}, Dover, DE 19901"


def parcel(street: str) -> str:
    return f"Parcel Number: 07-{street.split(maxsplit=1)[0]}.00"


def order(street: str, page: int, file: str | None = None) -> ClaudeReading:
    quote = line(street)
    given = {"client_file_number": said(file, f"File Number: {file}", page)} if file else {}
    return answer(
        **given,
        product=said("Two Owner Search", "Product: Two Owner Search", page),
        parcel_number=said(parcel(street)[15:], parcel(street), page),
        property_street=said(street, quote, page),
        property_city=said("Dover", quote, page),
        property_state=said("DE", quote, page),
        property_zip=said("19901", quote, page),
    )


def orders_mail(streets: tuple[str, ...] = STREETS, file: str | None = None) -> bytes:
    head = (f"File Number: {file}",) if file else ()
    pages = [
        (*head, "Product: Two Owner Search", line(street), parcel(street)) for street in streets
    ]
    return mail(
        "Please see the attached orders.",
        sender=f"Orders <{KEY_ADDRESS}>",
        files=[("orders.pdf", PDF, pdf(pages))],
    )


def by_position(http: TestClient) -> list[dict[str, Any]]:
    return sorted(drafts(http), key=lambda found: found["position"])


async def reading_again(engine: AsyncEngine, tenant: UUID, message: str) -> None:
    await jobs.read_with_claude(Work(company(tenant), engine), UUID(message))


async def split(
    http: TestClient,
    engine: AsyncEngine,
    tenant: UUID,
    monkeypatch: pytest.MonkeyPatch,
    streets: tuple[str, ...] = STREETS,
) -> list[dict[str, Any]]:
    world(http)
    answering(
        monkeypatch,
        mailed(*(order(street, page) for page, street in enumerate(streets, 1))),
    )
    await deliver(engine, tenant, orders_mail(streets))
    await read_with_claude(engine, tenant)
    return by_position(http)


def message_status(owner: Engine, tenant: UUID) -> str:
    with owner.connect() as db:
        return db.execute(
            text("SELECT status FROM intake_messages WHERE tenant_id = :t"), {"t": tenant}
        ).scalar_one()


async def test_three_orders_in_one_mail_become_three_drafts(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    found = await split(http, company_engine, tenant, monkeypatch)
    assert [d["position"] for d in found] == [0, 1, 2]
    assert [d["property_street"] for d in found] == list(STREETS)
    assert {d["client_id"] for d in found} == {world_id(http, "KEY")}
    assert {d["orders_in_mail"] for d in found} == {3}
    assert {d["kind"] for d in found} == {"new_order"}
    shown = [http.get(f"{DRAFTS}/{d['id']}/documents").json() for d in found]
    assert len({d["message_id"] for d in shown}) == 1
    assert shown[0] == shown[1] == shown[2]
    assert [f["filename"] for f in shown[0]["files"]] == ["orders.pdf"]
    made = http.post(f"{DRAFTS}/{found[1]['id']}/create-order", json={})
    assert made.status_code == 201, made.text
    after = by_position(http)
    assert [(d["position"], d["status"]) for d in after if d["status"] != "created"] == [
        (0, found[0]["status"]),
        (2, found[2]["status"]),
    ]
    assert http.get(f"{DRAFTS}/{found[1]['id']}").json()["status"] == "created"


async def test_orders_of_one_mail_are_not_duplicates_of_each_other(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    world(http)
    answering(
        monkeypatch,
        mailed(*(order(street, page, FILE) for page, street in enumerate(STREETS, 1))),
    )
    await deliver(company_engine, tenant, orders_mail(STREETS, FILE))
    await read_with_claude(company_engine, tenant)
    found = by_position(http)
    assert {d["client_file_number"] for d in found} == {FILE}
    assert [d["status"] for d in found] == ["ready", "ready", "ready"]
    first = http.post(f"{DRAFTS}/{found[0]['id']}/create-order", json={})
    assert first.status_code == 201, first.text
    touched = http.post(f"{DRAFTS}/{found[1]['id']}/change", json={"tier": "rush"})
    assert touched.status_code == 200, touched.text
    second = http.get(f"{DRAFTS}/{found[1]['id']}").json()
    assert second["duplicate_of_order_id"] is None
    assert second["changes"] == []
    assert second["status"] == "ready"
    made = http.post(f"{DRAFTS}/{found[1]['id']}/create-order", json={})
    assert made.status_code == 201, made.text
    assert made.json()["id"] != first.json()["id"]
    assert made.json()["property_street"] == STREETS[1]
    assert http.get(f"{DRAFTS}/{found[2]['id']}").json()["duplicate_of_order_id"] is None
    answering(
        monkeypatch,
        mailed(
            *(order(street, page, FILE) for page, street in enumerate(STREETS, 1)),
            order(STREETS[0], 1, FILE),
        ),
    )
    await reading_again(company_engine, tenant, found[0]["message"]["id"])
    fourth = by_position(http)[3]
    assert fourth["duplicate_of_order_id"] == first.json()["id"]
    assert fourth["status"] == "needs_review"
    refused = http.post(f"{DRAFTS}/{fourth['id']}/create-order", json={})
    assert problem(refused) == (409, "intake.duplicate_order")


def world_id(http: TestClient, code: str) -> str:
    return next(c["id"] for c in http.get("/api/clients").json() if c["code"] == code)


async def test_a_second_reading_keeps_each_draft_and_closes_the_extra_ones(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    first = await split(http, company_engine, tenant, monkeypatch)
    message = first[0]["message"]["id"]
    changed = http.post(f"{DRAFTS}/{first[1]['id']}/change", json={"property_street": "99 Oak St"})
    assert changed.status_code == 200, changed.text
    answering(monkeypatch, mailed(order(STREETS[0], 1), order(STREETS[1], 2)))
    await reading_again(company_engine, tenant, message)
    second = http.get(f"{DRAFTS}/{first[2]['id']}").json()
    mine = {d["position"]: d for d in await all_drafts(http, first)}
    assert [mine[p]["id"] for p in (0, 1, 2)] == [d["id"] for d in first]
    assert mine[1]["property_street"] == "99 Oak St"
    assert (second["status"], second["dismiss_reason"]) == ("dismissed", FEWER)
    assert [e["by"] for e in second["history"] if e["step"] == "dismissed"] == [None]
    assert await row_count(company_engine, tenant) == 3
    answering(monkeypatch, mailed(order(STREETS[0], 1)))
    await reading_again(company_engine, tenant, message)
    mine = {d["position"]: d for d in await all_drafts(http, first)}
    assert (mine[1]["status"], mine[1]["dismiss_reason"]) == ("dismissed", FEWER)
    assert mine[0]["status"] != "dismissed"
    assert await row_count(company_engine, tenant) == 3


@pytest.mark.usefixtures("keyed")
async def test_a_reading_that_finds_the_orders_again_brings_back_the_dismissed_draft(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    first = await split(http, company_engine, tenant, monkeypatch)
    message = first[0]["message"]["id"]
    answering(monkeypatch, mailed(order(STREETS[0], 1), order(STREETS[1], 2)))
    await reading_again(company_engine, tenant, message)
    assert http.get(f"{DRAFTS}/{first[2]['id']}").json()["status"] == "dismissed"
    answering(monkeypatch, mailed(*(order(street, page) for page, street in enumerate(STREETS, 1))))
    await reading_again(company_engine, tenant, message)
    after = await all_drafts(http, first)
    assert [d["status"] for d in after] == ["ready", "ready", "ready"]
    assert [d["dismiss_reason"] for d in after] == [None, None, None]
    back = [e for e in after[2]["history"] if e["step"] == "reopened"]
    assert [(e["by"], e["detail"]["reason"]) for e in back] == [
        (None, "Found again on a new reading of this mail.")
    ]
    assert not [e for e in after[1]["history"] if e["step"] == "reopened"]
    assert message_status(owner, tenant) == "drafted"
    assert await row_count(company_engine, tenant) == 3


@pytest.mark.usefixtures("keyed")
@pytest.mark.parametrize("closed", ["dismissed", "created"])
async def test_a_lower_closed_draft_leaves_the_extra_drafts_for_a_person(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    closed: str,
) -> None:
    http = acting(served, tenant)
    first = await split(http, company_engine, tenant, monkeypatch)
    message = first[0]["message"]["id"]
    if closed == "dismissed":
        gone = http.post(f"{DRAFTS}/{first[0]['id']}/dismiss", json={"reason": "Not ours"})
        assert gone.status_code == 200, gone.text
    else:
        assert http.post(f"{DRAFTS}/{first[0]['id']}/create-order", json={}).status_code == 201
    answering(monkeypatch, mailed(order(STREETS[0], 1)))
    await reading_again(company_engine, tenant, message)
    mine = await all_drafts(http, first)
    assert mine[0]["status"] == closed
    assert [d["status"] for d in mine[1:]] == ["ready", "ready"]
    assert [d["dismiss_reason"] for d in mine[1:]] == [None, None]


@pytest.mark.usefixtures("keyed")
async def test_a_created_draft_is_never_closed_by_a_fewer_reading(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    first = await split(http, company_engine, tenant, monkeypatch)
    message = first[0]["message"]["id"]
    assert http.post(f"{DRAFTS}/{first[2]['id']}/create-order", json={}).status_code == 201
    answering(monkeypatch, mailed(order(STREETS[0], 1)))
    assert http.post(f"{DRAFTS}/{first[0]['id']}/retry").status_code == 200
    await reading_again(company_engine, tenant, message)
    mine = {d["position"]: d for d in await all_drafts(http, first)}
    assert mine[2]["status"] == "created"
    assert (mine[1]["status"], mine[1]["dismiss_reason"]) == ("dismissed", FEWER)
    back = http.post(f"{DRAFTS}/{first[1]['id']}/reopen")
    assert back.status_code == 200, back.text
    assert back.json()["status"] != "dismissed"


@pytest.mark.usefixtures("keyed")
@pytest.mark.parametrize("kind", ["new_order", "change", "question"])
async def test_only_a_new_order_can_be_ready(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    kind: str,
) -> None:
    http = acting(served, tenant)
    world(http)
    answering(monkeypatch, mailed(order(STREETS[0], 1), kind=kind))
    await deliver(company_engine, tenant, orders_mail(STREETS[:1]))
    await read_with_claude(company_engine, tenant)
    [draft] = drafts(http)
    assert (draft["kind"], draft["status"], draft["missing"]) == (
        kind,
        "ready" if kind == "new_order" else "needs_review",
        [],
    )
    assert draft["duplicate_of_order_id"] is None


async def all_drafts(http: TestClient, first: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return [http.get(f"{DRAFTS}/{d['id']}").json() for d in first]


async def row_count(engine: AsyncEngine, tenant: UUID) -> int:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return await ctx.db.scalar(select(func.count()).select_from(IntakeDraft)) or 0


@pytest.mark.usefixtures("keyed")
async def test_dismissing_one_order_of_a_mail_leaves_the_others(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    found = await split(http, company_engine, tenant, monkeypatch)
    assert message_status(owner, tenant) == "drafted"
    gone = http.post(f"{DRAFTS}/{found[2]['id']}/dismiss", json={"reason": "Not ours"})
    assert gone.status_code == 200, gone.text
    assert message_status(owner, tenant) == "drafted"
    waiting = [d["id"] for d in by_position(http) if d["status"] != "dismissed"]
    assert waiting == [found[0]["id"], found[1]["id"]]
    for number in (0, 1):
        http.post(f"{DRAFTS}/{found[number]['id']}/dismiss", json={"reason": "Not ours"})
    assert message_status(owner, tenant) == "dismissed"
    assert http.post(f"{DRAFTS}/{found[1]['id']}/reopen").status_code == 200
    assert message_status(owner, tenant) == "drafted"


async def test_each_draft_keeps_its_own_checks_and_shares_the_mail_steps(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    found = await split(http, company_engine, tenant, monkeypatch, STREETS[:2])
    assert http.post(f"{DRAFTS}/{found[1]['id']}/change", json={"tier": "rush"}).status_code == 200
    shown = [http.get(f"{DRAFTS}/{d['id']}").json()["history"] for d in found]
    for history in shown:
        steps = [e["step"] for e in history]
        assert {"received", "read_files", "read_with_claude"} <= set(steps)
        assert "checked" in steps
        [claude] = [e for e in history if e["step"] == "read_with_claude"]
        assert claude["detail"]["orders"] == 2
    assert "changed" not in [e["step"] for e in shown[0]]
    assert "changed" in [e["step"] for e in shown[1]]
    assert [e["step"] for e in shown[0]].count("checked") >= 1
    assert [e["step"] for e in shown[1]].count("checked") >= 1
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        mine = list(
            await ctx.db.scalars(
                select(IntakeEvent.draft_id).where(IntakeEvent.step == Step.CHECKED)
            )
        )
    assert {UUID(d["id"]) for d in found} <= set(mine)


MAIL_FORM = pdf([FORM])


@pytest.fixture
def case(request: pytest.FixtureRequest) -> str:
    if request.param.startswith("claude"):
        request.getfixturevalue("keyed")
    return request.param


@pytest.mark.parametrize(
    "case",
    ["claude_question", "claude_silent", "rules_question", "rules_form"],
    indirect=True,
)
async def test_a_mail_without_orders_is_sorted_and_waits_for_a_person(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    case: str,
) -> None:
    http = acting(served, tenant)
    if case == "rules_question":
        world(http)
        raw = mail(
            "Can you tell me when order 4192254-2 will be done?",
            sender=f"Orders <{KEY_ADDRESS}>",
        )
    elif case == "rules_form":
        samples(http)
        raw = hale()
    else:
        world(http)
        answering(monkeypatch, mailed(kind="question") if case == "claude_question" else None)
        body = gmail_forward([f"Orders <{KEY_ADDRESS}>"], "Please see the attached.")
        raw = mail(body, sender="Pat <pat@outer.example>", files=[("form.pdf", PDF, MAIL_FORM)])
    await deliver(company_engine, tenant, raw)
    await read_with_claude(company_engine, tenant)
    [draft] = drafts(http)
    expected = {
        "claude_question": ("question", "needs_review"),
        "claude_silent": ("new_order", None),
        "rules_question": ("question", "needs_review"),
        "rules_form": ("new_order", "ready"),
    }[case]
    assert draft["kind"] == expected[0]
    if expected[1] is not None:
        assert draft["status"] == expected[1]
    if case == "claude_question":
        assert draft["property_street"] == "12 Elm St"
    if case == "rules_question":
        gone = http.post(
            f"{DRAFTS}/{draft['id']}/dismiss", json={"reason": "A question, not an order"}
        )
        assert gone.status_code == 200, gone.text
        assert gone.json()["status"] == "dismissed"


async def test_a_cancel_is_linked_to_the_open_order_and_waits(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    existing = http.post(
        "/api/orders/add",
        json={
            "client_id": ids["KEY"],
            "product_id": ids["TO"],
            "client_file_number": "26-0412",
            "property_street": "12 Elm St",
            "property_city": "Dover",
            "property_state": "DE",
        },
    )
    assert existing.status_code == 201, existing.text
    quote = "File Number: 26-0412"
    cancel = answer(
        client_file_number=said("26-0412", quote),
        product=said("Two Owner Search", "Product: Two Owner Search"),
        parcel_number=said(parcel("12 Elm St")[15:], parcel("12 Elm St")),
        property_street=said("12 Elm St", line("12 Elm St")),
        property_city=said("Dover", line("12 Elm St")),
        property_state=said("DE", line("12 Elm St")),
        property_zip=said("19901", line("12 Elm St")),
    )
    answering(monkeypatch, mailed(cancel, kind="cancel"))
    page = (
        "File Number: 26-0412",
        "Product: Two Owner Search",
        line("12 Elm St"),
        parcel("12 Elm St"),
    )
    sent = [("cancel.pdf", PDF, pdf([page]))]
    await deliver(
        company_engine, tenant, mail("Please cancel.", sender=f"Orders <{KEY_ADDRESS}>", files=sent)
    )
    await read_with_claude(company_engine, tenant)
    [draft] = drafts(http)
    assert draft["duplicate_of_order_id"] == existing.json()["id"]
    assert (draft["kind"], draft["status"]) == ("cancel", "needs_review")
    history = http.get(f"{DRAFTS}/{draft['id']}").json()["history"]
    assert [e for e in history if e["step"] == "checked"][-1]["detail"]["kind"] == "cancel"
    await deliver(
        company_engine,
        tenant,
        mail(
            "Please cancel.",
            subject="Cancel",
            sender="Stranger <someone@unknown.example>",
            files=sent,
        ),
    )
    await read_with_claude(company_engine, tenant)
    stranger = next(d for d in drafts(http) if d["message"]["subject"] == "Cancel")
    assert stranger["duplicate_of_order_id"] is None
    assert (stranger["kind"], stranger["status"]) == ("cancel", "needs_review")


async def test_more_orders_than_kept_are_noted(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    world(http)
    streets = tuple(f"{number} Elm St" for number in range(1, 22))
    answering(monkeypatch, mailed(*(order(street, 1) for street in streets)))
    await deliver(company_engine, tenant, orders_mail(streets[:1]))
    await read_with_claude(company_engine, tenant)
    found = by_position(http)
    assert len(found) == 20
    history = http.get(f"{DRAFTS}/{found[0]['id']}").json()["history"]
    [claude] = [e for e in history if e["step"] == "read_with_claude"]
    assert claude["detail"]["orders"] == 21
    assert claude["detail"]["kept"] == 20


async def test_the_sweep_leaves_a_split_mail_alone(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    before = await split(http, company_engine, tenant, monkeypatch)
    await jobs.repair(company_engine, datetime.now(UTC) + timedelta(hours=1))
    assert [d["id"] for d in by_position(http)] == [d["id"] for d in before]
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        recovered = await ctx.db.scalar(
            select(func.count()).select_from(IntakeEvent).where(IntakeEvent.step == Step.RECOVERED)
        )
    assert recovered == 0


@pytest.mark.usefixtures("keyed")
async def test_a_reading_takes_the_message_lock_before_any_draft(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    first = await split(http, company_engine, tenant, monkeypatch)
    message = first[0]["message"]["id"]
    with owner.begin() as db:
        db.execute(text("SELECT id FROM intake_messages WHERE id = :m FOR UPDATE"), {"m": message})
        reading = asyncio.create_task(reading_again(company_engine, tenant, message))
        await asyncio.sleep(1)
        assert not reading.done()
        held = db.execute(
            text("SELECT id FROM intake_drafts WHERE message_id = :m FOR UPDATE NOWAIT"),
            {"m": message},
        ).all()
        assert len(held) == 3
    await asyncio.wait_for(reading, 30)
