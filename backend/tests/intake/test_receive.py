import asyncio
from email.message import EmailMessage
from pathlib import Path
from uuid import UUID

import pytest
from sqlalchemy import Engine, func, select, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.conftest import provision, run_jobs
from tests.intake.conftest import (
    DOMAIN,
    FIXTURES,
    address_of,
    company,
    deliver,
    extract_all,
)
from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.database import transaction
from titlecrm.core.models import InboundEvent
from titlecrm.infrastructure import storage
from titlecrm.modules.intake import jobs, parsing, service
from titlecrm.modules.intake.models import (
    DraftStatus,
    IntakeAddress,
    IntakeAttachment,
    IntakeDraft,
    IntakeMessage,
    MessageStatus,
)
from titlecrm.modules.intake.receiving import Outcome

ANONYMOUS = RequestContext(scope=Scope.ANONYMOUS, actor=SystemActor("tests.anonymous"))
WITH_FILES = (FIXTURES / "attachment_pdf.eml").read_bytes()
LOOKUP = text("SELECT tenant_id FROM intake_tenant_by_address(:local)")


async def rows(engine: AsyncEngine, tenant: UUID) -> tuple[list[IntakeMessage], list[IntakeDraft]]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        messages = await ctx.db.scalars(select(IntakeMessage).order_by(IntakeMessage.id))
        drafts = await ctx.db.scalars(select(IntakeDraft).order_by(IntakeDraft.id))
        return list(messages), list(drafts)


def files(root: Path) -> list[str]:
    return sorted(path.name for path in root.rglob("*") if path.is_file())


def folders(root: Path) -> list[str]:
    return sorted(path.name for path in root.iterdir())


def mail(message_id: str, body: str = "Hello") -> bytes:
    made = EmailMessage()
    made["From"] = "Karen <karen@client.example>"
    made["To"] = "someone@example.com"
    made["Subject"] = "Order"
    made["Message-ID"] = message_id
    made.set_content(body)
    return made.as_bytes()


async def test_a_message_is_stored_and_becomes_one_draft_for_review(
    company_engine: AsyncEngine, tenant: UUID, stored: Path
) -> None:
    receipt = await deliver(company_engine, tenant, "attachment_pdf", extract=False)
    assert receipt.outcome is Outcome.ACCEPTED
    [message], [started] = await rows(company_engine, tenant)
    assert (message.id, message.status, started.message_id) == (
        receipt.message_id,
        MessageStatus.NEW,
        message.id,
    )
    assert (message.from_address, message.from_name) == (
        "harbortitle@gmail.com",
        "Harbor Title Orders",
    )
    assert message.to_address == await address_of(company_engine, tenant)
    assert message.subject == "Update needed - Kline"
    assert message.rfc_message_id == "harbor-99812@mail.gmail.com"
    assert message.raw_key == f"{tenant}/intake/{message.id}/raw.eml"
    assert await storage.get(message.raw_key or "") == WITH_FILES
    assert message.raw_size == len(WITH_FILES)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        kept = list(
            await ctx.db.scalars(select(IntakeAttachment).order_by(IntakeAttachment.position))
        )
    assert [(a.filename, a.content_type, a.size) for a in kept] == [
        ("Order Form.pdf", "application/pdf", 77),
        ("viewer.exe", "application/x-msdownload", 25),
    ]
    assert (await storage.get(kept[0].storage_key)).startswith(b"%PDF-1.4")
    assert files(stored) == ["attachment-0", "attachment-1", "raw.eml"]
    assert folders(stored) == [str(tenant)]
    await extract_all(company_engine, tenant)
    await extract_all(company_engine, tenant)
    [message], [draft] = await rows(company_engine, tenant)
    assert message.status is MessageStatus.DRAFTED
    assert (draft.message_id, draft.status) == (message.id, DraftStatus.NEEDS_REVIEW)
    assert (draft.client_file_number, draft.property_street, draft.property_city) == (
        "HT-99812",
        "9 Pine Ct",
        "Dayton",
    )
    assert draft.sellers == ["Estate of Ruth Kline"]
    assert draft.evidence["client_file_number"] == "Order No: HT-99812"
    assert (draft.client_id, draft.product_id, draft.order_id) == (None, None, None)


async def test_the_deferred_job_drafts_the_message_and_marks_the_event_handled(
    company_engine: AsyncEngine, tenant: UUID, jobs: None
) -> None:
    await deliver(company_engine, tenant, "plain_full", extract=False)
    await run_jobs(company_engine)
    await run_jobs(company_engine)
    [message], [draft] = await rows(company_engine, tenant)
    assert (message.status, draft.status) == (MessageStatus.DRAFTED, DraftStatus.NEEDS_REVIEW)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        [event] = (await ctx.db.scalars(select(InboundEvent))).all()
    assert event.handled_at is not None
    assert event.payload == {
        "recipient": await address_of(company_engine, tenant),
        "bytes": message.raw_size,
        "sha256": message.content_hash,
    }


async def test_a_retried_delivery_changes_nothing(
    company_engine: AsyncEngine, tenant: UUID, stored: Path
) -> None:
    first = await deliver(company_engine, tenant, "plain_full", "evt-1")
    again = await deliver(company_engine, tenant, "plain_full", "evt-1")
    assert (first.outcome, again.outcome) == (Outcome.ACCEPTED, Outcome.DUPLICATE)
    messages, drafts = await rows(company_engine, tenant)
    assert (len(messages), len(drafts)) == (1, 1)
    assert files(stored) == ["raw.eml"]


async def test_the_same_mail_under_a_new_event_is_kept_as_a_duplicate_without_a_draft(
    company_engine: AsyncEngine, tenant: UUID, stored: Path
) -> None:
    first = await deliver(company_engine, tenant, mail("<one@client.example>"), "evt-1")
    same_id = await deliver(
        company_engine, tenant, mail("<one@client.example>", "Forwarded again"), "evt-2"
    )
    same_bytes = await deliver(company_engine, tenant, mail("<one@client.example>"), "evt-3")
    other = await deliver(company_engine, tenant, mail("<two@client.example>"), "evt-4")
    assert [r.outcome for r in (first, same_id, same_bytes, other)] == [
        Outcome.ACCEPTED,
        Outcome.DUPLICATE,
        Outcome.DUPLICATE,
        Outcome.ACCEPTED,
    ]
    messages, drafts = await rows(company_engine, tenant)
    assert [m.status for m in messages] == [
        MessageStatus.DRAFTED,
        MessageStatus.DUPLICATE,
        MessageStatus.DUPLICATE,
        MessageStatus.DRAFTED,
    ]
    assert [m.duplicate_of_id for m in messages] == [None, first.message_id, first.message_id, None]
    assert [m.raw_key is None for m in messages] == [False, True, True, False]
    assert sorted(d.message_id for d in drafts) == sorted(
        m for m in (first.message_id, other.message_id) if m
    )
    assert files(stored) == ["raw.eml", "raw.eml"]
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        waiting = await ctx.db.scalar(
            select(func.count()).select_from(InboundEvent).where(InboundEvent.handled_at.is_(None))
        )
    assert waiting == 0


async def test_mail_without_a_message_id_is_deduplicated_by_its_bytes(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    raw = b"From: a@client.example\nSubject: Order\n\nNo id here\n"
    first = await deliver(company_engine, tenant, raw)
    second = await deliver(company_engine, tenant, raw)
    third = await deliver(company_engine, tenant, raw + b"changed\n")
    assert [r.outcome for r in (first, second, third)] == [
        Outcome.ACCEPTED,
        Outcome.DUPLICATE,
        Outcome.ACCEPTED,
    ]


async def test_the_database_refuses_a_second_live_message_with_the_same_message_id(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    await deliver(company_engine, tenant, mail("<one@client.example>"))
    with pytest.raises(DBAPIError, match="uq_intake_messages_rfc_message_id"):
        async with transaction(company_engine, company(tenant)) as ctx:
            await ctx.db.execute(
                text(
                    "INSERT INTO intake_messages (id, tenant_id, address_id, provider,"
                    " provider_event_id, received_at, from_address, to_address, subject,"
                    " text_body, rfc_message_id, content_hash, raw_size, status)"
                    " SELECT gen_random_uuid(), tenant_id, address_id, 'x', 'y', now(), '', '',"
                    " '', '', rfc_message_id, 'other', 0, 'new' FROM intake_messages"
                )
            )


async def test_an_oversized_message_is_recorded_as_failed_and_not_kept(
    company_engine: AsyncEngine, tenant: UUID, stored: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(parsing, "MAX_MESSAGE_BYTES", 500)
    receipt = await deliver(company_engine, tenant, mail("<big@client.example>", "x" * 2000))
    assert receipt.outcome is Outcome.FAILED
    [message], [draft] = await rows(company_engine, tenant)
    assert (message.status, message.raw_key, message.text_body, draft.problem) == (
        MessageStatus.FAILED,
        None,
        "",
        "too_large",
    )
    assert message.failure_reason is not None
    assert "larger than" in message.failure_reason
    assert (message.subject, message.from_address) == ("Order", "karen@client.example")
    assert files(stored) == []


async def test_an_unreadable_message_is_recorded_as_failed_and_not_kept(
    company_engine: AsyncEngine, tenant: UUID, stored: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(raw: bytes) -> parsing.Parsed:
        raise RecursionError("too deep")

    monkeypatch.setattr(parsing, "_parse", broken)
    receipt = await deliver(company_engine, tenant, mail("<deep@client.example>", "body"))
    assert receipt.outcome is Outcome.FAILED
    [message], [draft] = await rows(company_engine, tenant)
    assert (message.status, message.raw_key, draft.problem) == (
        MessageStatus.FAILED,
        None,
        "unreadable",
    )
    assert message.failure_reason is not None
    assert "could not be read" in message.failure_reason
    assert files(stored) == []


@pytest.mark.parametrize(
    "recipient",
    [
        f"nobody-abcdefghjkmn@{DOMAIN}",
        "{local}@elsewhere.example",
        "{local}",
        "",
        f"a'; DROP TABLE tenants; --@{DOMAIN}",
        f"{'x' * 400}@{DOMAIN}",
    ],
)
async def test_an_unknown_recipient_is_rejected_quietly_and_logged(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine, stored: Path, recipient: str
) -> None:
    local = (await address_of(company_engine, tenant)).split("@")[0]
    with owner.connect() as db:
        before = db.execute(
            text("SELECT count(*) FROM security_events WHERE kind = 'intake.rejected'")
        ).scalar_one()
    envelope = jobs.Envelope(
        recipient.replace("{local}", local), mail("<x@client.example>"), "test", "evt-unknown"
    )
    receipt = await jobs.receive_message(company_engine, envelope)
    assert (receipt.outcome, receipt.message_id) == (Outcome.REJECTED, None)
    assert await rows(company_engine, tenant) == ([], [])
    assert files(stored) == []
    with owner.connect() as db:
        logged = db.execute(
            text(
                "SELECT tenant_id, detail FROM security_events WHERE kind = 'intake.rejected'"
                " ORDER BY created_at DESC, id DESC LIMIT 1"
            )
        ).one()
        after = db.execute(
            text("SELECT count(*) FROM security_events WHERE kind = 'intake.rejected'")
        ).scalar_one()
    assert after == before + 1
    assert logged.tenant_id is None
    assert set(logged.detail) == {"provider", "event_id", "recipient_sha256", "bytes"}


async def test_mail_lands_only_in_the_company_that_owns_the_address(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    other = await provision(company_engine)
    await deliver(company_engine, tenant, "plain_full")
    await deliver(company_engine, other, "rush_two_line")
    mine, theirs = await rows(company_engine, tenant), await rows(company_engine, other)
    assert [m.subject for m in mine[0]] == [
        "New Order - File # KS-2026-1184 - 412 Maple Ave, Doylestown, PA 18901"
    ]
    assert [m.subject for m in theirs[0]] == ["RUSH - Two Owner Search needed"]
    assert {m.tenant_id for m in mine[0]} | {d.tenant_id for d in mine[1]} == {tenant}
    async with transaction(company_engine, ANONYMOUS, read_only=True) as ctx:
        for model in (IntakeAddress, IntakeMessage, IntakeAttachment, IntakeDraft):
            assert await ctx.db.scalar(select(func.count()).select_from(model)) == 0
    async with transaction(company_engine, company(tenant)) as ctx:
        with pytest.raises(DBAPIError, match="row-level security"):
            await ctx.db.execute(
                text(
                    "INSERT INTO intake_addresses (id, tenant_id, local_part)"
                    " VALUES (gen_random_uuid(), :other, 'stolen-address')"
                ),
                {"other": other},
            )


async def test_the_address_lookup_runs_only_anonymously_and_skips_retired_and_suspended(
    company_engine: AsyncEngine, tenant: UUID, owner: Engine
) -> None:
    local = (await address_of(company_engine, tenant)).split("@")[0]
    async with transaction(company_engine, ANONYMOUS, read_only=True) as ctx:
        assert (await ctx.db.execute(LOOKUP, {"local": local})).scalar_one() == tenant
        assert (await ctx.db.execute(LOOKUP, {"local": "missing"})).first() is None
    with pytest.raises(DBAPIError, match="anonymous scope"):
        async with transaction(company_engine, company(tenant), read_only=True) as ctx:
            await ctx.db.execute(LOOKUP, {"local": local})
    with owner.begin() as db:
        db.execute(
            text("UPDATE tenants SET status = 'suspended', suspended_at = now() WHERE id = :id"),
            {"id": tenant},
        )
    receipt = await jobs.receive_message(
        company_engine, jobs.Envelope(f"{local}@{DOMAIN}", mail("<s@client.example>"), "test", "e")
    )
    assert receipt.outcome is Outcome.REJECTED
    with owner.begin() as db:
        db.execute(
            text("UPDATE tenants SET status = 'active', suspended_at = NULL WHERE id = :id"),
            {"id": tenant},
        )
        db.execute(
            text(
                "UPDATE intake_addresses SET active = false, rotated_at = now()"
                " WHERE tenant_id = :id"
            ),
            {"id": tenant},
        )
    async with transaction(company_engine, ANONYMOUS, read_only=True) as ctx:
        assert (await ctx.db.execute(LOOKUP, {"local": local})).first() is None


async def test_two_first_reads_at_once_issue_one_address(
    company_engine: AsyncEngine, tenant: UUID
) -> None:
    async def first() -> str:
        async with transaction(company_engine, company(tenant)) as ctx:
            return (await service._ensure_address(ctx)).local_part

    made = await asyncio.gather(*(first() for _ in range(4)))
    assert len(set(made)) == 1
    async with transaction(company_engine, company(tenant)) as ctx:
        active = await ctx.db.scalar(
            select(func.count()).select_from(IntakeAddress).where(IntakeAddress.active)
        )
    assert active == 1
