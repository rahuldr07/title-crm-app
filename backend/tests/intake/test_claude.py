from types import SimpleNamespace
from typing import Any, ClassVar
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.intake.conftest import acting, company, deliver, drafts
from tests.intake.forms import mail, pdf, read_all, reading
from tests.intake.test_reading import PDF, hale, samples
from titlecrm.core.config import settings
from titlecrm.core.jobs import Work
from titlecrm.infrastructure import claude
from titlecrm.modules.intake import jobs
from titlecrm.modules.intake.models import DraftKind
from titlecrm.modules.intake.schemas import ClaudeField, ClaudeMail, ClaudeNames, ClaudeReading

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
FIELDS = (
    "client_file_number",
    "product",
    "tier",
    "property_street",
    "property_city",
    "property_state",
    "property_zip",
    "county",
    "parcel_number",
    "legal_description",
    "lender",
)


def said(value: str, quote: str, page: int = 1, *, sure: bool = True) -> ClaudeField:
    return ClaudeField(value=value, document=1, page=page, quote=quote, sure=sure)


def answer(**given: ClaudeField | ClaudeNames) -> ClaudeReading:
    empty = ClaudeField(value=None, document=1, page=None, quote=None, sure=False)
    nobody = ClaudeNames(names=[], document=1, page=None, quote=None, sure=False)
    return ClaudeReading.model_validate(
        {
            **dict.fromkeys(FIELDS, empty),
            "buyers": nobody,
            "sellers": nobody,
            "former_names": [],
            "instructions": [],
            **given,
        }
    )


def answering(
    monkeypatch: pytest.MonkeyPatch, found: ClaudeReading | ClaudeMail | None
) -> list[Any]:
    calls: list[Any] = []
    wrapped = (
        ClaudeMail(kind=DraftKind.NEW_ORDER, orders=[found])
        if isinstance(found, ClaudeReading)
        else found
    )

    async def parse(**sent: Any) -> ClaudeMail | None:
        calls.append(sent)
        return wrapped

    monkeypatch.setattr(claude, "parse", parse)
    return calls


async def read_with_claude(engine: AsyncEngine, tenant: UUID) -> None:
    await read_all(engine, tenant)
    for message in await reading(engine, tenant):
        await jobs.read_with_claude(Work(company(tenant), engine), message)


async def test_a_claude_quote_not_on_the_page_keeps_the_rules_reading(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    calls = answering(
        monkeypatch,
        answer(
            lender=said("First State Bank", "Lender First State Bank"),
            parcel_number=said("07-032.20-119", "Parcel / Tax ID 07-032.20-118"),
            property_street=said("204 Oak Lane", "Address 1204 Oak Lane, Wilmington, DE 19803"),
            client_file_number=said("HW-26-0981", "Our file no. HW-26-0981"),
        ),
    )
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, hale())
    await read_all(company_engine, tenant)
    assert drafts(http)[0]["reading"] == "reading"
    await read_with_claude(company_engine, tenant)
    assert len(calls) == 1
    [draft] = drafts(http)
    shown = {
        name: (found["state"], found["by"], found["source"]["box"] is not None)
        for name, found in draft["readings"].items()
        if name in {"lender", "parcel_number", "property_street", "client_file_number"}
    }
    assert shown == {
        "lender": ("read", "rules", True),
        "parcel_number": ("read", "rules", True),
        "property_street": ("read", "rules", True),
        "client_file_number": ("read", "rules", True),
    }
    assert (draft["lender"], draft["parcel_number"], draft["status"], draft["reading"]) == (
        "First Sample Bank",
        "07-032.20-118",
        "ready",
        "done",
    )


async def test_claude_ids_are_matched_not_trusted(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    http = acting(served, tenant)
    ids = samples(http)
    answering(
        monkeypatch,
        answer(
            product=said(ids["FS"], "Type Full Search"),
            county=said("Kent", "County Kent"),
            property_street=said("415 Quarry St", "Premises 415 Quarry St, Dover, DE 19901"),
            property_state=said("DE", "Premises 415 Quarry St, Dover, DE 19901"),
            sellers=ClaudeNames(
                names=["Margaret O'Donnell"],
                document=1,
                page=1,
                quote="Owner Margaret O'Donnell",
                sure=False,
            ),
        ),
    )
    raw = mail("Sent from our fax line.", files=[("fax.pdf", PDF, pdf([()]))])
    await deliver(company_engine, tenant, raw)
    await read_with_claude(company_engine, tenant)
    [draft] = drafts(http)
    readings = draft["readings"]
    assert draft["product_id"] is None
    assert readings["product_id"]["state"] == "unreadable"
    assert (draft["county_id"], readings["county_id"]["state"]) == (ids["Kent"], "read")
    assert (draft["property_street"], readings["property_street"]["by"]) == (
        "415 Quarry St",
        "claude",
    )
    assert readings["property_street"]["source"]["page"] == 1
    assert readings["property_street"]["source"]["box"] is None
    assert (draft["sellers"], readings["sellers"]["state"]) == (["Margaret O'Donnell"], "unsure")
    assert readings["client_id"]["by"] == "rules"


async def test_claude_refusal_keeps_the_rules_reading(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    calls = answering(monkeypatch, None)
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, hale())
    await read_all(company_engine, tenant)
    before = drafts(http)[0]
    await read_with_claude(company_engine, tenant)
    after = drafts(http)[0]
    assert len(calls) == 1
    assert (after["reading"], after["status"]) == ("done", "ready")
    assert after["readings"] == before["readings"]
    assert {found["by"] for found in after["readings"].values()} == {"rules"}


async def test_a_form_over_the_size_cap_is_never_sent(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    calls = answering(monkeypatch, answer())
    monkeypatch.setattr(jobs, "MAX_BYTES", 100)
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, hale())
    await read_with_claude(company_engine, tenant)
    assert calls == []
    assert drafts(http)[0]["reading"] == "done"


async def test_a_dismissed_draft_never_calls_claude(
    served: Served,
    tenant: UUID,
    company_engine: AsyncEngine,
    monkeypatch: pytest.MonkeyPatch,
    keyed: None,
) -> None:
    calls = answering(monkeypatch, answer())
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, mail("Fax.", files=[("fax.pdf", PDF, pdf([()]))]))
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    dismissed = http.post(f"{DRAFTS}/{draft['id']}/dismiss", json={"reason": "Spam"})
    assert dismissed.status_code == 200, dismissed.text
    await jobs.read_with_claude(Work(company(tenant), company_engine), UUID(draft["message"]["id"]))
    assert calls == []
    assert http.get(f"{DRAFTS}/{draft['id']}").json()["reading"] == "done"


async def test_without_a_key_nothing_is_sent(
    served: Served, tenant: UUID, company_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    calls = answering(monkeypatch, answer())
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, mail("Fax.", files=[("fax.pdf", PDF, pdf([()]))]))
    await read_all(company_engine, tenant)
    assert calls == []
    assert drafts(http)[0]["reading"] == "done"


class Client:
    made: ClassVar[list[Client]] = []
    stop = "end_turn"

    def __init__(self, *, api_key: str) -> None:
        self.api_key = api_key
        self.sent: dict[str, Any] = {}
        self.beta = SimpleNamespace(messages=SimpleNamespace(create=self.create))
        Client.made.append(self)

    async def __aenter__(self) -> Client:
        return self

    async def __aexit__(self, *_: object) -> None:
        return None

    async def create(self, **sent: Any) -> SimpleNamespace:
        self.sent = sent
        text = answer(lender=said("First Sample Bank", "Lender First Sample Bank"))
        block = SimpleNamespace(type="text", text=text.model_dump_json())
        return SimpleNamespace(stop_reason=Client.stop, content=[block])


@pytest.mark.parametrize(
    ("stop", "read"), [("end_turn", True), ("max_tokens", False), ("refusal", False)]
)
async def test_parse_checks_the_key_and_why_claude_stopped(
    monkeypatch: pytest.MonkeyPatch, stop: str, read: bool
) -> None:
    Client.made.clear()
    Client.stop = stop
    monkeypatch.setattr(claude, "AsyncAnthropic", Client)
    content: list[dict[str, object]] = [{"type": "text", "text": "Document 1"}]
    assert await claude.parse(system="Read", content=content, output=ClaudeReading) is None
    assert Client.made == []
    monkeypatch.setenv("TITLECRM_ANTHROPIC_API_KEY", "sk-test")
    settings.cache_clear()
    found = await claude.parse(system="Read", content=content, output=ClaudeReading)
    assert (found is not None) is read
    if found is not None:
        assert found.lender.value == "First Sample Bank"
    [client] = Client.made
    assert client.api_key == "sk-test"
    assert client.sent["model"] == settings().intake_model
    assert client.sent["inference_geo"] == "us"
    assert client.sent["system"][0]["cache_control"] == {"type": "ephemeral"}
