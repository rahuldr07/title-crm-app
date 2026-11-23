from typing import Any
from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, select, text
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.company.test_company import problem
from tests.intake.conftest import acting, company, deliver, drafts
from tests.intake.forms import (
    BLUEWATER_DEED,
    BLUEWATER_FORM,
    BLUEWATER_MAIL,
    HALE_FORM,
    HALE_MAIL,
    encrypted,
    inked,
    mail,
    pdf,
    png_bomb,
    read_all,
    tiff,
)
from titlecrm.core.config import settings
from titlecrm.core.database import transaction
from titlecrm.infrastructure import claude
from titlecrm.infrastructure.pdf_reading import ReadState, read_file
from titlecrm.modules.intake import reading
from titlecrm.modules.intake.models import IntakeAttachment, IntakePage

Served = tuple[FastAPI, TestClient]
DRAFTS = "/api/intake/drafts"
PDF = "application/pdf"


def samples(http: TestClient) -> dict[str, str]:
    found: dict[str, str] = {}
    for code, name, email in (
        ("HW", "Hale & Whitlock LLP", "orders@halewhitlock.example"),
        ("BW", "Bluewater Title Agency", "desk@bluewatertitle.example"),
    ):
        made = http.post(
            "/api/clients/add", json={"code": code, "name": name, "billing_email": email}
        )
        assert made.status_code == 201, made.text
        found[code] = made.json()["id"]
    for code, name in (("FS", "Full Search"), ("TO", "Two Owner"), ("CO", "Current Owner")):
        made = http.post("/api/products/add", json={"code": code, "name": name})
        assert made.status_code == 201, made.text
        found[code] = made.json()["id"]
    for name in ("New Castle", "Kent"):
        made = http.post("/api/counties/add", json={"state": "DE", "name": name})
        assert made.status_code == 201, made.text
        found[name] = made.json()["id"]
    priced = http.post(
        "/api/rate-cards/add", json={"effective_from": "2020-01-01", "amount": "30.00"}
    )
    assert priced.status_code == 201, priced.text
    return found


def hale() -> bytes:
    return mail(
        HALE_MAIL,
        subject="New title order HW-26-0981 (RUSH)",
        files=[("Order_HW-26-0981.pdf", PDF, pdf(HALE_FORM))],
    )


def bluewater() -> bytes:
    return mail(
        BLUEWATER_MAIL,
        subject="Order BW-11852, Marsh Creek Rd",
        sender="R. Sample <desk@bluewatertitle.example>",
        files=[
            ("BW-11852_order.pdf", PDF, pdf(BLUEWATER_FORM)),
            ("Prior_deed_1998.pdf", PDF, pdf(BLUEWATER_DEED)),
        ],
    )


def within(box: list[float]) -> bool:
    x0, y0, x1, y1 = box
    return 0 <= x0 < x1 <= 1 and 0 <= y0 < y1 <= 1


@pytest.mark.parametrize("rotate", [0, 90, 180, 270])
async def test_lines_keep_their_order_and_box_on_a_rotated_page(rotate: int) -> None:
    lines = ("Parcel / Tax ID 07-032.20-118", "Lender First Sample Bank")
    found = await read_file(pdf([lines], rotate=rotate), PDF, "form.pdf")
    [page] = found.pages
    assert (found.state, found.page_count) == (ReadState.READ, 1)
    assert (page.width, page.height) == ((792, 612) if rotate in (90, 270) else (612, 792))
    assert [line.text for line in page.lines] == list(lines)
    assert all(inked(page.image, line.box) for line in page.lines)
    assert page.lines[0].box[1] < page.lines[1].box[1]


async def test_an_offset_crop_box_moves_the_boxes_and_hides_what_it_cuts() -> None:
    data = pdf([("Parcel / Tax ID 07-032.20-118",)], crop=(50, 100, 562, 742), hidden="Cut off")
    found = await read_file(data, PDF, "form.pdf")
    [page] = found.pages
    assert (page.width, page.height) == (512, 642)
    [line] = page.lines
    assert line.text == "Parcel / Tax ID 07-032.20-118"
    assert line.box[0] == pytest.approx((72 - 50) / 512, abs=0.01)
    assert line.box[1] < 0.05
    assert inked(page.image, line.box)


async def test_bad_files_never_fail_the_message(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = samples(http)
    files = [
        ("locked.pdf", PDF, encrypted()),
        ("broken.pdf", PDF, b"%PDF-1.7\n" + bytes(range(256)) * 16),
        ("page.pdf", PDF, b"<!doctype html><p>%PDF-1.4 not a file</p>"),
        ("order.pdf", PDF, b"<!doctype html><html><body>Order</body></html>"),
        ("bomb.png", "image/png", png_bomb()),
        ("fax.tif", "image/tiff", tiff(2)),
        ("long.pdf", PDF, pdf([(f"Page {n} of the long order form file",) for n in range(1, 41)])),
    ]
    raw = mail(
        "File # HW-1\nProduct: Full Search\nAddress 9 Elm St, Dover, DE 19901\n", files=files
    )
    await deliver(company_engine, tenant, raw)
    [before] = drafts(http)
    assert before["reading"] == "reading"
    await read_all(company_engine, tenant)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        kept = {
            row.filename: (row.read_state, row.page_count, row.pages_kept)
            for row in await ctx.db.execute(
                select(
                    IntakeAttachment.filename,
                    IntakeAttachment.read_state,
                    IntakeAttachment.page_count,
                    IntakeAttachment.pages_kept,
                )
            )
        }
    assert kept == {
        "locked.pdf": ("locked", 0, 0),
        "broken.pdf": ("unreadable", 0, 0),
        "page.pdf": ("unreadable", 0, 0),
        "order.pdf": ("not_a_document", 0, 0),
        "bomb.png": ("unreadable", 0, 0),
        "fax.tif": ("scanned", 2, 2),
        "long.pdf": ("read", 40, 30),
    }
    [after] = drafts(http)
    assert after["reading"] == "done"
    assert (after["client_id"], after["product_id"], after["client_file_number"]) == (
        ids["HW"],
        ids["FS"],
        "HW-1",
    )
    assert (after["property_street"], after["property_city"]) == ("9 Elm St", "Dover")


async def test_a_child_over_the_memory_limit_leaves_the_file_unreadable(
    served: Served, tenant: UUID, company_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("TITLECRM_PDF_READ_MEMORY_MB", "32")
    settings.cache_clear()
    http = acting(served, tenant)
    ids = samples(http)
    await deliver(company_engine, tenant, hale())
    await read_all(company_engine, tenant)
    async with transaction(company_engine, company(tenant), read_only=True) as ctx:
        assert await ctx.db.scalar(select(IntakeAttachment.read_state)) == "unreadable"
    [draft] = drafts(http)
    assert (draft["reading"], draft["client_id"]) == ("done", ids["HW"])
    assert "parcel_number" not in draft["readings"]


async def test_typed_form_fields_have_page_and_box(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = samples(http)
    await deliver(company_engine, tenant, hale())
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert {
        name: draft[name]
        for name in (
            "status",
            "client_id",
            "client_file_number",
            "product_id",
            "tier",
            "property_street",
            "property_city",
            "property_state",
            "property_zip",
            "county_id",
            "parcel_number",
            "sellers",
            "buyers",
            "lender",
            "legal_description",
            "former_names",
        )
    } == {
        "status": "ready",
        "client_id": ids["HW"],
        "client_file_number": "HW-26-0981",
        "product_id": ids["FS"],
        "tier": "rush",
        "property_street": "1204 Oak Lane",
        "property_city": "Wilmington",
        "property_state": "DE",
        "property_zip": "19803",
        "county_id": ids["New Castle"],
        "parcel_number": "07-032.20-118",
        "sellers": ["Robert T. Hale", "Linda M. Hale"],
        "buyers": ["Anita Desai"],
        "lender": "First Sample Bank",
        "legal_description": "Lot 14, Block C, Oakmont Section 2, Plat Book 7, Page 112",
        "former_names": ["Linda M. Brennan"],
    }
    form = draft["message"]["attachments"][0]["id"]
    for name, page, quote in (
        ("parcel_number", 1, "Parcel / Tax ID 07-032.20-118"),
        ("sellers", 1, "Owner / Seller Robert T. Hale and Linda M. Hale"),
        ("buyers", 1, "Buyer / Borrower Anita Desai"),
        ("lender", 1, "Lender First Sample Bank"),
        ("legal_description", 2, "Lot 14, Block C, Oakmont Section 2, Plat Book 7, Page 112"),
    ):
        found = draft["readings"][name]
        assert (found["state"], found["by"]) == ("read", "rules"), name
        source = found["source"]
        assert (source["document"], source["page"], source["quote"]) == (form, page, quote)
        assert within(source["box"]), name
    assert draft["readings"]["client_id"]["source"]["document"] == "email"
    assert [(i["text"], i["only_in_email"]) for i in draft["instructions"]] == [
        ("Include judgments and liens against both sellers.", False),
        ("Linda M. Hale formerly known as Linda M. Brennan. Search both names.", False),
    ]
    documents = http.get(f"{DRAFTS}/{draft['id']}/documents").json()
    [file] = documents["files"]
    assert (file["role"], file["read_state"], [p["number"] for p in file["pages"]]) == (
        "form",
        "read",
        [1, 2],
    )
    await retried(company_engine, tenant)


async def retried(engine: AsyncEngine, tenant: UUID) -> None:
    async with transaction(engine, company(tenant)) as ctx:
        pages = list(await ctx.db.scalars(select(IntakePage).order_by(IntakePage.number)))
        attachment = await ctx.db.get_one(IntakeAttachment, pages[0].attachment_id)
        message = attachment.message_id
    stored = reading.StoredFile(
        "read",
        2,
        tuple(
            reading.StoredPage(
                p.number, p.width, p.height, p.scanned, p.lines, p.image_key, p.thumb_key
            )
            for p in pages
        ),
    )
    async with transaction(engine, company(tenant)) as ctx:
        await reading.record_pages(ctx, message, {attachment.id: stored})
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        again = list(await ctx.db.scalars(select(IntakePage.id).order_by(IntakePage.number)))
    assert again == [page.id for page in pages]


async def test_form_and_email_disagree_is_a_conflict(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = samples(http)
    await deliver(company_engine, tenant, bluewater())
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    form, deed = (file["id"] for file in draft["message"]["attachments"])
    assert draft["status"] == "needs_review"
    assert draft["product_id"] is None
    product = draft["readings"]["product_id"]
    assert product["state"] == "conflict"
    assert [(o["value"], o["from"], o["source"]["document"]) for o in product["options"]] == [
        (ids["CO"], "form", form),
        (ids["TO"], "email", "email"),
    ]
    assert (draft["sellers"], draft["buyers"], draft["lender"]) == (
        ["Estate of Walter P. Nunn"],
        ["Priya Malhotra", "Dev Malhotra"],
        None,
    )
    assert (draft["county_id"], draft["client_file_number"]) == (ids["Kent"], "BW-11852")
    assert draft["instructions"] == []
    documents = http.get(f"{DRAFTS}/{draft['id']}/documents").json()
    assert [f["role"] for f in documents["files"]] == ["form", "other"]
    await the_deed_suggests_the_parcel(http, draft, deed, ids)


async def the_deed_suggests_the_parcel(
    http: TestClient, draft: dict[str, Any], deed: str, ids: dict[str, str]
) -> None:
    parcel = draft["readings"]["parcel_number"]
    assert (parcel["state"], draft["parcel_number"]) == ("missing", None)
    [hint] = parcel["options"]
    assert (hint["value"], hint["from"], hint["source"]["document"]) == (
        "ED-05-077.00-01-12.00",
        "other",
        deed,
    )
    path = f"{DRAFTS}/{draft['id']}/change"
    refused = http.post(path, json={"leave_for_searcher": ["client_id"]})
    assert problem(refused) == (422, "intake.cannot_leave")
    assert set(refused.json()["fields"]) == {"client_id"}
    chosen = http.post(path, json={"product_id": ids["TO"]}).json()
    assert chosen["readings"]["product_id"]["state"] == "chosen"
    assert chosen["status"] == "needs_review"
    left = http.post(path, json={"leave_for_searcher": ["parcel_number"]}).json()
    assert left["readings"]["parcel_number"]["state"] == "left_for_searcher"
    assert (left["status"], left["parcel_number"]) == ("ready", None)


async def test_missing_parcel_suggests_the_prior_deed(
    served: Served, tenant: UUID, company_engine: AsyncEngine
) -> None:
    http = acting(served, tenant)
    ids = samples(http)
    await deliver(company_engine, tenant, bluewater())
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    await the_deed_suggests_the_parcel(http, draft, draft["message"]["attachments"][1]["id"], ids)


async def test_scanned_form_without_claude_is_unreadable(
    served: Served, tenant: UUID, company_engine: AsyncEngine, monkeypatch: pytest.MonkeyPatch
) -> None:
    async def never(**_: object) -> None:
        raise AssertionError("Claude was called")

    monkeypatch.setattr(claude, "parse", never)
    http = acting(served, tenant)
    samples(http)
    raw = mail("Sent from our fax line. No message.", files=[("fax.pdf", PDF, pdf([()]))])
    await deliver(company_engine, tenant, raw)
    await read_all(company_engine, tenant)
    [draft] = drafts(http)
    assert (draft["status"], draft["reading"]) == ("needs_review", "done")
    states = {name: found["state"] for name, found in draft["readings"].items()}
    assert states == {
        "client_id": "read",
        "product_id": "unreadable",
        "property_street": "unreadable",
        "property_city": "unreadable",
        "property_state": "unreadable",
        "parcel_number": "unreadable",
    }
    documents = http.get(f"{DRAFTS}/{draft['id']}/documents").json()
    [file] = documents["files"]
    assert (file["read_state"], [p["scanned"] for p in file["pages"]]) == ("scanned", [True])


async def test_correction_survives_a_later_reading(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, hale())
    [draft] = drafts(http)
    path = f"{DRAFTS}/{draft['id']}"
    assert (draft["reading"], draft["status"]) == ("reading", "needs_review")
    refused = http.post(f"{path}/create-order", json={})
    assert problem(refused) == (409, "intake.still_reading")
    assert refused.json()["detail"] == "Still reading the form…"
    changed = http.post(f"{path}/change", json={"sellers": ["Robert Hale"]})
    assert changed.json()["readings"]["sellers"]["state"] == "typed"
    await read_all(company_engine, tenant)
    after = http.get(path).json()
    assert after["sellers"] == ["Robert Hale"]
    assert after["readings"]["sellers"]["state"] == "typed"
    assert after["buyers"] == ["Anita Desai"]
    assert after["parcel_number"] == "07-032.20-118"
    assert after["reading"] == "done"


async def test_create_is_not_held_once_the_reading_job_gives_up(
    served: Served, tenant: UUID, company_engine: AsyncEngine, owner: Engine
) -> None:
    http = acting(served, tenant)
    samples(http)
    await deliver(company_engine, tenant, hale())
    [draft] = drafts(http)
    assert draft["reading"] == "reading"
    with owner.begin() as db:
        db.execute(
            text(
                "UPDATE procrastinate.procrastinate_jobs SET status = 'failed'"
                " WHERE task_name = 'intake.read_documents' AND args->>'message' = :message"
            ),
            {"message": draft["message"]["id"]},
        )
    after = drafts(http)[0]
    assert after["reading"] == "done"
    refused = http.post(f"{DRAFTS}/{draft['id']}/create-order", json={})
    assert problem(refused) == (422, "intake.to_check")
