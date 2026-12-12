from email.message import EmailMessage
from pathlib import Path

import pytest

from titlecrm.modules.intake import parsing

FIXTURES = Path(__file__).parent / "fixtures"


def message(text: str = "Body", **headers: str) -> EmailMessage:
    made = EmailMessage()
    made["From"] = headers.pop("sender", "Karen Doyle <karen@client.example>")
    made["To"] = "co-abc@intake.titlecrm.localhost"
    made["Subject"] = headers.pop("subject", "Order")
    for name, value in headers.items():
        made[name.replace("_", "-")] = value
    made.set_content(text)
    return made


def test_headers_text_and_identity_are_read() -> None:
    found = parsing.parse((FIXTURES / "plain_full.eml").read_bytes())
    assert (found.from_address, found.from_name) == (
        "orders@keystonesettlement.example",
        "Karen Doyle",
    )
    assert found.to_address == "keystone-test-abc234defg56@intake.titlecrm.localhost"
    assert found.subject.startswith("New Order - File # KS-2026-1184")
    assert found.rfc_message_id == "20261112141402.1184@keystonesettlement.example"
    assert "Product: Current Owner Search" in found.text.split("\n")
    assert (found.attachments, found.dropped, found.too_large) == ((), 0, False)
    assert len(found.content_hash) == 64


def test_html_is_stripped_to_text_without_scripts_styles_or_remote_content() -> None:
    found = parsing.parse((FIXTURES / "html_only.eml").read_bytes())
    assert "Property: 88 Oak Ln, Cherry Hill, NJ 08002" in found.text.split("\n")
    for hidden in ("tracker.example", "fetch(", "color:", "<", "pixel.gif"):
        assert hidden not in found.text


def test_plain_text_is_preferred_over_html() -> None:
    made = message("The plain part")
    made.add_alternative("<p>The <b>rich</b> part</p>", subtype="html")
    assert parsing.parse(made.as_bytes()).text == "The plain part"


def test_a_charset_and_an_encoded_sender_are_decoded() -> None:
    found = parsing.parse((FIXTURES / "latin1_qp.eml").read_bytes())
    assert found.from_name == "Lucía Ortíz"
    assert "Borrower: José Núñez; María Peña" in found.text


@pytest.mark.parametrize(
    ("given", "kept"),
    [
        ("../../etc/passwd", "passwd"),
        ("C:\\Users\\pat\\order form.pdf", "order form.pdf"),
        ("/abs/olute/deed.pdf", "deed.pdf"),
        ("..", "attachment-1"),
        ("", "attachment-1"),
        (None, "attachment-1"),
        (".htaccess", "htaccess"),
        ("a\x00b\r\nc.pdf", "ab c.pdf"),
        ('we"ird<na>me|?.pdf', "we_ird_na_me__.pdf"),
        ("x" * 300 + ".pdf", "x" * 116 + ".pdf"),
        ("résumé.pdf", "r_sum_.pdf"),
    ],
)
def test_attachment_names_are_made_safe(given: str | None, kept: str) -> None:
    assert parsing.safe_filename(given, 0) == kept


def test_attachments_are_read_with_safe_names_and_types() -> None:
    found = parsing.parse((FIXTURES / "attachment_pdf.eml").read_bytes())
    assert [(a.filename, a.content_type, len(a.data)) for a in found.attachments] == [
        ("Order Form.pdf", "application/pdf", 77),
        ("viewer.exe", "application/x-msdownload", 25),
    ]
    assert found.attachments[0].data.startswith(b"%PDF-1.4")
    assert "Order No: HT-99812" in found.text


def test_too_many_or_too_large_attachments_are_dropped_and_counted(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(parsing, "MAX_ATTACHMENTS", 2)
    monkeypatch.setattr(parsing, "MAX_ATTACHMENT_BYTES", 10)
    made = message()
    for index, size in enumerate((4, 11, 5, 6)):
        made.add_attachment(
            b"x" * size, maintype="application", subtype="pdf", filename=f"{index}.pdf"
        )
    found = parsing.parse(made.as_bytes())
    assert [a.filename for a in found.attachments] == ["0.pdf", "2.pdf"]
    assert found.dropped == 2


def test_an_oversized_message_keeps_only_its_headers(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(parsing, "MAX_MESSAGE_BYTES", 2000)
    made = message("x" * 5000, subject="Huge")
    made.add_attachment(b"y" * 100, maintype="application", subtype="pdf", filename="a.pdf")
    found = parsing.parse(made.as_bytes())
    assert (found.too_large, found.subject, found.text, found.attachments) == (
        True,
        "Huge",
        "",
        (),
    )
    assert found.from_address == "karen@client.example"


def test_the_text_body_is_capped(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(parsing, "MAX_TEXT", 50)
    assert len(parsing.parse(message("word " * 100).as_bytes()).text) == 50


@pytest.mark.parametrize(
    "raw",
    [
        b"",
        b"\x00\xff\xfe garbage \x00",
        b"From: <<<>>>\nSubject: =?utf-8?b?!!!?=\nContent-Type: multipart/mixed\n\nno boundary",
        b"Content-Type: text/plain; charset=no-such-charset\n\n\xff\xfe",
        b"Content-Type: multipart/mixed; boundary=b\n\n--b\nContent-Type: message/rfc822\n\n"
        b"From: inner@x.example\n\ninner\n--b--\n",
    ],
)
def test_malformed_mail_is_read_without_raising(raw: bytes) -> None:
    found = parsing.parse(raw)
    assert isinstance(found.text, str)
    assert "\x00" not in found.text + found.subject + found.from_address


def test_a_content_type_is_kept_only_when_it_is_a_plain_token() -> None:
    assert parsing.safe_type("Application/PDF") == "application/pdf"
    assert parsing.safe_type("text/html; charset=x") == "application/octet-stream"
    assert parsing.safe_type("x") == "application/octet-stream"


def nested(depth: int) -> bytes:
    head = (
        b"From: Karen <karen@client.example>\r\nTo: x@intake.example\r\n"
        b"Subject: Deep\r\nMIME-Version: 1.0\r\n"
    )
    body = b"".join(
        b'Content-Type: multipart/mixed; boundary="b%d"\r\n\r\n--b%d\r\n' % (i, i)
        for i in range(depth)
    )
    body += b"Content-Type: text/plain\r\n\r\nhi\r\n"
    body += b"".join(b"--b%d--\r\n" % i for i in reversed(range(depth)))
    return head + body


def test_a_message_nested_too_deep_to_read_keeps_only_its_headers() -> None:
    found = parsing.parse(nested(5000))
    assert (found.unreadable, found.too_large, found.subject, found.text, found.attachments) == (
        True,
        False,
        "Deep",
        "",
        (),
    )
    assert found.from_address == "karen@client.example"


def test_dmarc_is_read_from_authentication_results() -> None:
    def read(*results: str) -> str:
        made = message()
        for found in results:
            made["Authentication-Results"] = found
        return parsing.parse(made.as_bytes()).dmarc

    assert read("mx.example; dmarc=pass header.from=client.example") == "pass"
    assert read("mx.example; dmarc=FAIL header.from=client.example") == "fail"
    assert read("mx.example; dmarc=bestguesspass") == "unknown"
    assert read() == "unknown"
    assert read("mx.example; dmarc=fail", "mx.other; dmarc=pass") == "fail"


def test_an_attached_forward_is_written_into_the_text() -> None:
    inner = EmailMessage()
    inner["From"] = "Orders <orders@keystonesettlement.example>"
    inner["To"] = "desk@receiver.example"
    inner["Subject"] = "Order 26-0412"
    inner.set_content("File # KS-26-0412\nProduct: Two Owner Search")
    inner.add_attachment(
        b"%PDF-1.4 inner", maintype="application", subtype="pdf", filename="inner.pdf"
    )
    outer = message("Please see the attached order.", sender="Pat <pat@outer.example>")
    outer.add_attachment(inner, filename="Order 26-0412.eml")
    found = parsing.parse(outer.as_bytes())
    lines = found.text.split("\n")
    assert lines[0] == "Please see the attached order."
    start = lines.index(parsing.FORWARDED)
    assert lines[start + 1] == "From: Orders <orders@keystonesettlement.example>"
    assert lines.index("File # KS-26-0412") > start + 1
    assert [(a.filename, a.content_type) for a in found.attachments] == [
        ("inner.pdf", "application/pdf")
    ]
