from datetime import UTC, datetime, timedelta

import pytest

from titlecrm.modules.documents import slots
from titlecrm.modules.documents.rules import (
    CAP_FLOOR,
    LogLine,
    digital,
    filename,
    line,
    next_day,
    prepare,
    room,
)


def pdf(text: str, pages: int = 1) -> bytes:
    stream = f"BT ({text}) Tj ET".encode()
    body = (
        b"1 0 obj\n<< /Length "
        + str(len(stream)).encode()
        + b" >>\nstream\n"
        + stream
        + b"\nendstream\nendobj\n"
        + b"2 0 obj\n<< /Type /Page /Parent 3 0 R /Contents 1 0 R >>\nendobj\n"
        + f"3 0 obj\n<< /Type /Pages /Count {pages} /Kids [2 0 R] >>\nendobj\n".encode()
        + b"4 0 obj\n<< /Type /Catalog /Pages 3 0 R >>\nendobj\n"
    )
    return b"%PDF-1.4\n" + body


def test_a_typed_pdf_keeps_its_text_and_a_short_one_does_not() -> None:
    long = "A" * 40
    found = prepare("application/pdf", pdf(long))
    assert found.pages == 1
    assert digital(found.texts)
    assert found.texts == (long,)
    short = prepare("application/pdf", pdf("Hi"))
    assert short.pages == 1
    assert not digital(short.texts)


def test_encrypted_and_oversized_page_counts_are_refused() -> None:
    with pytest.raises(Exception, match="password") as encrypted:
        prepare("application/pdf", b"%PDF-1.4\n1 0 obj\n<< /Encrypt 2 0 R >>\nendobj\n")
    assert encrypted.value.code == "documents.encrypted"
    huge = pdf("Hi").replace(b"/Count 1", b"/Count 251")
    with pytest.raises(Exception, match="250") as many:
        prepare("application/pdf", huge)
    assert many.value.code == "documents.too_many_pages"


def test_images_are_one_page_and_other_types_are_refused() -> None:
    image = prepare("image/jpeg", b"\xff\xd8\xff" + b"x" * 20)
    assert (image.content_type, image.pages, image.texts) == ("image/jpeg", 1, None)
    with pytest.raises(Exception, match="PDF, JPEG") as refused:
        prepare("text/plain", b"hello")
    assert refused.value.code == "documents.type"


def test_a_log_line_names_the_page_and_not_its_words() -> None:
    written = line(
        LogLine(
            datetime(2026, 11, 24, 1, 2, 3, 4000, tzinfo=UTC),
            "page",
            page=12,
            elapsed_ms=80,
            tokens=40,
            note="again",
        )
    )
    assert written == "2026-11-24T01:02:03.004Z page page=12 80ms tokens=40 again"


def test_a_name_keeps_only_the_file_leaf() -> None:
    assert filename("C:\\orders\\deed.pdf") == "deed.pdf"
    assert filename("   ") == "document"


def test_eight_running_scans_leave_the_ninth_waiting_and_one_tenant_holds_two() -> None:
    assert room(7, 0, 8)
    assert not room(8, 0, 8)
    assert room(3, 1, 8)
    assert not room(3, 2, 8)


def test_a_429_cuts_the_live_cap_in_half_and_a_quiet_minute_gives_one_back() -> None:
    slots.reset(8)
    now = datetime(2026, 11, 24, tzinfo=UTC)
    slots.pressure(now)
    assert slots.CAP.live == 4
    slots.pressure(now)
    slots.pressure(now)
    assert slots.CAP.live == CAP_FLOOR
    slots.recover(now)
    assert slots.CAP.live == CAP_FLOOR
    slots.recover(now + timedelta(seconds=60))
    assert slots.CAP.live == 3
    assert next_day(now) == datetime(2026, 11, 25, tzinfo=UTC)
    slots.reset(8)
