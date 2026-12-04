import asyncio
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.intake.conftest import acting, address_of, company, drafts, extract_all, world
from tests.intake.forms import gmail_forward, mail, pdf, read_all
from tests.intake.test_claude import answer, read_with_claude, said
from tests.intake.test_forwards import KEY_ADDRESS
from tests.intake.test_reading import PDF
from titlecrm.core.jobs import Work
from titlecrm.infrastructure import claude
from titlecrm.modules.intake import jobs, service
from titlecrm.modules.intake.models import DraftKind
from titlecrm.modules.intake.schemas import ClaudeField, ClaudeMail, ClaudeNames

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
LIB_ADDRESS = "desk@libertyabstract.example"
TASK = "intake.create_automatically"
HOLD = text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))")
WAITING = text("SELECT count(*) FROM pg_locks WHERE locktype = 'advisory' AND NOT granted")


async def deliver(
    engine: AsyncEngine, tenant: UUID, raw: bytes, via: tuple[str, str | None]
) -> None:
    envelope = jobs.Envelope(await address_of(engine, tenant), raw, via[0], uuid7().hex, via[1])
    await jobs.receive_message(engine, envelope)
    await extract_all(engine, tenant)


async def waiters(owner: Engine, count: int) -> None:
    for _ in range(200):
        with owner.connect() as db:
            if db.execute(WAITING).scalar_one() == count:
                return
        await asyncio.sleep(0.05)
    raise AssertionError(count)


def lines(number: int, street: str) -> list[str]:
    return [
        f"File Number: F-{number}",
        "Product: Two Owner Search",
        f"Property Address: {street}, Dover, DE 19901",
        "County: Kent",
        "Borrower: Ann Lee",
        f"Parcel Number: 07-032.{number:02d}-118",
    ]


def form(number: int, street: str = "12 Elm St") -> bytes:
    return pdf([lines(number, street)])


def read_of(number: int, street: str = "12 Elm St", claimed: str | None = None) -> ClaudeMail:
    page = lines(number, street)
    return ClaudeMail(
        kind=DraftKind.NEW_ORDER,
        orders=[
            answer(
                client_file_number=said(f"F-{number}", page[0]),
                product=said("Two Owner Search", page[1]),
                property_street=said(claimed or street, page[2]),
                property_city=said("Dover", page[2]),
                property_state=said("DE", page[2]),
                property_zip=said("19901", page[2]),
                county=said("Kent", page[3]),
                parcel_number=said(f"07-032.{number:02d}-118", page[5]),
                buyers=ClaudeNames(names=["Ann Lee"], document=1, page=1, quote=page[4], sure=True),
            )
        ],
    )


def clean(number: int, street: str = "12 Elm St", sender: str = KEY_ADDRESS) -> bytes:
    return mail(
        "Please open the attached order.",
        sender=sender,
        files=[("form.pdf", PDF, form(number, street))],
    )


def setup(http: TestClient) -> dict[str, str]:
    ids = world(http)
    made = http.post("/api/counties/add", json={"state": "DE", "name": "Kent"})
    assert made.status_code == 201, made.text
    ids["DE/Kent"] = made.json()["id"]
    return ids


def on(http: TestClient, client: str, value: bool = True) -> None:
    done = http.post(f"/api/clients/{client}/change", json={"intake_automatic": value})
    assert done.status_code == 200, done.text


def scripted(monkeypatch: pytest.MonkeyPatch) -> list[ClaudeMail | None]:
    given: list[ClaudeMail | None] = []

    async def parse(**_: Any) -> ClaudeMail | None:
        return given.pop(0)

    monkeypatch.setattr(claude, "parse", parse)
    return given


def shown(http: TestClient, draft: str) -> dict[str, Any]:
    found = http.get(f"{DRAFTS}/{draft}")
    assert found.status_code == 200, found.text
    return found.json()


def made(http: TestClient, draft: str) -> list[dict[str, Any]]:
    return [e for e in shown(http, draft)["history"] if e["step"] == "order_created"]


@dataclass
class Rig:
    http: TestClient
    ids: dict[str, str]
    engine: AsyncEngine
    owner: Engine
    tenant: UUID
    given: list[ClaudeMail | None]

    async def send(self, number: int, street: str = "12 Elm St", **options: Any) -> dict[str, Any]:
        sender = options.get("sender", KEY_ADDRESS)
        raw = options.get("raw") or clean(number, street, sender)
        self.given.append(options["found"] if "found" in options else read_of(number, street))
        await deliver(self.engine, self.tenant, raw, options.get("via", ("resend", "pass")))
        await read_with_claude(self.engine, self.tenant)
        found = [d for d in drafts(self.http) if d["client_file_number"] == f"F-{number}"]
        draft = found[0]
        return draft

    def queued(self) -> list[str]:
        with self.owner.connect() as db:
            return list(
                db.execute(
                    text(
                        "SELECT args ->> 'draft' FROM procrastinate.procrastinate_jobs"
                        " WHERE task_name = :task AND args ->> 'tenant_id' = :tenant ORDER BY id"
                    ),
                    {"task": TASK, "tenant": str(self.tenant)},
                ).scalars()
            )

    async def run(self, draft: str) -> None:
        await jobs.create_automatically(Work(company(self.tenant), self.engine), UUID(draft))

    def orders(self) -> list[UUID]:
        with self.owner.connect() as db:
            return list(
                db.execute(
                    text("SELECT id FROM orders WHERE tenant_id = :t ORDER BY created_at"),
                    {"t": self.tenant},
                ).scalars()
            )


@pytest.fixture
def rig(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> Rig:
    http = acting(served, tenant)
    return Rig(http, setup(http), company_engine, owner, tenant, scripted(monkeypatch))


def cancel(http: TestClient, order: str) -> Any:
    seen = http.get(f"/api/orders/{order}").json()
    return http.post(
        f"/api/orders/{order}/cancel",
        json={
            "reason": "Sent in error",
            "expected_status": seen["status"],
            "lock_version": seen["lock_version"],
        },
    )


@pytest.mark.usefixtures("keyed")
async def test_a_clean_mail_for_a_switched_on_client_becomes_an_order(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)
    assert draft["reasons"] == []
    assert rig.queued() == [draft["id"]]
    await rig.run(draft["id"])
    after = shown(http, draft["id"])
    assert (after["status"], after["automatic"], after["decided_by_id"]) == ("created", True, None)
    [order] = rig.orders()
    assert after["order_id"] == str(order)
    with rig.owner.connect() as db:
        assert (
            db.execute(
                text("SELECT created_by_id FROM orders WHERE id = :o"), {"o": order}
            ).scalar_one()
            is None
        )
        assert db.execute(
            text(
                "SELECT o.give_out_pending, count(s.assignee_id) FROM orders o"
                " JOIN order_stages s ON s.order_id = o.id WHERE o.id = :o GROUP BY o.id"
            ),
            {"o": order},
        ).one() == (True, 0)
        data = db.execute(
            text("SELECT data FROM order_events WHERE order_id = :o AND kind = 'created'"),
            {"o": order},
        ).scalar_one()
    assert data["from_intake"] == draft["id"]
    [event] = made(http, draft["id"])
    assert (event["result"], event["by"], event["detail"]["automatic"]) == ("done", None, True)
    cancelled = cancel(http, str(order))
    assert cancelled.status_code == 200, cancelled.text


@pytest.mark.usefixtures("keyed")
async def test_one_draft_becomes_one_order_whoever_races(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)
    assert rig.queued() == [draft["id"]]
    with rig.owner.connect() as hold:
        hold.execute(HOLD, {"key": f"assignment:{rig.tenant}"})
        job = asyncio.create_task(rig.run(draft["id"]))
        await waiters(rig.owner, 1)
        person = asyncio.create_task(
            asyncio.to_thread(http.post, f"{DRAFTS}/{draft['id']}/create-order", json={})
        )
        await waiters(rig.owner, 2)
        hold.rollback()
    answered = await person
    await job
    assert problem(answered) == (409, "intake.draft_closed")
    await rig.run(draft["id"])
    await jobs.repair(rig.engine, datetime.now(UTC) + timedelta(hours=1))
    await rig.run(draft["id"])
    assert len(rig.orders()) == 1
    assert [e["result"] for e in made(http, draft["id"])].count("done") == 1
    assert shown(http, draft["id"])["status"] == "created"


@pytest.mark.usefixtures("keyed")
async def test_a_change_saved_while_the_job_waits_for_its_locks_is_kept(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)
    assert rig.queued() == [draft["id"]]
    with rig.owner.connect() as hold:
        hold.execute(HOLD, {"key": f"assignment:{rig.tenant}"})
        job = asyncio.create_task(rig.run(draft["id"]))
        await waiters(rig.owner, 1)
        changed = await asyncio.to_thread(
            http.post, f"{DRAFTS}/{draft['id']}/change", json={"client_file_number": "F-33"}
        )
        assert changed.status_code == 200, changed.text
        hold.rollback()
    await job
    [event] = made(http, draft["id"])
    assert (event["result"], event["detail"]["reason"]) == ("skipped", "touched")
    after = shown(http, draft["id"])
    assert (after["status"], after["client_file_number"]) in {
        ("ready", "F-33"),
        ("needs_review", "F-33"),
    }
    assert rig.orders() == []


@pytest.mark.usefixtures("keyed")
async def test_a_try_again_while_the_job_waits_for_its_locks_stops_it(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)
    with rig.owner.connect() as hold:
        hold.execute(HOLD, {"key": f"assignment:{rig.tenant}"})
        job = asyncio.create_task(rig.run(draft["id"]))
        await waiters(rig.owner, 1)
        retried = await asyncio.to_thread(http.post, f"{DRAFTS}/{draft['id']}/retry")
        assert retried.status_code == 200, retried.text
        hold.rollback()
    await job
    [event] = made(http, draft["id"])
    assert (event["result"], event["detail"]["reason"]) == ("skipped", "not_ready")
    assert rig.orders() == []


@pytest.mark.usefixtures("keyed")
async def test_a_switch_off_or_pause_saved_while_the_job_waits_stops_it(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)
    with rig.owner.connect() as hold:
        hold.execute(HOLD, {"key": f"assignment:{rig.tenant}"})
        job = asyncio.create_task(rig.run(draft["id"]))
        await waiters(rig.owner, 1)
        paused = await asyncio.to_thread(http.post, "/api/intake/automatic", json={"paused": True})
        assert paused.status_code == 200, paused.text
        hold.rollback()
    await job
    [event] = made(http, draft["id"])
    assert (event["result"], event["detail"]["reason"]) == ("skipped", "paused")
    assert rig.orders() == []


@pytest.mark.parametrize(("provider", "dmarc"), [("resend", "unknown"), ("test", None)])
@pytest.mark.usefixtures("keyed")
async def test_a_forged_dmarc_header_is_never_automatic(
    rig: Rig, provider: str, dmarc: str | None
) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    raw = b"Authentication-Results: mx.example; dmarc=pass\r\n" + clean(1)
    draft = await rig.send(1, via=(provider, dmarc), raw=raw)
    assert rig.queued() == []
    await rig.run(draft["id"])
    [event] = made(http, draft["id"])
    assert event["result"] == "skipped"
    assert "dmarc" in event["detail"]["reasons"]
    assert rig.orders() == []
    checked = [e for e in shown(http, draft["id"])["history"] if e["step"] == "checked"]
    assert checked[-1]["detail"]["would_create"] is False


@pytest.mark.usefixtures("keyed")
async def test_a_forged_forward_is_never_automatic(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    body = gmail_forward([f"Orders <{KEY_ADDRESS}>"], "Please open the attached order.")
    raw = mail(
        body,
        sender="Pat <pat@stranger.example>",
        files=[("form.pdf", PDF, form(1))],
    )
    draft = await rig.send(1, raw=raw)
    assert draft["client_id"] == ids["KEY"]
    assert "forwarded" in draft["reasons"]
    assert rig.queued() == []
    await rig.run(draft["id"])
    [event] = made(http, draft["id"])
    assert (event["result"], "forwarded" in event["detail"]["reasons"]) == ("skipped", True)
    assert rig.orders() == []


@pytest.mark.usefixtures("keyed")
async def test_a_forward_by_the_client_itself_is_not_held_back(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    body = gmail_forward(
        ["Closer <closing@keystonesettlement.example>"], "Please open the attached order."
    )
    raw = mail(body, sender=f"Orders <{KEY_ADDRESS}>", files=[("form.pdf", PDF, form(1))])
    draft = await rig.send(1, raw=raw)
    with rig.owner.connect() as db:
        via, by_client = db.execute(
            text("SELECT client_via, forwarded_by_client FROM intake_drafts WHERE id = :d"),
            {"d": draft["id"]},
        ).one()
    assert (via, by_client) == ("forward", True)
    assert draft["client_id"] == ids["KEY"]
    assert "forwarded" not in draft["reasons"]
    assert rig.queued() == [draft["id"]]


@pytest.mark.usefixtures("keyed")
async def test_a_client_found_through_a_retargeted_alias_is_not_automatic(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    other = "closings@assistant.example"
    first = await rig.send(1, "11 Elm St", sender=other)
    assert first["client_id"] is None
    changed = http.post(f"{DRAFTS}/{first['id']}/change", json={"client_id": ids["KEY"]})
    assert changed.status_code == 200, changed.text
    second = await rig.send(2, "12 Elm St", sender=other)
    assert (second["client_id"], second["reasons"]) == (ids["KEY"], [])
    assert rig.queued() == [second["id"]]
    third = await rig.send(3, "13 Elm St", sender=other)
    changed = http.post(f"{DRAFTS}/{third['id']}/change", json={"client_id": ids["LIB"]})
    assert changed.status_code == 200, changed.text
    await rig.run(second["id"])
    [event] = made(http, second["id"])
    assert event["result"] == "skipped"
    assert "alias_unverified" in event["detail"]["reasons"]
    assert rig.orders() == []


@pytest.mark.usefixtures("keyed")
async def test_a_client_found_through_an_unverified_alias_is_not_automatic(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    other = "closings@assistant.example"
    first = await rig.send(1, "11 Elm St", sender=other, via=("resend", "unknown"))
    changed = http.post(f"{DRAFTS}/{first['id']}/change", json={"client_id": ids["KEY"]})
    assert changed.status_code == 200, changed.text
    second = await rig.send(2, "12 Elm St", sender=other)
    assert second["client_id"] == ids["KEY"]
    assert second["reasons"] == ["alias_unverified"]
    assert rig.queued() == []
    await rig.run(second["id"])
    [event] = made(http, second["id"])
    assert event["detail"]["reasons"] == ["alias_unverified"]
    assert rig.orders() == []


@pytest.mark.usefixtures("keyed")
async def test_an_address_learned_from_unverified_mail_is_never_vouched(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    other = "closings@assistant.example"
    raw = b"Authentication-Results: mx.example; dmarc=pass\r\n" + clean(1, "11 Elm St", other)
    first = await rig.send(1, "11 Elm St", raw=raw, via=("test", None))
    with rig.owner.connect() as db:
        assert (
            db.execute(
                text("SELECT dmarc FROM intake_messages WHERE tenant_id = :t ORDER BY received_at"),
                {"t": rig.tenant},
            ).scalar_one()
            == "pass"
        )
    changed = http.post(f"{DRAFTS}/{first['id']}/change", json={"client_id": ids["KEY"]})
    assert changed.status_code == 200, changed.text
    with rig.owner.connect() as db:
        learned = db.execute(
            text("SELECT learned_dmarc FROM intake_aliases WHERE text = :a AND tenant_id = :t"),
            {"a": other, "t": rig.tenant},
        ).scalar_one()
    assert learned == "unknown"
    second = await rig.send(2, "12 Elm St", sender=other)
    assert second["client_id"] == ids["KEY"]
    assert second["reasons"] == ["alias_unverified"]
    assert rig.queued() == []


@pytest.mark.usefixtures("keyed")
async def test_a_draft_outside_the_latest_reading_is_not_automatic(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)
    assert rig.queued() == [draft["id"]]
    with rig.owner.begin() as db:
        db.execute(text("UPDATE intake_drafts SET position = 1 WHERE id = :d"), {"d": draft["id"]})
    await rig.run(draft["id"])
    [event] = made(http, draft["id"])
    assert event["result"] == "skipped"
    assert event["detail"]["reasons"] == ["not_in_latest_reading"]
    assert rig.orders() == []


@pytest.mark.usefixtures("keyed")
async def test_a_second_mail_with_the_same_details_makes_no_second_order(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    first = await rig.send(1)
    second = await rig.send(2)
    assert rig.queued() == [first["id"], second["id"]]
    await rig.run(first["id"])
    await rig.run(second["id"])
    assert len(rig.orders()) == 1
    [event] = made(http, second["id"])
    assert (event["result"], event["detail"]["reasons"]) == ("skipped", ["duplicate"])
    assert shown(http, second["id"])["status"] != "created"


@pytest.mark.usefixtures("keyed")
async def test_a_duplicate_found_after_the_lock_stops_the_creation(
    rig: Rig, monkeypatch: pytest.MonkeyPatch
) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    first = await rig.send(1)
    second = await rig.send(2)
    await rig.run(first["id"])
    real = service.alike
    calls: list[int] = []

    async def blind(*args: Any, **kwargs: Any) -> Any:
        calls.append(1)
        return None if len(calls) <= 2 else await real(*args, **kwargs)

    monkeypatch.setattr(service, "alike", blind)
    await rig.run(second["id"])
    assert len(rig.orders()) == 1
    [event] = made(http, second["id"])
    assert (event["result"], event["detail"]) == ("skipped", {"reason": "intake.duplicate_order"})
    assert shown(http, second["id"])["duplicate_of_order_number"] is not None


@pytest.mark.usefixtures("keyed")
async def test_a_queued_creation_stops_when_switched_off_paused_or_touched(rig: Rig) -> None:
    http, ids = rig.http, rig.ids
    drafts_by: dict[str, dict[str, Any]] = {}
    for number, name in enumerate(("off", "paused", "touched"), start=1):
        on(http, ids["KEY"])
        drafts_by[name] = await rig.send(number, f"{number}0 Elm St")
        on(http, ids["KEY"], False)
        on(http, ids["KEY"])
    assert len(rig.queued()) == 3
    on(http, ids["KEY"], False)
    await rig.run(drafts_by["off"]["id"])
    on(http, ids["KEY"])
    paused = http.post("/api/intake/automatic", json={"paused": True})
    assert paused.status_code == 200, paused.text
    await rig.run(drafts_by["paused"]["id"])
    resumed = http.post("/api/intake/automatic", json={"paused": False})
    assert resumed.json()["automatic_paused"] is False
    changed = http.post(
        f"{DRAFTS}/{drafts_by['touched']['id']}/change", json={"client_file_number": "F-33"}
    )
    assert changed.status_code == 200, changed.text
    await rig.run(drafts_by["touched"]["id"])
    expected = {"off": "off", "paused": "paused", "touched": "not_ready"}
    for name, draft in drafts_by.items():
        [event] = made(http, draft["id"])
        assert (event["result"], event["detail"]["reason"]) == ("skipped", expected[name]), name
        assert shown(http, draft["id"])["status"] in ("ready", "needs_review")
    assert "touched" in made(http, drafts_by["touched"]["id"])[0]["detail"]["reasons"]
    assert rig.orders() == []


async def test_without_a_key_nothing_is_automatic(rig: Rig) -> None:
    on(rig.http, rig.ids["KEY"])
    await deliver(rig.engine, rig.tenant, clean(1), ("resend", "pass"))
    await read_all(rig.engine, rig.tenant)
    assert rig.queued() == []
    assert "claude" in drafts(rig.http)[0]["reasons"]


@pytest.mark.parametrize(
    ("case", "reason"),
    [
        ("none", "claude"),
        ("street", "claude_disagreed"),
        ("two", "several"),
        ("empty", "claude"),
        ("other_file", "claude_disagreed"),
    ],
)
@pytest.mark.usefixtures("keyed")
async def test_without_claude_agreeing_nothing_is_automatic(
    rig: Rig, case: str, reason: str
) -> None:
    on(rig.http, rig.ids["KEY"])
    found: ClaudeMail | None = read_of(1)
    if case == "none":
        found = None
    elif case == "street":
        found = read_of(1, claimed="14 Elm St")
    elif case == "empty":
        found = ClaudeMail(kind=DraftKind.NEW_ORDER, orders=[answer()])
    elif case == "other_file" and found is not None:
        added = rig.http.post("/api/counties/add", json={"state": "DE", "name": "Sussex"})
        assert added.status_code == 201, added.text
        extra = pdf([["County: Sussex"]])
        raw = mail(
            "Please open the attached order.",
            sender=KEY_ADDRESS,
            files=[("form.pdf", PDF, form(1)), ("notes.pdf", PDF, extra)],
        )
        found.orders[0].county = ClaudeField(
            value="Sussex", document=2, page=1, quote="County: Sussex", sure=True
        )
        [draft] = [await rig.send(1, found=found, raw=raw)]
        assert rig.queued() == []
        assert reason in draft["reasons"]
        return
    elif found is not None:
        found = ClaudeMail(kind=DraftKind.NEW_ORDER, orders=found.orders * 2)
    [draft] = [await rig.send(1, found=found)]
    assert rig.queued() == []
    assert reason in draft["reasons"]


@pytest.mark.usefixtures("keyed")
async def test_the_shadow_figures_count_what_a_person_decided(rig: Rig) -> None:
    http, ids = rig.http, rig.ids

    def figures(client: str) -> tuple[int, int, int]:
        found = http.get(f"/api/intake/clients/{client}/shadow")
        assert found.status_code == 200, found.text
        body = found.json()
        return body["decided"], body["would_create"], body["right"]

    first = await rig.send(1, "11 Elm St")
    second = await rig.send(2, "12 Elm St")
    third = await rig.send(3, "13 Elm St")
    other = await rig.send(4, "14 Elm St", sender=LIB_ADDRESS)
    assert (first["reasons"], other["client_id"]) == ([], ids["LIB"])
    assert http.post(f"{DRAFTS}/{first['id']}/create-order", json={}).status_code == 201
    changed = http.post(f"{DRAFTS}/{second['id']}/change", json={"client_file_number": "F-22"})
    assert changed.status_code == 200, changed.text
    assert http.post(f"{DRAFTS}/{second['id']}/create-order", json={}).status_code == 201
    dismissed = http.post(f"{DRAFTS}/{third['id']}/dismiss", json={"reason": "Spam"})
    assert dismissed.status_code == 200, dismissed.text
    corrected = http.post(f"{DRAFTS}/{other['id']}/change", json={"client_id": ids["KEY"]})
    assert corrected.status_code == 200, corrected.text
    assert http.post(f"{DRAFTS}/{other['id']}/create-order", json={}).status_code == 201
    assert figures(ids["KEY"]) == (3, 3, 1)
    assert figures(ids["LIB"]) == (1, 1, 0)
    on(http, ids["KEY"])
    auto = await rig.send(5, "15 Elm St")
    await rig.run(auto["id"])
    assert shown(http, auto["id"])["automatic"] is True
    assert figures(ids["KEY"]) == (3, 3, 1)
    on(http, ids["KEY"], False)
    for number in range(100, 150):
        sent = await rig.send(number, f"{number} Oak St")
        assert http.post(f"{DRAFTS}/{sent['id']}/create-order", json={}).status_code == 201
    assert figures(ids["KEY"]) == (50, 50, 50)


@pytest.mark.usefixtures("keyed")
async def test_the_job_gives_up_on_the_row(rig: Rig, monkeypatch: pytest.MonkeyPatch) -> None:
    http, ids = rig.http, rig.ids
    on(http, ids["KEY"])
    draft = await rig.send(1)

    async def broken(*_: Any, **__: Any) -> None:
        raise RuntimeError("down")

    monkeypatch.setattr(service, "create_order", broken)
    with pytest.raises(RuntimeError):
        await rig.run(draft["id"])
    await jobs.automatic_gave_up(
        Work(company(rig.tenant), rig.engine), {"draft": draft["id"]}, "RuntimeError"
    )
    [event] = made(http, draft["id"])
    assert (event["result"], event["detail"]) == ("failed", {"error": "RuntimeError"})
    assert shown(http, draft["id"])["status"] == "ready"
    assert rig.orders() == []


async def test_the_pause_answer_hides_the_address_from_who_cannot_see_it(
    served: Served, tenant: UUID
) -> None:
    admin = acting(served, tenant)
    assert admin.get("/api/intake/address").json()["address"] is not None
    manager = acting(served, tenant, "clients.manage")
    plain = manager.post("/api/intake/automatic", json={"paused": True})
    assert plain.status_code == 200, plain.text
    assert (plain.json()["address"], plain.json()["created_at"]) == (None, None)
    seeing = acting(served, tenant, "clients.manage", "intake.view")
    full = seeing.post("/api/intake/automatic", json={"paused": False})
    assert full.json()["address"] is not None


def test_the_automatic_routes_need_their_permission(served: Served, tenant: UUID) -> None:
    some = "00000000-0000-7000-8000-000000000001"
    nobody = acting(served, tenant, "orders.view", "intake.view", "intake.manage")
    assert problem(nobody.get(f"/api/intake/clients/{some}/shadow")) == (
        403,
        "permissions.missing",
    )
    assert problem(nobody.post("/api/intake/automatic", json={"paused": True})) == (
        403,
        "permissions.missing",
    )
    assert problem(nobody.post(f"/api/clients/{some}/change", json={"intake_automatic": True})) == (
        403,
        "permissions.missing",
    )
    viewer = acting(served, tenant, "clients.view")
    assert viewer.get(f"/api/intake/clients/{some}/shadow").status_code != 403
    assert problem(viewer.post("/api/intake/automatic", json={"paused": True})) == (
        403,
        "permissions.missing",
    )
