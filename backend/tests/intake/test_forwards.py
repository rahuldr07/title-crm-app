import io
from email.message import EmailMessage
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.intake.conftest import acting, company, deliver, drafts, world
from tests.intake.forms import gmail_forward, mail, pdf, read_all
from tests.intake.test_claude import ClaudeNames, answer, answering, read_with_claude
from tests.intake.test_reading import PDF
from titlecrm.core.database import transaction
from titlecrm.modules.intake.models import IntakeAttachment

Served = tuple[FastAPI, TestClient]
KEY_ADDRESS = "orders@keystonesettlement.example"
FORM = (
    "File Number: KS-26-0412",
    "Product: Two Owner Search",
    "Property Address: 12 Elm St, Dover, DE 19901",
    "Borrower: Ann Lee",
)
BODY_ONLY = (
    "Property address and county: 12 Elm St, Dover, DE 19901, Kent County; Borrower name: Ann Lee\n"
    "Product: Two Owner Search"
)

BODY_UNLABELLED = BODY_ONLY.replace("Borrower name:", "Customer:")


def png() -> bytes:
    out = io.BytesIO()
    Image.new("RGB", (40, 40), "white").save(out, format="PNG")
    return out.getvalue()


def inline_mail(body: str, form: bytes) -> bytes:
    made = EmailMessage()
    made["From"] = "Pat <pat@outer.example>"
    made["To"] = "orders@intake.example"
    made["Subject"] = "Order"
    made.set_content(body)
    for number, name in enumerate(("one.png", "two.png"), start=1):
        made.add_related(
            png(),
            "image",
            "png",
            cid=f"<image{number}@outer.example>",
            filename=name,
            disposition="inline",
        )
    made.add_attachment(form, maintype="application", subtype="pdf", filename="form.pdf")
    return made.as_bytes()


async def test_a_forward_of_a_forward_reads_the_ordering_company(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    body = gmail_forward(
        ["Helpdesk <helpdesk@forwarder.example>", f"Orders <{KEY_ADDRESS}>"],
        "Please see the attached order.",
    )
    raw = mail(body, sender="Pat <pat@outer.example>", files=[("form.pdf", PDF, pdf([FORM]))])
    await deliver(company_engine, tenant, raw)
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert (draft["client_id"], draft["ordered_by_address"], draft["ordered_by_name"]) == (
        ids["KEY"],
        KEY_ADDRESS,
        "Orders",
    )
    assert (draft["client_file_number"], draft["property_street"], draft["buyers"]) == (
        "KS-26-0412",
        "12 Elm St",
        ["Ann Lee"],
    )
    assert not {"Thanks & Regards,", "Helpdesk"} & set(draft["evidence"].values())
    for found in draft["readings"].values():
        if found["source"] is not None:
            assert "Thanks" not in found["source"]["quote"]
            assert found["source"]["quote"] != "Helpdesk"


async def test_a_rush_in_the_forwarded_body_counts_and_the_innermost_client_wins(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    body = gmail_forward(
        ["Liberty <desk@libertyabstract.example>", f"Orders <{KEY_ADDRESS}>"],
        "Please prioritize and RUSH this order.",
    )
    raw = inline_mail(body, pdf([FORM]))
    await deliver(company_engine, tenant, raw)
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert draft["tier"] == "rush"
    assert draft["client_id"] == ids["KEY"] != ids["LIB"]


async def test_values_under_their_labels_are_taken_from_claude(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    ids = world(http)
    calls = answering(
        monkeypatch,
        answer(
            buyers=ClaudeNames(
                names=["Ann Lee"],
                document=1,
                page=1,
                quote="Borrower Name : Ann Lee",
                sure=True,
            )
        ),
    )
    body = gmail_forward([f"<{KEY_ADDRESS}>"], "Please see the attached order.")
    form = pdf([("Title order form", "Borrower Name :", "Ann Lee"), (), (), ()])
    raw = mail(body, sender="Pat <pat@outer.example>", files=[("form.pdf", PDF, form)])
    await deliver(company_engine, tenant, raw)
    await read_with_claude(company_engine, tenant)
    assert len(calls) == 1
    [draft] = drafts(http)
    assert draft["buyers"] == ["Ann Lee"]
    assert draft["readings"]["buyers"]["state"] == "read"
    assert draft["readings"]["buyers"]["by"] == "claude"
    assert draft["readings"]["buyers"]["source"]["page"] == 1
    assert draft["client_id"] == ids["KEY"]
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        assert await ctx.db.scalar(select(IntakeAttachment.read_state)) == "partly_scanned"


async def test_a_body_only_order_is_read_by_claude_when_the_key_is_set(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    request: pytest.FixtureRequest,
) -> None:
    http = acting(served, tenant)
    world(http)
    calls = answering(monkeypatch, answer())
    body = gmail_forward([f"Orders <{KEY_ADDRESS}>"], BODY_ONLY)
    await deliver(company_engine, tenant, mail(body, sender="Pat <pat@outer.example>"))
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert (draft["property_street"], draft["buyers"], draft["reading"]) == (
        "12 Elm St",
        ["Ann Lee"],
        "done",
    )
    assert calls == []
    request.getfixturevalue("keyed")
    answering_calls = answering(
        monkeypatch,
        answer(
            buyers=ClaudeNames(
                names=["Ann Lee"],
                document=1,
                page=None,
                quote="Customer: Ann Lee",
                sure=True,
            )
        ),
    )
    body = gmail_forward([f"Orders <{KEY_ADDRESS}>"], BODY_UNLABELLED)
    await deliver(
        company_engine, tenant, mail(body, subject="Another", sender="Lee <lee@outer.example>")
    )
    await read_with_claude(company_engine, tenant)
    [sent] = answering_calls
    [block] = sent["content"]
    assert block["type"] == "text"
    lines = block["text"].split("\n")
    assert lines[0] == "Document 1 (the email)"
    assert lines[1:3] == ["Subject: Another", BODY_UNLABELLED.split("\n", maxsplit=1)[0]]
    found = {d["message"]["subject"]: d for d in drafts(http)}["Another"]
    assert (found["buyers"], found["readings"]["buyers"]["state"]) == (["Ann Lee"], "read")
    assert found["readings"]["buyers"]["by"] == "claude"
