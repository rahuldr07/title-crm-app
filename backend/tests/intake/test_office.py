import asyncio
import os
import shutil
import stat
import time
from pathlib import Path
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.intake.conftest import acting, company, deliver, drafts, world
from tests.intake.forms import gmail_forward, mail, read_all, rtf
from titlecrm.core.config import settings
from titlecrm.core.database import transaction
from titlecrm.infrastructure.pdf_reading import ReadState, read_file
from titlecrm.modules.intake.models import IntakeAttachment

Served = tuple[FastAPI, TestClient]
KEY_ADDRESS = "orders@keystonesettlement.example"
FORM = (
    "File Number: KS-26-0412",
    "Product: Two Owner Search",
    "Property Address: 12 Elm St, Dover, DE 19901",
    "Borrower: Ann Lee",
)
TYPES = {
    "rtf": "application/rtf",
    "doc": "application/msword",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "odt": "application/vnd.oasis.opendocument.text",
}


@pytest.mark.skipif(shutil.which("soffice") is None, reason="LibreOffice is not installed")
@pytest.mark.parametrize("ending", ["rtf", "doc", "docx", "odt"])
async def test_a_word_order_form_is_read_like_a_pdf(
    served: Served, tenant: UUID, company_engine: AsyncEngine, tmp_path: Path, ending: str
) -> None:
    source = tmp_path / "form.rtf"
    source.write_bytes(rtf(FORM))
    if ending != "rtf":
        converter = await asyncio.create_subprocess_exec(
            "soffice",
            "--headless",
            "--convert-to",
            ending,
            "--outdir",
            str(tmp_path / "out"),
            str(source),
            stdout=asyncio.subprocess.DEVNULL,
            stderr=asyncio.subprocess.DEVNULL,
        )
        assert await asyncio.wait_for(converter.wait(), 120) == 0
        source = tmp_path / "out" / f"form.{ending}"
    http = acting(served, tenant)
    ids = world(http)
    body = gmail_forward(
        [f"Old Republic Order Desk OUTGOING ONLY <{KEY_ADDRESS}>"], "Please see the attached."
    )
    raw = mail(
        body,
        sender="Pat <pat@outer.example>",
        files=[(f"form.{ending}", TYPES[ending], source.read_bytes())],
    )
    await deliver(company_engine, tenant, raw)
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert draft["message"]["attachments"][0]["filename"] == f"form.{ending}"
    assert (draft["client_id"], draft["client_file_number"], draft["property_street"]) == (
        ids["KEY"],
        "KS-26-0412",
        "12 Elm St",
    )
    assert draft["readings"]["client_file_number"]["source"]["page"] == 1
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        row = (
            await ctx.db.execute(select(IntakeAttachment.read_state, IntakeAttachment.role))
        ).one()
    assert (row.read_state, row.role) == ("read", "form")


async def test_a_word_file_that_fails_or_hangs_is_unreadable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    junk = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1" + b"junk" * 64
    found = await read_file(junk, "application/msword", "x.doc")
    assert found.state is ReadState.UNREADABLE
    pid = tmp_path / "pid"
    tools = tmp_path / "bin"
    tools.mkdir()
    fake = tools / "soffice"
    fake.write_text(f"#!/bin/sh\necho $$ > {pid}\nexec sleep 100\n")
    fake.chmod(fake.stat().st_mode | stat.S_IEXEC)
    monkeypatch.setenv("PATH", f"{tools}:{os.environ['PATH']}")
    monkeypatch.setenv("TITLECRM_PDF_READ_SECONDS", "2")
    settings.cache_clear()
    try:
        started = time.monotonic()
        found = await read_file(junk, "application/msword", "x.doc")
    finally:
        settings.cache_clear()
    assert found.state is ReadState.UNREADABLE
    assert time.monotonic() - started < 5
    with pytest.raises(ProcessLookupError):
        os.kill(int(pid.read_text()), 0)
