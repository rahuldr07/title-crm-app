import json
from dataclasses import replace
from pathlib import Path
from typing import Any
from uuid import UUID

import pytest

from tests.intake.forms import gmail_forward
from titlecrm.modules.intake import parsing, rules

FIXTURES = Path(__file__).parent / "fixtures"
EXPECTED = json.loads((FIXTURES / "expected.json").read_text())
CLIENTS = [
    rules.ClientFact(
        UUID(int=1), "KEY", "Keystone Settlement Services", "orders@keystonesettlement.example"
    ),
    rules.ClientFact(UUID(int=2), "LIB", "Liberty Abstract", "desk@libertyabstract.example"),
    rules.ClientFact(UUID(int=3), "HAR", "Harbor Title", "harbortitle@gmail.com"),
    rules.ClientFact(UUID(int=5), "HW", "Hale & Whitlock LLP", "orders@halewhitlock.example"),
    rules.ClientFact(UUID(int=6), "BW", "Bluewater Title Agency", "desk@bluewatertitle.example"),
]
PRODUCTS = [
    rules.ProductFact(UUID(int=11), "CO", "Current Owner Search"),
    rules.ProductFact(UUID(int=12), "TO", "Two Owner Search"),
    rules.ProductFact(UUID(int=13), "FS", "Full Search"),
    rules.ProductFact(UUID(int=14), "UPD", "Update"),
]
ON_FORMS = [
    *PRODUCTS,
    rules.ProductFact(UUID(int=15), "TOS", "Two Owner"),
    rules.ProductFact(UUID(int=16), "COS", "Current Owner"),
]
COUNTIES = [
    rules.CountyFact(UUID(int=21), "PA", "Bucks"),
    rules.CountyFact(UUID(int=22), "PA", "Montgomery"),
    rules.CountyFact(UUID(int=23), "PA", "Philadelphia"),
    rules.CountyFact(UUID(int=24), "NJ", "Camden"),
    rules.CountyFact(UUID(int=25), "OH", "Montgomery"),
    rules.CountyFact(UUID(int=26), "NY", "Albany"),
    rules.CountyFact(UUID(int=27), "DE", "New Castle"),
    rules.CountyFact(UUID(int=28), "DE", "Kent"),
    rules.CountyFact(UUID(int=29), "PA", "Northampton"),
]
NAMES = (
    {str(c.id): c.code for c in CLIENTS}
    | {str(p.id): p.code for p in ON_FORMS}
    | {str(c.id): f"{c.state}/{c.name}" for c in COUNTIES}
)
HALE = (
    (
        "TITLE SEARCH ORDER",
        "Hale & Whitlock LLP (sample) · Wilmington, DE",
        "Our file no. HW-26-0981",
        "Search type ☒ Full Search (60 yr) ☐ Two Owner ☐ Current Owner",
        "Turnaround ☒ RUSH 24 hrs ☐ Standard",
        "Address 1204 Oak Lane, Wilmington, DE 19803",
        "County New Castle",
        "Parcel / Tax ID 07-032.20-118",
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
BLUEWATER = (
    (
        "ORDER FOR TITLE WORK",
        "File # BW-11852",
        "Product ☐ Full Search ☐ Two Owner ☒ Current Owner",
        "Needed by Wed 08/05",
        "Street 88 Marsh Creek Road, Dover, DE 19901",
        "County Kent",
        "Tax parcel (left blank)",
        "Seller Estate of Walter P. Nunn",
        "Buyer Priya Malhotra and Dev Malhotra",
        "Lender (left blank)",
        "Notes",
        "See email.",
    ),
)
DEED = (("DEED", "Tax Parcel No. ED-05-077.00-01-12.00", "Book / Page D-58 / 214"),)
KESSLER = (
    (
        "08/03/2026 05:48 FAX 610 555 0117 P.01/01",
        "KESSLER ABSTRACT CO. (SAMPLE)",
        "Ref no. KS-7741",
        "Type Two Owner [X] Full [ ]",
        "Premises 415 Quarry St, Easton, PA 18042",
        "County Northampton",
        "Parcel ID L9SE2A-14-07",
        "Owner Margaret O'Donnell",
        "Buyer",
        "Pls call if taxes are delinquent. K.",
    ),
)
REVISED = (
    (
        "TITLE SEARCH ORDER (REVISED)",
        "Search type ☒ Legal & Vesting ☐ Two Owner",
        "Turnaround ☐ RUSH ☒ Standard",
        "Address 12 Roast Meat Hill Rd, Killingworth, CT",
        "Parcel / Tax ID KILL-12-0045",
        "Buyer / Borrower Anita R. Desai-Kapoor",
    ),
)


def named(value: object) -> object:
    if isinstance(value, list):
        return value
    return NAMES.get(str(value), value) if value is not None else None


def mail(text: str, subject: str = "", sender: str = "a@nowhere.example") -> rules.Mail:
    return rules.Mail(sender, None, subject, text)


def email(found: rules.Mail, products: list[rules.ProductFact] = PRODUCTS) -> rules.Read:
    return rules.read_source(rules.email_source(found), found, CLIENTS, products, COUNTIES)


def read(text: str, subject: str = "", sender: str = "a@nowhere.example") -> dict[str, object]:
    return {name: f.value for name, f in email(mail(text, subject, sender)).fields.items()}


def source(
    document: str, pages: tuple[tuple[str, ...], ...], scanned: bool = False
) -> rules.Source:
    lines = [(text, number) for number, page in enumerate(pages, 1) for text in page]
    return rules.Source(
        document,
        "file",
        tuple(text for text, _ in lines),
        tuple(
            rules.Where(document, number, (0.1, 0.1 * at, 0.9, 0.1 * at + 0.05), None)
            for at, (_, number) in enumerate(lines)
        ),
        scanned,
    )


def form(*lines: str) -> dict[str, object]:
    found = rules.read_source(source("form", (lines,)), mail(""), CLIENTS, ON_FORMS, COUNTIES)
    return {name: f.value for name, f in found.fields.items()}


def merged(
    body: str,
    sender: str,
    files: dict[str, tuple[tuple[str, ...], ...]],
    scanned: frozenset[str] = frozenset(),
) -> rules.Merged:
    message = mail(body, sender=sender)
    reads = {
        name: rules.read_source(
            source(name, pages, name in scanned), message, CLIENTS, ON_FORMS, COUNTIES
        )
        for name, pages in files.items()
    }
    return rules.merge(email(message, ON_FORMS), reads, frozenset(), {})


def part(found: rules.Merged, name: str, key: str) -> Any:
    return found.readings[name][key]


def states(found: rules.Merged) -> dict[str, object]:
    return {name: reading["state"] for name, reading in found.readings.items()}


def message_of(name: str) -> rules.Mail:
    parsed = parsing.parse((FIXTURES / f"{name}.eml").read_bytes())
    return rules.Mail(parsed.from_address, parsed.from_name, parsed.subject, parsed.text)


def shown(name: str) -> dict[str, Any]:
    found = rules.merge(email(message_of(name)), {}, frozenset(), {})
    return {
        "values": {key: named(rules.plain(value)) for key, value in found.values.items()},
        "quotes": {
            key: reading["source"]["quote"]
            for key, reading in found.readings.items()
            if isinstance(reading["source"], dict)
        },
        "instructions": [item["text"] for item in found.instructions],
        "missing": [
            key for key, reading in found.readings.items() if reading["state"] == "missing"
        ],
    }


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_a_title_order_email_is_read_into_the_expected_draft(name: str) -> None:
    assert shown(name) == EXPECTED[name]


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_every_quote_is_a_line_of_the_message_where_it_points(name: str) -> None:
    message = message_of(name)
    body = message.text.split("\n")
    found = rules.merge(email(message), {}, frozenset(), {})
    for field, reading in found.readings.items():
        where = reading["source"]
        if not isinstance(where, dict):
            continue
        if field == "client_id":
            assert message.from_address in str(where["quote"])
            continue
        line = where["line"]
        quoted = str(where["quote"]).split(" / ")[0]
        assert (body[line].strip() if isinstance(line, int) else f"Subject: {message.subject}") == (
            quoted
        ), field


def test_hale_and_whitlock_form_is_read_and_agrees_with_its_email() -> None:
    found = merged(
        "Please find our order attached. This one is a rush.\n"
        "Instructions: Kindly copy closing@halewhitlock.example on the report.",
        "orders@halewhitlock.example",
        {"form": HALE},
    )
    assert found.form == "form"
    assert {key: named(rules.plain(value)) for key, value in found.values.items()} == {
        "client_id": "HW",
        "client_file_number": "HW-26-0981",
        "product_id": "FS",
        "tier": "rush",
        "property_street": "1204 Oak Lane",
        "property_city": "Wilmington",
        "property_state": "DE",
        "property_zip": "19803",
        "county_id": "DE/New Castle",
        "buyers": ["Anita Desai"],
        "sellers": ["Robert T. Hale", "Linda M. Hale"],
        "parcel_number": "07-032.20-118",
        "legal_description": "Lot 14, Block C, Oakmont Section 2, Plat Book 7, Page 112",
        "lender": "First Sample Bank",
    }
    assert set(states(found).values()) == {"read"}
    assert part(found, "tier", "source")["document"] == "form"
    assert part(found, "legal_description", "source")["page"] == 2
    assert found.former_names == ["Linda M. Brennan"]
    assert [(i["text"], i["only_in_email"]) for i in found.instructions] == [
        ("Include judgments and liens against both sellers.", False),
        ("Linda M. Hale formerly known as Linda M. Brennan. Search both names.", False),
        ("Kindly copy closing@halewhitlock.example on the report.", True),
    ]
    assert rules.ready(found.readings)


def test_bluewater_form_conflicts_with_its_email_and_the_deed_suggests_a_parcel() -> None:
    found = merged(
        "Please run a Two Owner search on the attached.\nPrior deed attached in case it helps.",
        "desk@bluewatertitle.example",
        {"form": BLUEWATER, "deed": DEED},
    )
    product = found.readings["product_id"]
    assert (product["state"], found.values["product_id"]) == ("conflict", None)
    assert [(named(o["value"]), o["from"]) for o in part(found, "product_id", "options")] == [
        ("COS", "form"),
        ("TO", "email"),
    ]
    parcel = found.readings["parcel_number"]
    assert (
        parcel["state"],
        [(o["value"], o["from"]) for o in part(found, "parcel_number", "options")],
    ) == (
        "missing",
        [("ED-05-077.00-01-12.00", "other")],
    )
    assert found.values["sellers"] == ("Estate of Walter P. Nunn",)
    assert found.values["buyers"] == ("Priya Malhotra", "Dev Malhotra")
    assert "lender" not in found.readings
    assert found.instructions == []
    assert not rules.ready(found.readings)


def test_a_scanned_fax_leaves_what_nobody_read_unreadable() -> None:
    found = merged(
        "Sent from our fax line. No message.",
        "fax@kessler.example",
        {"fax": ((),)},
        frozenset({"fax"}),
    )
    assert states(found) == dict.fromkeys(
        (
            "client_id",
            "product_id",
            "property_street",
            "property_city",
            "property_state",
            "parcel_number",
        ),
        "unreadable",
    )


def test_a_fax_with_a_text_layer_is_read_like_a_form() -> None:
    found = merged("", "a@nowhere.example", {"fax": KESSLER})
    values = {key: named(rules.plain(value)) for key, value in found.values.items()}
    assert {key: values[key] for key in ("client_file_number", "product_id", "parcel_number")} == {
        "client_file_number": "KS-7741",
        "product_id": "TOS",
        "parcel_number": "L9SE2A-14-07",
    }
    assert values["sellers"] == ["Margaret O'Donnell"]
    assert values["buyers"] == []
    assert values["county_id"] == "PA/Northampton"
    assert [i["text"] for i in found.instructions] == []


def test_the_revised_form_reads_the_new_buyer_and_no_tier() -> None:
    found = merged(
        "Revised form attached.\nThe buyer's name has changed, please update.",
        "orders@halewhitlock.example",
        {"form": REVISED},
    )
    assert found.values["buyers"] == ("Anita R. Desai-Kapoor",)
    assert "tier" not in found.readings
    assert (found.values["property_street"], found.values["property_state"]) == (
        "12 Roast Meat Hill Rd",
        "CT",
    )


def test_a_correction_is_kept_over_a_later_reading() -> None:
    message = mail("", sender="orders@halewhitlock.example")
    held: dict[str, dict[str, object]] = {
        "sellers": {"state": "typed", "source": None, "options": [], "by": "rules"}
    }
    reads = {"form": rules.read_source(source("form", HALE), message, CLIENTS, ON_FORMS, COUNTIES)}
    found = rules.merge(email(message), reads, frozenset({"sellers"}), held)
    assert "sellers" not in found.values
    assert found.readings["sellers"] == held["sellers"]


@pytest.mark.parametrize(
    ("line", "product"),
    [
        ("Search type ☒ Full Search ☐ Two Owner", "FS"),
        ("Search type ☐ Full Search ☒ Two Owner", "TOS"),
        ("Full Search ☐ Two Owner ☒", "TOS"),
        ("Full Search ☒ Two Owner ☐", "FS"),
        ("Product [ ] Full Search [X] Two Owner", "TOS"),
        ("Type Two Owner [X] Full [ ]", "TOS"),
    ],
)
def test_a_ticked_box_picks_the_option_beside_it(line: str, product: str) -> None:
    assert named(form(line)["product_id"]) == product


@pytest.mark.parametrize(
    ("line", "field", "value"),
    [
        ("Lender First State Bank", "lender", "First State Bank"),
        ("Mortgagee: Bluewater Home Loans", "lender", "Bluewater Home Loans"),
        ("Parcel ID 12 034 567", "parcel_number", "12 034 567"),
        ("APN: 0703-220-118 (verify)", "parcel_number", "0703-220-118"),
        ("PIN 07-032", "parcel_number", "07-032"),
        ("Seller Mary St. John", "sellers", ("Mary St. John",)),
        ("Buyer John A. Smith Jr.", "buyers", ("John A. Smith Jr",)),
        ("Owner / Seller Smith, John", "sellers", ("Smith, John",)),
        ("Seller Estate of Walter P. Nunn", "sellers", ("Estate of Walter P. Nunn",)),
    ],
)
def test_a_labelled_form_line_gives_its_value(line: str, field: str, value: object) -> None:
    assert form(line)[field] == value


@pytest.mark.parametrize(
    "lines",
    [
        ("Address 12 Pin Oak Dr, Dover, DE 19901",),
        ("Tax parcel (left blank)",),
        ("Parcel: none",),
        ("Lender (left blank)",),
        ("Buyer",),
    ],
)
def test_a_blank_or_look_alike_line_gives_nothing(lines: tuple[str, ...]) -> None:
    found = form(*lines)
    assert not {"parcel_number", "lender", "buyers"} & set(found)


def test_a_pointer_to_the_email_is_not_an_instruction() -> None:
    reads = rules.read_source(
        source(
            "form",
            (
                ("Notes", "See email."),
                ("Special instructions", "1. Pull taxes.", "2. Please see the email."),
            ),
        ),
        mail(""),
        CLIENTS,
        ON_FORMS,
        COUNTIES,
    )
    assert [item.text for item in reads.instructions] == ["Pull taxes."]


def test_an_instruction_claude_left_out_is_kept() -> None:
    def said(text: str, line: int) -> rules.Instruction:
        return rules.Instruction(text, rules.Where("form", 1, None, line), quote=text)

    form = rules.Read({}, (said("Search 60 years", 1), said("Include tax certs", 2)), (), True)
    claude = rules.Read({}, (said("Search 60 years.", 1),), ())
    found = rules.merge(rules.Read({}, (), ()), {"form": form}, frozenset(), {}, claude)
    assert [item["text"] for item in found.instructions] == [
        "Search 60 years.",
        "Include tax certs",
    ]
    assert found.instructions[1]["source"] == {
        "document": "form",
        "page": 1,
        "box": None,
        "line": 2,
        "quote": "Include tax certs",
    }


def test_the_same_names_in_another_order_are_not_a_conflict() -> None:
    found = merged("Seller: John Smith", "a@nowhere.example", {"form": (("Seller Smith, John",),)})
    assert found.readings["sellers"]["state"] == "read"
    other = merged("Seller: Jane Smith", "a@nowhere.example", {"form": (("Seller Smith, John",),)})
    assert other.readings["sellers"]["state"] == "conflict"


def test_a_sender_matches_a_client_by_address_then_by_a_private_domain() -> None:
    def client(sender: str, clients: list[rules.ClientFact] = CLIENTS) -> object:
        found = rules.read_source(
            rules.email_source(mail("", sender=sender)), mail("", sender=sender), clients, [], []
        )
        return named(found.fields["client_id"].value) if "client_id" in found.fields else None

    assert client("orders@keystonesettlement.example") == "KEY"
    assert client("New.Person@LibertyAbstract.example") == "LIB"
    assert client("someone.else@gmail.com") is None
    assert client("harbortitle@gmail.com") == "HAR"
    assert client("") is None
    two = [
        *CLIENTS,
        rules.ClientFact(UUID(int=4), "LB2", "Liberty East", "east@libertyabstract.example"),
    ]
    assert client("x@libertyabstract.example", two) is None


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
    assert read(line).get("client_file_number") == number


@pytest.mark.parametrize(
    ("line", "tier"),
    [
        ("This is a RUSH order", "rush"),
        ("Rushed please", "rush"),
        ("No rush on this file", None),
        ("Not a rush", None),
        ("Please expedite", "priority"),
        ("Urgent: priority handling and a rush fee apply", "rush"),
        ("Sent by Priority Mail", None),
        ("Brush clearing was noted", None),
    ],
)
def test_tier_words(line: str, tier: str | None) -> None:
    assert read(line).get("tier") == tier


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
    assert tuple(found.get(f"property_{name}") for name in ("street", "city", "state", "zip")) == (
        street,
        city,
        state,
        zip_code,
    )


def test_a_labelled_property_wins_over_an_office_address() -> None:
    found = email(
        mail(
            "Liberty Abstract, 200 Lincoln Hwy, Fairless Hills, PA 19030\n"
            "Property: 14 Cedar Dr, Newtown, PA 18940\n"
        )
    ).fields
    assert (found["property_street"].value, found["property_city"].value) == (
        "14 Cedar Dr",
        "Newtown",
    )
    assert found["property_street"].quote == "Property: 14 Cedar Dr, Newtown, PA 18940"
    assert found["property_street"].where.line == 1


def test_a_county_is_matched_within_the_propertys_state_and_never_guessed() -> None:
    assert named(read("9 Pine Ct, Dayton, OH 45402\nMontgomery County")["county_id"]) == (
        "OH/Montgomery"
    )
    assert "county_id" not in read("Montgomery County")
    assert named(read("County of Bucks")["county_id"]) == "PA/Bucks"
    assert "county_id" not in read("Lancaster County")
    assert "county_id" not in read("12 Elm St, Albany, NY 12207\nBucks County")


def test_a_product_is_read_by_name_or_exact_code_and_not_from_a_state_code() -> None:
    assert named(read("please run a full search")["product_id"]) == "FS"
    assert named(read("Need a CO asap")["product_id"]) == "CO"
    assert "product_id" not in read("12 Elm St, Denver, CO 80202")
    assert "product_id" not in read("send it to the co-owner")
    assert named(read("Full Search\nType: Update")["product_id"]) == "UPD"


def test_names_are_split_and_a_quoted_reply_is_not_read() -> None:
    found = read("Borrowers: Ann Lee & Bo Lee; Cy Lee\n> Seller: Old Owner\n> File #: OLD-1")
    assert found["buyers"] == ("Ann Lee", "Bo Lee", "Cy Lee")
    assert "sellers" not in found
    assert "client_file_number" not in found


def test_same_text_ignores_case_and_punctuation() -> None:
    assert rules.same_text("12 Elm St.", "12 elm st")
    assert not rules.same_text("", "")
    assert not rules.same_text("12 Elm St", "14 Elm St")


OUTLOOK = """Please process.

-----Original Message-----
From: Jo Park [mailto:jo@park.example]
Sent: Thursday, November 5, 2026 12:15 PM
To: Desk
Subject: Re: Order 5

File # AB-1234
Property: 5 Oak St, Dover, DE 19901
> quoted line
File # ZZ-9999
"""


def test_forward_blocks_and_their_senders() -> None:
    gmail = gmail_forward(
        ["Old Republic Order Desk OUTGOING ONLY <orders@keystonesettlement.example>"], "Inner"
    )
    [block] = rules.forwards(gmail.split("\n"))
    assert (block.address, block.name, block.subject) == (
        "orders@keystonesettlement.example",
        "Old Republic Order Desk OUTGOING ONLY",
        "Order 26-0412",
    )
    [found] = rules.forwards(OUTLOOK.split("\n"))
    assert (found.address, found.name, found.subject) == (
        "jo@park.example",
        "Jo Park",
        "Re: Order 5",
    )
    assert found.date == "Thursday, November 5, 2026 12:15 PM"
    assert rules.forwards(["________________________", "Just prose", ""]) == ()
    assert rules.forwards(["____________________", "Sent: today", "To: Desk", "", "Body"]) == ()
    assert rules.forwards(["---------- Forwarded message ---------", "Hello there", ""]) == ()
    chain = gmail_forward(
        ["<helpdesk@forwarder.example>", "Orders <orders@keystonesettlement.example>"], "Inner"
    )
    assert rules.senders(mail(chain, sender="pat@outer.example")) == (
        ("orders@keystonesettlement.example", "Orders"),
        ("helpdesk@forwarder.example", None),
        ("pat@outer.example", None),
    )
    assert rules.senders(mail("Plain", sender="pat@outer.example")) == (
        ("pat@outer.example", None),
    )


def test_the_innermost_body_is_read_first_and_a_forward_is_never_cut() -> None:
    found = mail(OUTLOOK, subject="Order", sender="pat@outer.example")
    assert read(OUTLOOK)["client_file_number"] == "AB-1234"
    chain = gmail_forward(
        ["Helpdesk <helpdesk@forwarder.example>", "Orders <orders@keystonesettlement.example>"],
        "File # KS-5555\nProduct: Two Owner Search\n> File # ZZ-1\nNot read",
    )
    source = rules.email_source(mail(chain, subject="Fwd: Order"))
    assert source.lines[:3] == (
        "Subject: Fwd: Order",
        "File # KS-5555",
        "Product: Two Owner Search",
    )
    assert "File # ZZ-1" not in source.lines
    assert "Not read" not in source.lines
    assert not any(line.startswith(("From:", "Date:", "To:")) for line in source.lines)
    for text in (OUTLOOK, chain):
        stored = text.split("\n")
        made = rules.email_source(mail(text, subject="Order"))
        for line, where in zip(made.lines, made.wheres, strict=True):
            if where.line is not None:
                assert stored[where.line].strip() == line
    assert rules.email_source(found).lines[1] == "File # AB-1234"


def test_finders_try_aliases_first() -> None:
    assert rules.said_product(["File: 1", "Product:  Two Owner. ", "Full Search"], [2]) == [
        ("Two Owner", 1),
        ("Full Search", 2),
    ]
    assert rules.said_product(["Type: ", "Full Search"], [1]) == [("Full Search", 1)]
    two_owner, full = UUID(int=12), UUID(int=13)
    learned = {"two owner": rules.Alias(UUID(int=50), full, None)}
    taught = rules.Aliases({}, learned, {})
    assert rules.find_product(["Product: Two Owner Search"], PRODUCTS, (), taught) == (
        PRODUCTS[1].id,
        0,
    )
    assert rules.find_product(["Product: Two  OWNER"], ON_FORMS, (), taught) == (full, 0)
    assert rules.find_product(["Full Search", "Two Owner"], ON_FORMS, [1], taught) == (full, 1)
    assert rules.find_product(["Product: Two Owner"], ON_FORMS) == (UUID(int=15), 0)
    assert two_owner == PRODUCTS[1].id

    key, lib = UUID(int=1), UUID(int=2)
    chain = gmail_forward(
        ["Desk <desk@libertyabstract.example>", "Orders <orders@oldrep.example>"], "x"
    )
    forwarded = mail(chain, sender="pat@outer.example")
    plain = rules.match_client(forwarded, CLIENTS)
    assert plain is not None
    assert (plain.id, plain.via) == (lib, "forward")
    inner = rules.Aliases({"orders@oldrep.example": rules.Alias(UUID(int=51), key, None)}, {}, {})
    found = rules.match_client(forwarded, CLIENTS, inner)
    assert found is not None
    assert (found.id, found.via, found.alias) == (key, "forward", UUID(int=51))
    over_billing = rules.Aliases(
        {"desk@libertyabstract.example": rules.Alias(UUID(int=51), key, None)}, {}, {}
    )
    found = rules.match_client(
        mail("x", sender="Desk@LibertyAbstract.example"), CLIENTS, over_billing
    )
    assert found is not None
    assert (found.id, found.via, found.alias) == (lib, "sender", None)
    found = rules.match_client(forwarded, CLIENTS, over_billing)
    assert found is not None
    assert (found.id, found.alias) == (lib, None)
    outer = rules.Aliases({"pat@outer.example": rules.Alias(UUID(int=51), key, None)}, {}, {})
    found = rules.match_client(forwarded, CLIENTS, outer)
    assert found is not None
    assert (found.id, found.via) == (lib, "forward")
    found = rules.match_client(mail("x", sender="pat@outer.example"), CLIENTS, outer)
    assert found is not None
    assert (found.id, found.via) == (key, "sender")

    bucks = rules.Alias(UUID(int=52), UUID(int=21), None)
    held = rules.Aliases({}, {}, {"bucks co": bucks})
    lines = ["County: Bucks Co"]
    assert rules.find_county(lines, COUNTIES, "PA", [], held) == (UUID(int=21), 0)
    assert rules.find_county(lines, COUNTIES, None, [], held) == (UUID(int=21), 0)
    assert rules.find_county(lines, COUNTIES, "NJ", [], held) is None
    assert rules.find_county(lines, COUNTIES, "NJ", [], rules.NO_ALIASES) is None


def test_aliases_drop_inactive_targets_and_overlay_the_clients_own() -> None:
    key, lib, lost = UUID(int=1), UUID(int=2), UUID(int=99)
    learned = [
        rules.Learned(UUID(int=61), "product", None, "two owner", UUID(int=12), None),
        rules.Learned(UUID(int=62), "product", key, "two owner", UUID(int=13), None),
        rules.Learned(UUID(int=63), "product", lib, "lib only", UUID(int=14), None),
        rules.Learned(UUID(int=64), "product", None, "gone", lost, None),
        rules.Learned(UUID(int=65), "county", None, "bucks co", UUID(int=21), None),
        rules.Learned(UUID(int=66), "county", None, "nowhere", lost, None),
        rules.Learned(UUID(int=67), "client_address", None, "a@old.example", key, None),
        rules.Learned(UUID(int=68), "client_address", None, "b@old.example", lost, None),
    ]

    def made(sender: str, client: UUID | None = None) -> rules.Aliases:
        return rules.aliases(learned, mail("x", sender=sender), CLIENTS, PRODUCTS, COUNTIES, client)

    own = made("orders@keystonesettlement.example")
    assert {t: a.target for t, a in own.products.items()} == {"two owner": UUID(int=13)}
    assert set(own.counties) == {"bucks co"}
    assert set(own.addresses) == {"a@old.example"}
    other = made("desk@libertyabstract.example")
    assert {t: a.target for t, a in other.products.items()} == {
        "two owner": UUID(int=12),
        "lib only": UUID(int=14),
    }
    unknown = made("nobody@elsewhere.example")
    assert {t: a.target for t, a in unknown.products.items()} == {"two owner": UUID(int=12)}
    chosen = made("nobody@elsewhere.example", lib)
    assert set(chosen.products) == {"two owner", "lib only"}


CLEAN = rules.Judged(
    kind="new_order",
    values={
        "client_id": "c",
        "product_id": "p",
        "county_id": "k",
        "property_street": "12 Elm St",
        "property_city": "Dover",
        "property_state": "DE",
    },
    readings={},
    alike=False,
    claude="agreed",
    trusted=True,
    touched=False,
    forwarded=False,
    alias_unverified=False,
    not_in_latest_reading=False,
)


def judged(**held: Any) -> rules.Judged:
    return replace(CLEAN, **held)


def test_verdict_lists_its_reasons_in_order() -> None:
    assert rules.verdict(judged()) == []
    alone = {
        "kind": {"kind": "question"},
        "client": {"values": {**CLEAN.values, "client_id": None}},
        "product": {"values": {**CLEAN.values, "product_id": None}},
        "county": {"values": {**CLEAN.values, "county_id": None}},
        "address": {"values": {**CLEAN.values, "property_city": None}},
        "to_check": {"readings": {"parcel_number": {"state": "missing"}}},
        "duplicate": {"alike": True},
        "claude": dict.fromkeys(("claude",)),
        "claude_disagreed": {"claude": "disagreed"},
        "several": {"claude": "several"},
        "dmarc": {"trusted": False},
        "forwarded": {"forwarded": True},
        "alias_unverified": {"alias_unverified": True},
        "not_in_latest_reading": {"not_in_latest_reading": True},
        "touched": {"touched": True},
    }
    assert list(alone) == list(rules.REASONS)
    for reason, held in alone.items():
        assert rules.verdict(judged(**held)) == [reason]
    everything: dict[str, Any] = {}
    for held in alone.values():
        everything.update(held)
    everything["values"] = dict.fromkeys(CLEAN.values)
    everything["claude"] = None
    assert rules.verdict(judged(**everything)) == [
        name for name in rules.REASONS if name not in ("claude_disagreed", "several")
    ]
