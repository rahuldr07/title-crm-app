import ctypes
import io
import struct
import zlib
from collections.abc import Sequence
from email.message import EmailMessage
from typing import cast
from uuid import UUID

import pypdfium2
import pypdfium2.raw as pdfium_c
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncEngine

from tests.intake.conftest import company
from titlecrm.core.config import settings
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work
from titlecrm.modules.intake import jobs
from titlecrm.modules.intake.models import IntakeDraft

WIDTH, HEIGHT = 612.0, 792.0
SIZE = 12.0
TOP = 72.0
STEP = 20.0
LEFT = 72.0

type Box = tuple[float, float, float, float]

HALE_FORM = (
    (
        "TITLE SEARCH ORDER",
        "Hale & Whitlock LLP (sample) · Wilmington, DE",
        "Order",
        "Our file no. HW-26-0981",
        "Search type [X] Full Search (60 yr) [ ] Two Owner [ ] Current Owner",
        "Turnaround [X] RUSH 24 hrs [ ] Standard",
        "Property",
        "Address 1204 Oak Lane, Wilmington, DE 19803",
        "County New Castle",
        "Parcel / Tax ID 07-032.20-118",
        "Parties",
        "Owner / Seller Robert T. Hale and Linda M. Hale",
        "Buyer / Borrower Anita Desai",
        "Lender First Sample Bank",
        "Loan amount (left blank)",
    ),
    (
        "Legal description",
        "Lot 14, Block C, Oakmont Section 2, Plat Book 7, Page 112",
        "Special instructions",
        "1. Include judgments and liens against both sellers.",
        "2. Linda M. Hale formerly known as Linda M. Brennan. Search both names.",
        "Signature",
        "Ordered by J. Sample, Paralegal",
    ),
)
HALE_MAIL = (
    "Good morning,\n\nPlease find our order attached. This one is a rush.\n"
    "Kindly copy closing@halewhitlock.example when you send the report.\n\nThank you,\nJ. Sample\n"
)
BLUEWATER_FORM = (
    (
        "ORDER FOR TITLE WORK",
        "Bluewater Title Agency (sample) · Dover, DE",
        "Order",
        "File # BW-11852",
        "Product [ ] Full Search [ ] Two Owner [X] Current Owner",
        "Needed by Wed 08/05",
        "Property",
        "Street 88 Marsh Creek Road, Dover, DE 19901",
        "County Kent",
        "Tax parcel (left blank)",
        "Parties",
        "Seller Estate of Walter P. Nunn",
        "Buyer Priya Malhotra and Dev Malhotra",
        "Lender (left blank)",
        "Notes",
        "See email.",
    ),
)
BLUEWATER_DEED = (
    (
        "DEED",
        "Recorded 06/04/1998 · Kent County, DE",
        "THIS DEED, made the 4th day of June 1998, between Harold Finch and Walter P. Nunn.",
        "Tax Parcel No. ED-05-077.00-01-12.00",
        "Book / Page D-58 / 214",
    ),
)
BLUEWATER_MAIL = (
    "Hi team,\n\nPlease run a Two Owner search on the attached.\n"
    "Mr. Nunn passed away in March, so please check for an estate or probate filing.\n"
    "Prior deed attached in case it helps.\n\nThanks,\nR. Sample\n"
)
REVISED_FORM = (
    (
        "TITLE SEARCH ORDER (REVISED)",
        "Hale & Whitlock LLP (sample) · Wilmington, DE",
        "Order",
        "Our file no. HW-26-0977",
        "Search type [ ] Full Search [X] Two Owner [ ] Current Owner",
        "Turnaround [ ] RUSH [X] Standard",
        "Property",
        "Address 27 Birch Court, Newark, DE 19711",
        "County New Castle",
        "Parcel / Tax ID 09-018.40-221",
        "Parties",
        "Owner / Seller Robert T. Hale",
        "Buyer / Borrower Anita R. Desai-Kapoor",
    ),
)
REVISED_MAIL = (
    "Revised form attached.\nThe buyer's name has changed, please update.\n\nThank you,\n"
)


def _placed(rotate: int, across: float, down: float) -> tuple[float, ...]:
    if rotate == 90:
        return (0, 1, -1, 0, down, across)
    if rotate == 180:
        return (-1, 0, 0, -1, WIDTH - across, down)
    if rotate == 270:
        return (0, -1, 1, 0, WIDTH - down, HEIGHT - across)
    return (1, 0, 0, 1, across, HEIGHT - down)


def _write(
    document: pypdfium2.PdfDocument, page: pypdfium2.PdfPage, text: str, at: Sequence[float]
) -> None:
    made = pdfium_c.FPDFPageObj_NewTextObj(document.raw, b"Helvetica", ctypes.c_float(SIZE))
    wide = ctypes.create_string_buffer((text + "\x00").encode("utf-16-le"))
    pdfium_c.FPDFText_SetText(made, ctypes.cast(wide, ctypes.POINTER(pdfium_c.FPDF_WCHAR)))
    pdfium_c.FPDFPageObj_Transform(made, *at)
    pdfium_c.FPDFPage_InsertObject(page.raw, made)


def pdf(
    pages: Sequence[Sequence[str]],
    *,
    rotate: int = 0,
    crop: Box | None = None,
    hidden: str | None = None,
) -> bytes:
    document = pypdfium2.PdfDocument.new()
    for lines in pages:
        page = document.new_page(WIDTH, HEIGHT)
        for number, text in enumerate(lines):
            _write(document, page, text, _placed(rotate, LEFT, TOP + STEP * number))
        if hidden:
            _write(document, page, hidden, _placed(rotate, LEFT, HEIGHT - 20))
        pdfium_c.FPDFPage_GenerateContent(page.raw)
        if rotate:
            page.set_rotation(rotate)
        if crop:
            page.set_cropbox(*crop)
    out = io.BytesIO()
    document.save(out)
    return out.getvalue()


def encrypted() -> bytes:
    objects = (
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>",
        b"<< /Filter /Standard /V 1 /R 2 /O <"
        + b"11" * 32
        + b"> /U <"
        + b"22" * 32
        + b"> /P -4 >>",
    )
    body = b"%PDF-1.4\n"
    offsets: list[int] = []
    for number, found in enumerate(objects, 1):
        offsets.append(len(body))
        body += b"%d 0 obj\n%s\nendobj\n" % (number, found)
    table = b"".join(b"%010d 00000 n \n" % at for at in offsets)
    start = len(body)
    body += b"xref\n0 5\n0000000000 65535 f \n" + table
    body += b"trailer\n<< /Size 5 /Root 1 0 R /Encrypt 4 0 R /ID [<%s> <%s>] >>\n" % (
        b"33" * 16,
        b"33" * 16,
    )
    return body + b"startxref\n%d\n%%%%EOF\n" % start


def png_bomb(side: int = 20_000) -> bytes:
    packed = zlib.compressobj(9)
    row = b"\x00" * (1 + side // 8)
    data = b"".join(packed.compress(row) for _ in range(side)) + packed.flush()

    def chunk(kind: bytes, payload: bytes) -> bytes:
        crc = struct.pack(">I", zlib.crc32(kind + payload))
        return struct.pack(">I", len(payload)) + kind + payload + crc

    header = struct.pack(">IIBBBBB", side, side, 1, 0, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", data) + chunk(b"IEND", b"")
    )


def tiff(frames: int) -> bytes:
    pages = [Image.new("L", (850, 1100), 255) for _ in range(frames)]
    out = io.BytesIO()
    pages[0].save(out, format="TIFF", save_all=True, append_images=pages[1:])
    return out.getvalue()


def inked(png: bytes, box: Box) -> bool:
    with Image.open(io.BytesIO(png)) as image:
        width, height = image.size
        x0, y0, x1, y1 = box
        piece = image.convert("L").crop(
            (int(x0 * width), int(y0 * height), int(x1 * width) + 1, int(y1 * height) + 1)
        )
        darkest, _ = cast("tuple[int, int]", piece.getextrema())
        return darkest < 128


def gmail_forward(senders: Sequence[str], body: str, subject: str = "Order 26-0412") -> str:
    first, _, second = subject.partition(" ")
    blocks: list[str] = []
    for position, sender in enumerate(senders):
        name, _, address = sender.partition("<")
        shown = f"From: {sender}"
        if len(sender) > 40:
            shown = f"From: {name}<\n{address}"
        lines = [
            "---------- Forwarded message ---------",
            shown,
            "Date: Thu, Nov 5, 2026 at 12:15 PM",
            f"Subject: {first}\n{second}",
            "To: Desk <desk@receiver.example>",
            "",
        ]
        if position < len(senders) - 1:
            lines += ["Thanks & Regards,", name.strip() or address.split("@")[0], ""]
        blocks.append("\n".join(lines))
    return "\n".join(blocks) + "\n" + body + "\n"


def rtf(lines: Sequence[str]) -> bytes:
    body = "".join(f"{line}\\par\n" for line in lines)
    return ("{\\rtf1\\ansi\\deff0 {\\fonttbl{\\f0 Helvetica;}}\\f0\\fs24 " + body + "}").encode()


def mail(
    body: str,
    *,
    subject: str = "Order",
    sender: str = "Orders <orders@halewhitlock.example>",
    files: Sequence[tuple[str, str, bytes]] = (),
) -> bytes:
    made = EmailMessage()
    made["From"] = sender
    made["To"] = "orders@intake.example"
    made["Subject"] = subject
    made.set_content(body)
    for filename, content_type, data in files:
        kind, _, sub = content_type.partition("/")
        made.add_attachment(data, maintype=kind, subtype=sub, filename=filename)
    return made.as_bytes()


async def reading(engine: AsyncEngine, tenant: UUID) -> list[UUID]:
    async with transaction(engine, company(tenant), read_only=True) as ctx:
        return list(
            await ctx.db.scalars(
                select(IntakeDraft.message_id).where(IntakeDraft.reading == "reading")
            )
        )


async def read_all(engine: AsyncEngine, tenant: UUID) -> None:
    for message in await reading(engine, tenant):
        work = Work(company(tenant), engine)
        await jobs.read_documents(work, message)
        if settings().anthropic_api_key is None:
            await jobs.read_with_claude(work, message)
