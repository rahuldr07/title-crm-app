import time
from email.message import EmailMessage
from pathlib import Path
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.intake.conftest import acting, company, deliver, drafts, world
from tests.intake.forms import gmail_forward, mail, read_all
from tests.intake.test_claude import answering, read_with_claude
from titlecrm.core.database import transaction
from titlecrm.infrastructure import pdf_reading
from titlecrm.modules.intake import rules
from titlecrm.modules.intake.models import IntakeEvent
from titlecrm.modules.intake.parsing import html_to_text

Served = tuple[FastAPI, TestClient]
KEY = UUID(int=1)
KEY_ADDRESS = "orders@keystonesettlement.example"
CLIENTS = [rules.ClientFact(KEY, "KEY", "Keystone", KEY_ADDRESS)]
ORDER = (
    "File Number: KS-26-0412\n"
    "Product: Two Owner Search\n"
    "Property Address: 12 Elm St, Dover, DE 19901"
)


def made(text: str, subject: str = "Order", sender: str = "mallory@evil.example") -> rules.Mail:
    return rules.Mail(sender, None, subject, text)


def lines_of(found: rules.Mail) -> list[str]:
    return list(rules.email_source(found).lines)


def test_a_forged_inner_sender_is_matched_as_a_forward() -> None:
    body = gmail_forward([f"Orders <{KEY_ADDRESS}>"], ORDER)
    found = made(body)
    match = rules.match_client(found, CLIENTS)
    assert match is not None
    assert (match.id, match.via, match.shown.startswith("Forwarded from: ")) == (
        KEY,
        "forward",
        True,
    )
    assert not rules.sender_is_client(found, CLIENTS)


def test_the_mails_own_sender_is_matched_as_sender() -> None:
    found = made(ORDER, sender=KEY_ADDRESS)
    match = rules.match_client(found, CLIENTS)
    assert match is not None
    assert (match.via, match.shown.startswith("From: ")) == ("sender", True)
    assert rules.sender_is_client(found, CLIENTS)


def test_a_client_forwarding_a_client_is_a_forward_by_a_client() -> None:
    other = rules.ClientFact(UUID(int=2), "LIB", "Liberty", "desk@libertyabstract.example")
    body = gmail_forward(["Desk <desk@libertyabstract.example>"], ORDER)
    found = made(body, sender=KEY_ADDRESS)
    match = rules.match_client(found, [*CLIENTS, other])
    assert match is not None
    assert (match.id, match.via, rules.sender_is_client(found, CLIENTS)) == (
        other.id,
        "forward",
        True,
    )


def test_a_long_run_of_markers_and_headers_parses_fast() -> None:
    body = "\n".join(["____________", "From: x"] * 7000)
    assert len(body) > 90_000
    started = time.perf_counter()
    found = made(body)
    rules.senders(found)
    rules.email_source(found)
    assert time.perf_counter() - started < 2


def test_headers_with_no_blank_line_do_not_swallow_the_body() -> None:
    body = (
        "---------- Forwarded message ---------\n"
        f"From: Orders <{KEY_ADDRESS}>\n"
        "Subject: Order\n"
        "File Number: KS-26-0412\n"
        "Product: Two Owner Search\n"
        "Property Address: 12 Elm St, Dover, DE 19901\n"
    )
    found = made(body)
    assert [f.address for f in found.chain] == [KEY_ADDRESS]
    assert lines_of(found)[1:] == [
        "File Number: KS-26-0412",
        "Product: Two Owner Search",
        "Property Address: 12 Elm St, Dover, DE 19901",
    ]


def test_a_block_whose_headers_do_not_end_in_twelve_lines_is_no_block() -> None:
    headers = "\n".join(f"To: person{n}@x.example," for n in range(20))
    body = f"____________\nFrom: Orders <{KEY_ADDRESS}>\n{headers}\n\n{ORDER}"
    assert made(body).chain == ()


def test_a_reply_quoting_an_original_message_is_not_a_forward() -> None:
    body = (
        "Thanks, will do.\n\n-----Original Message-----\n"
        f"From: Orders <{KEY_ADDRESS}>\nSent: Monday\nSubject: Order\n\n{ORDER}"
    )
    found = made(body, subject="RE: Order")
    assert found.chain == ()
    assert rules.match_client(found, CLIENTS) is None
    assert rules.senders(found) == (("mallory@evil.example", None),)
    assert lines_of(found) == ["Subject: RE: Order", "Thanks, will do."]


def test_an_outlook_reply_without_a_marker_is_a_quote() -> None:
    body = f"Thanks.\n\nFrom: Orders <{KEY_ADDRESS}>\nSent: Monday\nSubject: Order\n\n{ORDER}"
    found = made(body, subject="Re: Order")
    assert found.chain == ()
    assert lines_of(found) == ["Subject: Re: Order", "Thanks."]


def test_a_gmail_forward_is_a_forward_even_in_a_reply() -> None:
    found = made(gmail_forward([f"Orders <{KEY_ADDRESS}>"], ORDER), subject="Re: Order")
    assert [f.address for f in found.chain] == [KEY_ADDRESS]


@pytest.mark.parametrize("header", ["From", "*From:*"])
def test_an_outlook_forward_without_a_marker_unwraps_to_the_inner_sender(header: str) -> None:
    bold = header.startswith("*")
    names = ("*Sent:*", "*Subject:*") if bold else ("Sent:", "Subject:")
    lead = header if bold else f"{header}:"
    body = (
        "Please see below.\n\n"
        f"{lead} Orders <{KEY_ADDRESS}>\n"
        f"{names[0]} Thursday, November 5, 2026 12:15 PM\n"
        "To: Desk <desk@receiver.example>\n"
        f"{names[1]} Order 26-0412\n\n"
        f"{ORDER}"
    )
    found = made(body, subject="FW: Order 26-0412")
    assert rules.senders(found)[0] == (KEY_ADDRESS, "Orders")
    assert lines_of(found)[1:4] == ORDER.split("\n")


def test_a_from_line_without_sent_and_subject_is_prose() -> None:
    found = made(f"Hello\n\nFrom: Orders <{KEY_ADDRESS}>\nPlease do this.\n")
    assert found.chain == ()


def test_the_html_rule_keeps_its_separator() -> None:
    assert html_to_text("<span>one</span><hr><span>two</span>").split() == ["one", "two"]
    assert "\n" in html_to_text("<span>one</span><hr><span>two</span>")


def test_the_reading_child_env_holds_no_secrets(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("TITLECRM_ANTHROPIC_API_KEY", "x")
    monkeypatch.setenv("TITLECRM_RESEND_API_KEY", "x")
    env = pdf_reading.child_env(tmp_path)
    assert set(env) == {"PATH", "LANG", "HOME"}
    assert env["HOME"] == str(tmp_path)
    assert not any(name.startswith("TITLECRM_") for name in env)


def test_the_office_profile_turns_macros_and_links_off(tmp_path: Path) -> None:
    pdf_reading.write_profile(tmp_path / "profile")
    text = (tmp_path / "profile" / "user" / "registrymodifications.xcu").read_text()
    for path, name, value in (
        ("Security/Scripting", "MacroSecurityLevel", "3"),
        ("Security/Scripting", "DisableMacrosExecution", "true"),
        ("Security/Scripting", "BlockUntrustedRefererLinks", "true"),
        ("Writer/Content/Update", "Link", "2"),
        ("Calc/Content/Update", "Link", "1"),
    ):
        assert (
            f'Office.{path}"><prop oor:name="{name}" oor:op="fuse"><value>{value}</value>' in text
        ) or (
            f'Office.Common/{path}"><prop oor:name="{name}" oor:op="fuse"><value>{value}</value>'
            in text
        )


def raw_mail(body: str, subject: str, sender: str, dmarc: str | None = None) -> bytes:
    found = EmailMessage()
    found["From"] = sender
    found["To"] = "orders@intake.example"
    found["Subject"] = subject
    if dmarc:
        found["Authentication-Results"] = f"mx.example; dmarc={dmarc}"
    found.set_content(body)
    return found.as_bytes()


async def test_a_forged_forward_records_how_the_client_was_matched(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    body = gmail_forward([f"Orders <{KEY_ADDRESS}>"], ORDER)
    await deliver(company_engine, tenant, mail(body, sender="Mallory <mallory@evil.example>"))
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert (draft["client_id"], draft["client_via"], draft["forwarded_by_client"]) == (
        ids["KEY"],
        "forward",
        False,
    )
    quote = draft["readings"]["client_id"]["source"]["quote"]
    assert quote.startswith("Forwarded from: ")


async def test_a_client_sender_is_recorded_as_sender(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    world(http)
    await deliver(company_engine, tenant, mail(ORDER, sender=f"Orders <{KEY_ADDRESS}>"))
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert (draft["client_via"], draft["forwarded_by_client"]) == ("sender", True)


async def skipped(engine: AsyncEngine, tenant: UUID) -> list[object]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        rows = await ctx.db.scalars(
            select(IntakeEvent).where(IntakeEvent.step == "read_with_claude")
        )
        return [(row.result.value, row.detail.get("reason")) for row in rows]


async def test_an_empty_mail_is_not_sent_to_claude(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    calls = answering(monkeypatch, None)
    acting(served, tenant)
    await deliver(company_engine, tenant, raw_mail("", "", "pat@outer.example"))
    await read_with_claude(company_engine, tenant)
    assert calls == []
    assert await skipped(company_engine, tenant) == [("skipped", "nothing to send")]


async def test_a_mail_that_failed_dmarc_is_not_sent_to_claude(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    calls = answering(monkeypatch, None)
    http = acting(served, tenant)
    world(http)
    await deliver(company_engine, tenant, raw_mail(ORDER, "Order", "pat@outer.example", "fail"))
    await read_with_claude(company_engine, tenant)
    assert calls == []
    assert await skipped(company_engine, tenant) == [("skipped", "sender not verified")]
    [draft] = drafts(http)
    assert draft["client_file_number"] == "KS-26-0412"


def test_a_one_line_order_after_forward_headers_is_not_a_subject_fold() -> None:
    body = (
        "____________\n"
        f"From: Orders <{KEY_ADDRESS}>\n"
        "Subject: Order\n"
        "Please order a two owner search for 12 Elm St, Dover, DE 19901\n"
        "\n"
        "Thanks"
    )
    found = made(body)
    assert [f.subject for f in found.chain] == ["Order"]
    assert lines_of(found)[1:] == [
        "Please order a two owner search for 12 Elm St, Dover, DE 19901",
        "Thanks",
    ]
