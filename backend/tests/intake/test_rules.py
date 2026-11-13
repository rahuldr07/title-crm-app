import json
from pathlib import Path
from uuid import UUID

import pytest

from titlecrm.modules.intake import parsing, rules

FIXTURES = Path(__file__).parent / "fixtures"
EXPECTED = json.loads((FIXTURES / "expected.json").read_text())
CLIENTS = [
    rules.ClientFact(
        UUID(int=1), "KEY", "Keystone Settlement Services", "orders@keystonesettlement.example"
    ),
    rules.ClientFact(UUID(int=2), "LIB", "Liberty Abstract", "desk@libertyabstract.example"),
    rules.ClientFact(UUID(int=3), "HAR", "Harbor Title", "harbortitle@gmail.com"),
]
PRODUCTS = [
    rules.ProductFact(UUID(int=11), "CO", "Current Owner Search"),
    rules.ProductFact(UUID(int=12), "TO", "Two Owner Search"),
    rules.ProductFact(UUID(int=13), "FS", "Full Search"),
    rules.ProductFact(UUID(int=14), "UPD", "Update"),
]
COUNTIES = [
    rules.CountyFact(UUID(int=21), "PA", "Bucks"),
    rules.CountyFact(UUID(int=22), "PA", "Montgomery"),
    rules.CountyFact(UUID(int=23), "PA", "Philadelphia"),
    rules.CountyFact(UUID(int=24), "NJ", "Camden"),
    rules.CountyFact(UUID(int=25), "OH", "Montgomery"),
    rules.CountyFact(UUID(int=26), "NY", "Albany"),
]
NAMES = (
    {c.id: c.code for c in CLIENTS}
    | {p.id: p.code for p in PRODUCTS}
    | {c.id: f"{c.state}/{c.name}" for c in COUNTIES}
)


def named(found: UUID | None) -> str | None:
    return NAMES.get(found) if found else None


def mail(text: str, subject: str = "", sender: str = "a@nowhere.example") -> rules.Mail:
    return rules.Mail(sender, None, subject, text)


def read(text: str, subject: str = "", sender: str = "a@nowhere.example") -> rules.Extraction:
    return rules.extract(mail(text, subject, sender), CLIENTS, PRODUCTS, COUNTIES)


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_a_title_order_email_is_read_into_the_expected_draft(name: str) -> None:
    parsed = parsing.parse((FIXTURES / f"{name}.eml").read_bytes())
    found = rules.extract(
        rules.Mail(parsed.from_address, parsed.from_name, parsed.subject, parsed.text),
        CLIENTS,
        PRODUCTS,
        COUNTIES,
    )
    assert {
        "client": named(found.client_id),
        "client_file_number": found.client_file_number,
        "product": named(found.product_id),
        "tier": found.tier,
        "property_street": found.property_street,
        "property_city": found.property_city,
        "property_state": found.property_state,
        "property_zip": found.property_zip,
        "county": named(found.county_id),
        "buyers": list(found.buyers),
        "sellers": list(found.sellers),
        "evidence": found.evidence,
        "missing": rules.missing({n: getattr(found, n) for n in rules.REQUIRED}),
    } == EXPECTED[name]


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_every_piece_of_evidence_is_a_line_of_the_message(name: str) -> None:
    parsed = parsing.parse((FIXTURES / f"{name}.eml").read_bytes())
    message = rules.Mail(parsed.from_address, parsed.from_name, parsed.subject, parsed.text)
    found = rules.extract(message, CLIENTS, PRODUCTS, COUNTIES)
    lines = set(rules.lines_of(message))
    for field, quoted in found.evidence.items():
        if field == "client_id":
            assert parsed.from_address in quoted
            continue
        assert all(part in lines for part in quoted.split(" / ")), (field, quoted)
        assert getattr(found, field)


def test_a_sender_matches_a_client_by_address_then_by_a_private_domain() -> None:
    assert named(read("", sender="orders@keystonesettlement.example").client_id) == ("KEY")
    assert named(
        read("", sender="New.Person@LibertyAbstract.example").client_id or UUID(int=0)
    ) == ("LIB")
    assert read("", sender="someone.else@gmail.com").client_id is None
    assert named(read("", sender="harbortitle@gmail.com").client_id) == "HAR"
    assert read("", sender="").client_id is None
    two = [
        *CLIENTS,
        rules.ClientFact(UUID(int=4), "LB2", "Liberty East", "east@libertyabstract.example"),
    ]
    assert rules.match_client(mail("", sender="x@libertyabstract.example"), two) is None


@pytest.mark.parametrize(
    ("line", "number"),
    [
        ("File No. 2026-00417", "2026-00417"),
        ("Order #A12345", "A12345"),
        ("Our file number: KS/2026/88", "KS/2026/88"),
        ("Client File: 77-1001.", "77-1001"),
        ("Reference - see below", None),
        ("Please file this order today", None),
        ("Order: Current Owner Search", None),
        ("escrow no 4410-22B", "4410-22B"),
    ],
)
def test_a_file_number_needs_a_label_and_a_digit(line: str, number: str | None) -> None:
    assert read(line).client_file_number == number


@pytest.mark.parametrize(
    ("line", "tier"),
    [
        ("This is a RUSH order", "rush"),
        ("Rushed please", "rush"),
        ("No rush on this file", "standard"),
        ("Not a rush", "standard"),
        ("Please expedite", "priority"),
        ("Urgent: priority handling and a rush fee apply", "rush"),
        ("Sent by Priority Mail", "standard"),
        ("Brush clearing was noted", "standard"),
    ],
)
def test_tier_words(line: str, tier: str) -> None:
    assert read(line).tier == tier


@pytest.mark.parametrize(
    ("text", "street", "city", "state", "zip_code"),
    [
        ("12 Elm St, Albany, NY 12207", "12 Elm St", "Albany", "NY", "12207"),
        ("12 Elm St\nAlbany NY 12207-1234", "12 Elm St", "Albany", "NY", "12207-1234"),
        (
            "Property: 7 W Main Street Apt 4, St. Louis, MO",
            "7 W Main Street Apt 4",
            "St. Louis",
            "MO",
            None,
        ),
        ("123 Fake Blvd, Springfield, ZZ 99999", "123 Fake Blvd", None, None, None),
        ("Call 215-555-0142 before 5", None, None, None, None),
        ("We closed 12 deals on Main Street last year", None, None, None, None),
        (
            "901 Old York Road\nState: PA\nCity: Jenkintown\nZip code: 19046",
            "901 Old York Road",
            "Jenkintown",
            "PA",
            "19046",
        ),
    ],
)
def test_a_us_address_is_read_from_one_line_two_lines_or_labels(
    text: str, street: str | None, city: str | None, state: str | None, zip_code: str | None
) -> None:
    found = read(text)
    assert (
        found.property_street,
        found.property_city,
        found.property_state,
        found.property_zip,
    ) == (street, city, state, zip_code)


def test_a_labelled_property_wins_over_an_office_address() -> None:
    found = read(
        "Liberty Abstract, 200 Lincoln Hwy, Fairless Hills, PA 19030\n"
        "Property: 14 Cedar Dr, Newtown, PA 18940\n"
    )
    assert (found.property_street, found.property_city) == ("14 Cedar Dr", "Newtown")
    assert found.evidence["property_street"] == "Property: 14 Cedar Dr, Newtown, PA 18940"


def test_a_county_is_matched_within_the_propertys_state_and_never_guessed() -> None:
    assert named(
        read("9 Pine Ct, Dayton, OH 45402\nMontgomery County").county_id or UUID(int=0)
    ) == ("OH/Montgomery")
    assert read("Montgomery County").county_id is None
    assert named(read("County of Bucks").county_id) == "PA/Bucks"
    assert read("Lancaster County").county_id is None
    assert read("12 Elm St, Albany, NY 12207\nBucks County").county_id is None


def test_a_product_is_read_by_name_or_exact_code_and_not_from_a_state_code() -> None:
    assert named(read("please run a full search").product_id) == "FS"
    assert named(read("Need a CO asap").product_id) == "CO"
    assert read("12 Elm St, Denver, CO 80202").product_id is None
    assert read("send it to the co-owner").product_id is None
    assert named(read("Full Search\nType: Update").product_id) == "UPD"


def test_names_are_split_and_a_quoted_reply_is_not_read() -> None:
    found = read("Borrowers: Ann Lee & Bo Lee; Cy Lee\n> Seller: Old Owner\n> File #: OLD-1")
    assert found.buyers == ("Ann Lee", "Bo Lee", "Cy Lee")
    assert (found.sellers, found.client_file_number) == ((), None)


def test_same_text_ignores_case_and_punctuation() -> None:
    assert rules.same_text("12 Elm St.", "12 elm st")
    assert not rules.same_text("", "")
    assert not rules.same_text("12 Elm St", "14 Elm St")
