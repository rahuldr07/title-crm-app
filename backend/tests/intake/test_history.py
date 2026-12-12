import logging
from datetime import UTC, date, datetime, timedelta
from types import SimpleNamespace
from typing import Any, NoReturn
from uuid import UUID, uuid7

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from procrastinate import JobContext
from procrastinate.jobs import Job
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.conftest import run_jobs
from tests.intake.conftest import PEOPLE, acting, company, deliver, drafts, extract_all, world
from tests.intake.forms import mail, pdf
from tests.intake.test_reading import PDF, hale, samples
from tests.intake.test_receive import mail as plain_mail
from tests.intake.test_receive import rows
from titlecrm.core.context import RequestContext
from titlecrm.core.database import transaction
from titlecrm.core.jobs import ATTEMPTS, Work, app, defer, retry_stalled, task
from titlecrm.core.models import InboundEvent
from titlecrm.infrastructure import claude
from titlecrm.modules.intake import jobs, parsing
from titlecrm.modules.intake.history import Result, Step, history, note
from titlecrm.modules.intake.models import DraftStatus, IntakeDraft, IntakeMessage, MessageStatus
from titlecrm.modules.intake.receiving import Outcome, new_draft
from titlecrm.modules.staff.models import StaffMember
from titlecrm.modules.staff.rules import Origin

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
LATER = timedelta(hours=1)
WITH_FILE = [("Fax.pdf", PDF, pdf([()]))]


async def steps(engine: AsyncEngine, tenant: UUID, message: UUID) -> list[tuple[str, str]]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return [(e.step.value, e.result.value) for e in await history(ctx, message)]


async def events(engine: AsyncEngine, tenant: UUID, message: UUID) -> dict[str, dict[str, Any]]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return {f"{e.step.value} {e.result.value}": e.detail for e in await history(ctx, message)}


async def sweep(engine: AsyncEngine) -> int:
    return await jobs.repair(engine, datetime.now(UTC) + LATER)


def queued(owner: Engine, tenant: UUID, name: str) -> int:
    with owner.connect() as db:
        return db.execute(
            text(
                "SELECT count(*) FROM procrastinate.procrastinate_jobs"
                " WHERE task_name = :name AND status = 'todo' AND args ->> 'tenant_id' = :tenant"
            ),
            {"name": name, "tenant": str(tenant)},
        ).scalar_one()


def oversize(monkeypatch: pytest.MonkeyPatch) -> bytes:
    monkeypatch.setattr(parsing, "MAX_MESSAGE_BYTES", 500)
    return plain_mail("<big@client.example>", "x" * 2000)


async def test_every_mail_is_a_row_at_once(company_engine: AsyncEngine, tenant: UUID) -> None:
    receipt = await deliver(company_engine, tenant, "plain_full", extract=False)
    assert receipt.message_id is not None
    [message], [draft] = await rows(company_engine, tenant)
    assert (message.status, draft.message_id, draft.status) == (
        MessageStatus.NEW,
        message.id,
        DraftStatus.NEEDS_REVIEW,
    )
    assert draft.problem is None
    assert await steps(company_engine, tenant, receipt.message_id) == [("received", "done")]


async def test_a_too_large_mail_is_a_row_with_its_problem(
    company_engine: AsyncEngine, tenant: UUID, monkeypatch: pytest.MonkeyPatch
) -> None:
    receipt = await deliver(company_engine, tenant, oversize(monkeypatch))
    assert receipt.outcome is Outcome.FAILED
    assert receipt.message_id is not None
    [_], [draft] = await rows(company_engine, tenant)
    assert (draft.problem, draft.status) == ("too_large", DraftStatus.NEEDS_REVIEW)
    assert await steps(company_engine, tenant, receipt.message_id) == [("received", "failed")]


async def test_a_repeated_mail_makes_one_row(company_engine: AsyncEngine, tenant: UUID) -> None:
    body = plain_mail("<twice@client.example>")
    await deliver(company_engine, tenant, body)
    again = await deliver(company_engine, tenant, body)
    assert again.outcome is Outcome.DUPLICATE
    _, held = await rows(company_engine, tenant)
    assert len(held) == 1


async def test_the_sweep_never_doubles_a_row(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    receipt = await deliver(company_engine, tenant, "plain_full", extract=False)
    assert receipt.message_id is not None
    async with transaction(company_engine, company(tenant)) as ctx:
        message = await ctx.db.get_one(IntakeMessage, receipt.message_id)
        await new_draft(ctx, message, problem=None, documents=False)
        await new_draft(ctx, message, problem="too_large", documents=True)
    await sweep(company_engine)
    await extract_all(company_engine, tenant)
    with owner.begin() as db:
        db.execute(text("DELETE FROM intake_drafts"))
    await sweep(company_engine)
    async with transaction(company_engine, company(tenant)) as ctx:
        message = await ctx.db.get_one(IntakeMessage, receipt.message_id)
        await new_draft(ctx, message, problem=None, documents=False)
    await extract_all(company_engine, tenant)
    await sweep(company_engine)
    _, held = await rows(company_engine, tenant)
    assert len(held) == 1
    assert held[0].problem is None


async def test_the_sweep_recovers_a_row_and_a_stuck_reading(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    stuck = await deliver(company_engine, tenant, "rush_two_line")
    lost = await deliver(company_engine, tenant, "plain_full", extract=False)
    assert lost.message_id is not None
    assert stuck.message_id is not None
    with owner.begin() as db:
        db.execute(
            text("DELETE FROM intake_drafts WHERE message_id = :id"), {"id": lost.message_id}
        )
        db.execute(
            text("UPDATE intake_drafts SET reading = 'reading' WHERE message_id = :id"),
            {"id": stuck.message_id},
        )
    assert await sweep(company_engine) == 2
    found = await events(company_engine, tenant, lost.message_id)
    assert "recovered done" in found
    assert found["read_email done"] is not None
    assert (await events(company_engine, tenant, stuck.message_id))["read_files failed"] == {
        "error": "stopped"
    }
    _, held = await rows(company_engine, tenant)
    assert sorted(d.reading for d in held) == ["done", "done"]
    assert await handled_events(company_engine, tenant) == [True, True]
    assert await sweep(company_engine) == 0


@pytest.mark.usefixtures("jobs")
async def test_a_jobs_last_failure_is_on_the_row(
    company_engine: AsyncEngine,
    tenant: UUID,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(*_: object) -> NoReturn:
        raise LookupError("private")

    monkeypatch.setattr("titlecrm.modules.intake.jobs.read_file", broken)
    receipt = await deliver(company_engine, tenant, mail("Fax.", files=WITH_FILE), extract=False)
    assert receipt.message_id is not None
    for _ in range(4):
        await run_jobs(company_engine)
        with owner.begin() as db:
            db.execute(
                text(
                    "UPDATE procrastinate.procrastinate_jobs SET scheduled_at = now()"
                    " WHERE status = 'todo'"
                )
            )
    [draft] = (await rows(company_engine, tenant))[1]
    assert draft.reading == "done"
    assert (await events(company_engine, tenant, receipt.message_id))["read_files failed"] == {
        "error": "LookupError"
    }
    assert (await steps(company_engine, tenant, receipt.message_id)).count(
        ("read_files", "failed")
    ) == 1
    assert failures(owner, "intake.read_documents", tenant) == [(1, False), (2, False), (3, True)]


def failures(owner: Engine, name: str, tenant: UUID) -> list[tuple[int, bool]]:
    with owner.connect() as db:
        rows_ = db.execute(
            text(
                "SELECT f.attempt, f.gave_up FROM job_failures f"
                " JOIN procrastinate.procrastinate_jobs j ON j.id = f.job_id"
                " WHERE f.task_name = :n AND j.args ->> 'tenant_id' = :tenant ORDER BY f.id"
            ),
            {"n": name, "tenant": str(tenant)},
        )
        return [(attempt, gave_up) for attempt, gave_up in rows_.tuples()]


async def refuse(work: Work, facts: dict[str, Any], error: str) -> None:
    raise ValueError("handler broke")


@task("tests.give_up", attempts=1, on_give_up=refuse)
async def doomed(work: Work) -> None:
    raise LookupError("private")


@pytest.mark.usefixtures("jobs")
async def test_a_failing_give_up_handler_is_logged_not_raised(
    company_engine: AsyncEngine,
    ctx: RequestContext,
    tenant: UUID,
    owner: Engine,
    caplog: pytest.LogCaptureFixture,
) -> None:
    async with transaction(company_engine, ctx) as scoped:
        await defer(scoped, "tests.give_up")
    with caplog.at_level(logging.ERROR):
        await run_jobs(company_engine)
    assert "give-up handler of tests.give_up failed with ValueError" in caplog.text
    assert "job tests.give_up" in caplog.text
    assert failures(owner, "tests.give_up", tenant) == [(1, True)]


@pytest.mark.usefixtures("jobs")
async def test_try_again_rules(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    http = acting(served, tenant)
    world(http)
    await deliver(company_engine, tenant, "plain_full")
    await deliver(company_engine, tenant, oversize(monkeypatch))
    big, open_one = sorted(drafts(http), key=lambda d: d["problem"] or "")[::-1]
    assert (big["problem"], open_one["problem"]) == ("too_large", None)
    retried = http.post(f"{DRAFTS}/{open_one['id']}/retry")
    assert retried.status_code == 200, retried.text
    assert queued(owner, tenant, "intake.read_with_claude") == 1
    assert http.post(f"{DRAFTS}/{open_one['id']}/retry").status_code == 200
    assert queued(owner, tenant, "intake.read_with_claude") == 1
    found = await events(company_engine, tenant, UUID(open_one["message"]["id"]))
    assert "retried done" in found
    assert problem(http.post(f"{DRAFTS}/{big['id']}/retry")) == (409, "intake.cannot_retry")
    await run_jobs(company_engine)
    made = http.post(f"{DRAFTS}/{open_one['id']}/create-order", json={})
    assert made.status_code == 201, made.text
    assert problem(http.post(f"{DRAFTS}/{open_one['id']}/retry")) == (409, "intake.draft_closed")


async def test_a_failed_mail_can_become_an_order_by_hand(
    served: Served, tenant: UUID, company_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    receipt = await deliver(company_engine, tenant, oversize(monkeypatch))
    [draft] = drafts(http)
    changed = http.post(
        f"{DRAFTS}/{draft['id']}/change",
        json={
            "client_id": ids["KEY"],
            "product_id": ids["CO"],
            "county_id": ids["PA/Bucks"],
            "property_street": "1 Main St",
            "property_city": "Doylestown",
            "property_state": "PA",
        },
    )
    assert changed.status_code == 200, changed.text
    assert changed.json()["status"] == "ready"
    made = http.post(f"{DRAFTS}/{draft['id']}/create-order", json={})
    assert made.status_code == 201, made.text
    assert receipt.message_id is not None
    assert "order_created done" in await events(company_engine, tenant, receipt.message_id)


async def test_people_actions_are_in_the_history(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    async with transaction(company_engine, company(tenant)) as ctx:
        ctx.db.add(
            StaffMember(
                id=uuid7(),
                tenant_id=tenant,
                account_id=PEOPLE[tenant],
                full_name="Asha Rao",
                origin=Origin.ADDED,
                joined_on=date(2024, 1, 1),
            )
        )
    await deliver(company_engine, tenant, "plain_full")
    [draft] = drafts(http)
    path = f"{DRAFTS}/{draft['id']}"
    assert http.post(f"{path}/change", json={"client_id": ids["HAR"]}).status_code == 200
    assert http.post(f"{path}/dismiss", json={"reason": "Spam"}).status_code == 200
    assert http.post(f"{path}/reopen").status_code == 200
    assert http.post(f"{path}/create-order", json={}).status_code == 201
    shown = http.get(path).json()["history"]
    assert [e["step"] for e in shown] == [
        "received",
        "read_email",
        "checked",
        "changed",
        "checked",
        "dismissed",
        "reopened",
        "order_created",
    ]
    assert [(e["step"], e["by"]) for e in shown] == [
        ("received", None),
        ("read_email", None),
        ("checked", None),
        ("changed", "Asha Rao"),
        ("checked", "Asha Rao"),
        ("dismissed", "Asha Rao"),
        ("reopened", "Asha Rao"),
        ("order_created", "Asha Rao"),
    ]
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        message = await ctx.db.scalar(select(IntakeDraft.message_id))
        assert message is not None
        actors = {e.step: e.actor_id for e in await history(ctx, message)}
    people = {s: a for s, a in actors.items() if a is not None}
    assert sorted(people) == [
        Step.CHANGED,
        Step.CHECKED,
        Step.DISMISSED,
        Step.ORDER_CREATED,
        Step.REOPENED,
    ]
    assert set(people.values()) == {PEOPLE[tenant]}


async def handled_events(engine: AsyncEngine, tenant: UUID) -> list[bool]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return [
            found is not None for found in await ctx.db.scalars(select(InboundEvent.handled_at))
        ]


def run_stalled(owner: Engine, tenant: UUID, name: str, attempts: int) -> None:
    with owner.begin() as db:
        worker = db.execute(
            text(
                "INSERT INTO procrastinate.procrastinate_workers (last_heartbeat)"
                " VALUES (now() - interval '1 hour') RETURNING id"
            )
        ).scalar_one()
        db.execute(
            text(
                "UPDATE procrastinate.procrastinate_jobs SET status = 'doing', worker_id = :worker,"
                " attempts = :attempts WHERE task_name = :name AND args ->> 'tenant_id' = :tenant"
            ),
            {"worker": worker, "attempts": attempts, "name": name, "tenant": str(tenant)},
        )


async def sweep_stalled() -> None:
    probe = Job(queue="default", lock=None, queueing_lock=None, task_name="jobs.retry_stalled")
    await retry_stalled(
        JobContext(app=app, job=probe, start_timestamp=0, abort_reason=lambda: None), 0
    )


async def after_try_again(
    http: TestClient, engine: AsyncEngine, tenant: UUID, message: UUID
) -> None:
    [draft] = drafts(http)
    assert (await events(engine, tenant, message))["read_email failed"]
    assert await handled_events(engine, tenant) == [True]
    assert http.post(f"{DRAFTS}/{draft['id']}/retry").status_code == 200
    kept = await steps(engine, tenant, message)
    assert kept[kept.index(("retried", "done")) + 1] == ("read_email", "done")
    [_, [held]] = await rows(engine, tenant)
    assert held.property_street
    assert await handled_events(engine, tenant) == [True]
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        assert await ctx.db.scalar(select(IntakeMessage.status)) is MessageStatus.DRAFTED


@pytest.mark.usefixtures("jobs")
async def test_try_again_rereads_the_email_after_extract_gave_up(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(*_: object) -> NoReturn:
        raise LookupError("private")

    http = acting(served, tenant)
    world(http)
    with monkeypatch.context() as patched:
        patched.setattr("titlecrm.modules.intake.jobs.extract_draft", broken)
        receipt = await deliver(company_engine, tenant, "plain_full", extract=False)
        assert receipt.message_id is not None
        for _ in range(4):
            await run_jobs(company_engine)
            with owner.begin() as db:
                db.execute(
                    text(
                        "UPDATE procrastinate.procrastinate_jobs SET scheduled_at = now()"
                        " WHERE status = 'todo'"
                    )
                )
    await after_try_again(http, company_engine, tenant, receipt.message_id)


@pytest.mark.usefixtures("jobs")
async def test_a_stalled_final_attempt_gives_up_like_a_failed_one(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    world(http)
    receipt = await deliver(company_engine, tenant, "plain_full", extract=False)
    assert receipt.message_id is not None
    run_stalled(owner, tenant, "intake.extract", ATTEMPTS["intake.extract"] - 1)
    await sweep_stalled()
    found = await events(company_engine, tenant, receipt.message_id)
    assert found["read_email failed"] == {"error": "stalled"}
    [draft] = (await rows(company_engine, tenant))[1]
    assert draft.reading == "done"
    await after_try_again(http, company_engine, tenant, receipt.message_id)


async def test_a_stopped_reading_names_the_job_that_is_missing(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    receipt = await deliver(company_engine, tenant, "rush_two_line")
    assert receipt.message_id is not None
    async with transaction(company_engine, company(tenant)) as ctx:
        await note(ctx, receipt.message_id, Step.READ_FILES, Result.DONE)
    with owner.begin() as db:
        db.execute(
            text("UPDATE intake_drafts SET reading = 'reading' WHERE message_id = :id"),
            {"id": receipt.message_id},
        )
    assert await sweep(company_engine) >= 1
    found = await events(company_engine, tenant, receipt.message_id)
    assert found["read_with_claude failed"] == {"error": "stopped"}
    assert "read_files failed" not in found


def claude_on(monkeypatch: pytest.MonkeyPatch, parse: Any) -> None:
    monkeypatch.setattr(jobs, "settings", lambda: SimpleNamespace(anthropic_api_key="in-process"))
    monkeypatch.setattr(claude, "parse", parse)


@pytest.mark.usefixtures("jobs")
async def test_try_again_after_claude_failed_queues_claude_not_the_files(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    owner: Engine,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def broken(**_: object) -> NoReturn:
        raise TimeoutError("private")

    async def silent(**_: object) -> None:
        return None

    http = acting(served, tenant)
    samples(http)
    receipt = await deliver(company_engine, tenant, hale())
    assert receipt.message_id is not None
    claude_on(monkeypatch, broken)
    await run_jobs(company_engine)
    found = await events(company_engine, tenant, receipt.message_id)
    assert found["read_with_claude failed"] == {"error": "TimeoutError"}
    [draft] = drafts(http)
    assert draft["reading"] == "done"
    claude_on(monkeypatch, silent)
    assert http.post(f"{DRAFTS}/{draft['id']}/retry").status_code == 200
    assert queued(owner, tenant, "intake.read_with_claude") == 1
    assert queued(owner, tenant, "intake.read_documents") == 0
    assert drafts(http)[0]["reading"] == "reading"
    await run_jobs(company_engine)
    kept = await steps(company_engine, tenant, receipt.message_id)
    assert kept[kept.index(("retried", "done")) + 1 :][0] == ("read_with_claude", "failed")
    assert drafts(http)[0]["reading"] == "done"
    assert await sweep(company_engine) == 0


@pytest.mark.usefixtures("jobs")
async def test_reading_the_files_with_nothing_left_still_finishes(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    samples(http)
    receipt = await deliver(company_engine, tenant, hale())
    assert receipt.message_id is not None
    await run_jobs(company_engine)
    work = Work(company(tenant), company_engine)
    with owner.begin() as db:
        db.execute(text("UPDATE intake_drafts SET reading = 'reading'"))
        db.execute(text("UPDATE intake_attachments SET role = 'file', read_state = 'read'"))
    await jobs.read_documents(work, receipt.message_id)
    assert queued(owner, tenant, "intake.read_with_claude") == 0
    assert drafts(http)[0]["reading"] == "done"
    with owner.begin() as db:
        db.execute(text("UPDATE intake_drafts SET reading = 'reading'"))
        db.execute(text("UPDATE intake_attachments SET role = 'form'"))
    await jobs.read_documents(work, receipt.message_id)
    assert queued(owner, tenant, "intake.read_with_claude") == 1
    assert drafts(http)[0]["reading"] == "reading"


@pytest.mark.usefixtures("jobs")
async def test_try_again_while_extract_is_pending_reads_the_email(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    world(http)
    receipt = await deliver(company_engine, tenant, "plain_full", extract=False)
    assert receipt.message_id is not None
    assert queued(owner, tenant, "intake.extract") == 1
    [draft] = drafts(http)
    assert http.post(f"{DRAFTS}/{draft['id']}/retry").status_code == 200
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        assert await ctx.db.scalar(select(IntakeMessage.status)) is MessageStatus.DRAFTED
    assert await handled_events(company_engine, tenant) == [True]
    kept = await steps(company_engine, tenant, receipt.message_id)
    assert kept == [
        ("received", "done"),
        ("retried", "done"),
        ("read_email", "done"),
        ("checked", "done"),
    ]
    await run_jobs(company_engine)
    assert (await steps(company_engine, tenant, receipt.message_id)).count(
        ("read_email", "done")
    ) == 1
