from dataclasses import dataclass
from datetime import UTC, date, datetime


@dataclass(frozen=True, slots=True)
class Person:
    key: str
    name: str
    departments: tuple[str, ...]
    role: str
    email: str
    shift: str
    joined: date
    ctc: int
    target: int


@dataclass(frozen=True, slots=True)
class ShiftSpec:
    key: str
    name: str
    starts: str
    minutes: int


@dataclass(frozen=True, slots=True)
class HolidaySpec:
    day: date
    name: str


@dataclass(frozen=True, slots=True)
class SiteSpec:
    name: str
    latitude: float
    longitude: float
    radius: int


@dataclass(frozen=True, slots=True)
class LinkSpec:
    kind: str
    url: str
    health: str
    error: str | None
    since: datetime | None


@dataclass(frozen=True, slots=True)
class CountySpec:
    name: str
    state: str
    index_year: int | None
    links: tuple[LinkSpec, ...]


@dataclass(frozen=True, slots=True)
class ClientSpec:
    code: str
    name: str
    terms_days: int
    every_order: bool


@dataclass(frozen=True, slots=True)
class ProductSpec:
    code: str
    name: str
    fee: str
    hours: int


@dataclass(frozen=True, slots=True)
class PromiseSpec:
    client: str
    product: str
    hours: int


@dataclass(frozen=True, slots=True)
class SplitSpec:
    product: str
    shares: tuple[int, int, int, int, int]


@dataclass(frozen=True, slots=True)
class OrderSpec:
    file_number: str
    client: str
    product: str
    status: str
    state: str
    county: str
    street: str
    city: str
    search: str | None
    search_qc: str | None
    typing: str | None
    typing_qc: str | None
    doc_req: str | None
    rts: str | None
    received: datetime


@dataclass(frozen=True, slots=True)
class ContactSpec:
    name: str | None
    role: str
    email: str | None
    phone: str | None
    main: bool


@dataclass(frozen=True, slots=True)
class NoteSpec:
    at: datetime
    text: str


@dataclass(frozen=True, slots=True)
class LeadSpec:
    key: str
    company: str
    location: str | None
    status: str
    flagged: bool
    contacts: tuple[ContactSpec, ...]
    notes: tuple[NoteSpec, ...]


@dataclass(frozen=True, slots=True)
class InvoiceFigure:
    client: str
    month_index: int
    status: str
    amount: str
    paid: str
    orders: int


DESIGN_NOW = datetime(2026, 8, 3, 17, 30, tzinfo=UTC)

DESIGN_CURRENT_MONTH_INDEX = 5

ADMIN_KEY = "hw"

STAFF = (
    Person(
        "us",
        "Uma Sankar",
        ("Search",),
        "staff",
        "uma.sankar@keystoneabstract.com",
        "us",
        date(2024, 11, 12),
        340000,
        19,
    ),
    Person(
        "sm",
        "Sathya Moorthy",
        ("Search",),
        "staff",
        "sathya.moorthy@keystoneabstract.com",
        "us",
        date(2020, 8, 20),
        314000,
        20,
    ),
    Person(
        "dn",
        "Devendra N",
        ("Search",),
        "staff",
        "devendra.n@keystoneabstract.com",
        "us",
        date(2024, 4, 9),
        323000,
        18,
    ),
    Person(
        "ap",
        "Asha P",
        ("Search",),
        "staff",
        "asha.p@keystoneabstract.com",
        "us",
        date(2023, 8, 7),
        320000,
        17,
    ),
    Person(
        "rm",
        "Rajesh M",
        ("Search",),
        "staff",
        "rajesh.m@keystoneabstract.com",
        "us",
        date(2021, 2, 10),
        310000,
        15,
    ),
    Person(
        "kv",
        "Kavitha V",
        ("Search",),
        "staff",
        "kavitha.v@keystoneabstract.com",
        "us",
        date(2025, 4, 24),
        317000,
        18,
    ),
    Person(
        "sr",
        "Suresh R",
        ("Search",),
        "staff",
        "suresh.r@keystoneabstract.com",
        "us",
        date(2025, 9, 20),
        330000,
        15,
    ),
    Person(
        "pd",
        "Prasad M D",
        ("Search",),
        "staff",
        "prasad.m.d@keystoneabstract.com",
        "us",
        date(2020, 11, 17),
        330000,
        14,
    ),
    Person(
        "jr",
        "JP Ramesh",
        ("Search QC",),
        "staff",
        "jp.ramesh@keystoneabstract.com",
        "day",
        date(2022, 9, 13),
        518000,
        25,
    ),
    Person(
        "sn",
        "Satheesh N",
        ("Search QC",),
        "staff",
        "satheesh.n@keystoneabstract.com",
        "day",
        date(2021, 8, 20),
        461000,
        24,
    ),
    Person(
        "ma",
        "Mamatha A",
        ("Search QC",),
        "staff",
        "mamatha.a@keystoneabstract.com",
        "day",
        date(2020, 2, 14),
        451000,
        23,
    ),
    Person(
        "kb",
        "Keerthi B",
        ("Search QC",),
        "staff",
        "keerthi.b@keystoneabstract.com",
        "day",
        date(2023, 1, 22),
        446000,
        22,
    ),
    Person(
        "ln",
        "Lalitha N",
        ("Search QC",),
        "staff",
        "lalitha.n@keystoneabstract.com",
        "day",
        date(2022, 9, 5),
        509000,
        20,
    ),
    Person(
        "sk",
        "Ashok S",
        ("Typing", "Typing QC"),
        "lead",
        "ashok.s@keystoneabstract.com",
        "day",
        date(2020, 8, 20),
        725000,
        18,
    ),
    Person(
        "pn",
        "Pavan Kumar",
        ("Typing",),
        "staff",
        "pavan.kumar@keystoneabstract.com",
        "day",
        date(2024, 12, 18),
        279000,
        16,
    ),
    Person(
        "dk",
        "Dilli Kumari",
        ("Typing",),
        "staff",
        "dilli.kumari@keystoneabstract.com",
        "day",
        date(2021, 3, 8),
        285000,
        22,
    ),
    Person(
        "dp",
        "Dilli Prasad",
        ("Typing",),
        "staff",
        "dilli.prasad@keystoneabstract.com",
        "day",
        date(2020, 4, 9),
        300000,
        15,
    ),
    Person(
        "hs",
        "Harika S",
        ("Typing",),
        "staff",
        "harika.s@keystoneabstract.com",
        "day",
        date(2025, 7, 21),
        321000,
        16,
    ),
    Person(
        "bn",
        "Bhavani N",
        ("Typing",),
        "staff",
        "bhavani.n@keystoneabstract.com",
        "day",
        date(2020, 2, 17),
        288000,
        15,
    ),
    Person(
        "jb",
        "Jyotheesh B",
        ("Typing",),
        "staff",
        "jyotheesh.b@keystoneabstract.com",
        "day",
        date(2024, 6, 12),
        276000,
        14,
    ),
    Person(
        "md",
        "Damodaran M",
        ("Typing QC",),
        "staff",
        "damodaran.m@keystoneabstract.com",
        "day",
        date(2023, 3, 15),
        441000,
        34,
    ),
    Person(
        "ur",
        "Uma Reddy",
        ("Typing QC",),
        "staff",
        "uma.reddy@keystoneabstract.com",
        "day",
        date(2023, 10, 12),
        464000,
        35,
    ),
    Person(
        "sv",
        "Sirisha V",
        ("Typing QC",),
        "staff",
        "sirisha.v@keystoneabstract.com",
        "day",
        date(2023, 10, 20),
        473000,
        32,
    ),
    Person(
        "gk",
        "Gowthami K",
        ("RTS",),
        "staff",
        "gowthami.k@keystoneabstract.com",
        "early",
        date(2024, 11, 11),
        279000,
        37,
    ),
    Person(
        "nb",
        "Neil Barrow",
        ("RTS",),
        "staff",
        "neil.barrow@keystoneabstract.com",
        "early",
        date(2020, 9, 25),
        274000,
        39,
    ),
    Person(
        "tr",
        "Tara R",
        ("RTS",),
        "staff",
        "tara.r@keystoneabstract.com",
        "early",
        date(2024, 4, 2),
        288000,
        35,
    ),
    Person(
        "vs",
        "Vikki Sankar",
        ("Doc Req",),
        "staff",
        "vikki.sankar@keystoneabstract.com",
        "day",
        date(2023, 5, 22),
        354000,
        18,
    ),
    Person(
        "hw",
        "Harry Whitfield",
        (),
        "admin",
        "harry.whitfield@keystoneabstract.com",
        "day",
        date(2021, 8, 22),
        1363000,
        0,
    ),
)

SHIFTS = (
    ShiftSpec("day", "India day", "09:30", 540),
    ShiftSpec("us", "US shift", "15:30", 540),
    ShiftSpec("early", "Early", "06:30", 540),
)

HOLIDAYS = (
    HolidaySpec(date(2026, 1, 26), "Republic Day"),
    HolidaySpec(date(2026, 3, 4), "Holi"),
    HolidaySpec(date(2026, 4, 14), "Ambedkar Jayanti"),
    HolidaySpec(date(2026, 5, 1), "May Day"),
    HolidaySpec(date(2026, 8, 15), "Independence Day"),
    HolidaySpec(date(2026, 10, 2), "Gandhi Jayanti"),
    HolidaySpec(date(2026, 11, 19), "Deepavali"),
    HolidaySpec(date(2026, 11, 20), "Deepavali — second day"),
    HolidaySpec(date(2026, 12, 25), "Christmas"),
)

SITES = (
    SiteSpec("Bengaluru office", 12.9279, 77.6271, 250),
    SiteSpec("Hyderabad desk", 17.4435, 78.3772, 250),
)

COUNTIES = (
    CountySpec(
        "Cambria",
        "PA",
        1994,
        (
            LinkSpec("recorder", "cambriacountypa-web.tylerhost.net/web/search", "ok", None, None),
            LinkSpec("assessor", "cambriapa.maps.arcgis.com/apps/webappviewer", "ok", None, None),
            LinkSpec("judgment", "ujsportal.pacourts.us/CaseSearch", "ok", None, None),
            LinkSpec("tax", "", "none", None, None),
        ),
    ),
    CountySpec(
        "Luzerne",
        "PA",
        1990,
        (
            LinkSpec("recorder", "luzernecounty.landrecords.net/search", "ok", None, None),
            LinkSpec("assessor", "luzernecounty.org/assessment", "ok", None, None),
            LinkSpec("judgment", "ujsportal.pacourts.us/CaseSearch", "ok", None, None),
            LinkSpec("tax", "luzernecounty.org/taxclaim", "ok", None, None),
        ),
    ),
    CountySpec(
        "Allegheny",
        "PA",
        1994,
        (
            LinkSpec(
                "recorder",
                "alleghenycounty.us/RealEstate/Search",
                "broken",
                "404, page no longer exists",
                datetime(2026, 7, 29, 17, 30, tzinfo=UTC),
            ),
            LinkSpec("assessor", "alleghenycounty.us/assessment", "ok", None, None),
            LinkSpec("judgment", "ujsportal.pacourts.us/CaseSearch", "ok", None, None),
            LinkSpec(
                "tax",
                "alleghenycounty.us/taxes",
                "slow",
                "Took 14s to respond",
                datetime(2026, 8, 1, 17, 30, tzinfo=UTC),
            ),
        ),
    ),
    CountySpec(
        "McIntosh",
        "GA",
        None,
        (
            LinkSpec("recorder", "", "none", None, None),
            LinkSpec("assessor", "qpublic.net/ga/mcintosh", "ok", None, None),
            LinkSpec("judgment", "gasuperiorcourt.us/search", "ok", None, None),
            LinkSpec("tax", "mcintoshcountytax.com", "ok", None, None),
        ),
    ),
    CountySpec(
        "Fulton",
        "GA",
        1999,
        (
            LinkSpec("recorder", "search.gsccca.org/RealEstate", "ok", None, None),
            LinkSpec(
                "assessor",
                "fultonassessor.org",
                "moved",
                "Redirects to fultoncountyga.gov/assessor",
                datetime(2026, 8, 1, 17, 30, tzinfo=UTC),
            ),
            LinkSpec("judgment", "search.gsccca.org/Lien", "ok", None, None),
            LinkSpec("tax", "fultoncountytaxes.org", "ok", None, None),
        ),
    ),
    CountySpec(
        "Boyd",
        "KY",
        1994,
        (
            LinkSpec("recorder", "boydcountyclerk.com/records", "ok", None, None),
            LinkSpec("assessor", "qpublic.net/ky/boyd", "ok", None, None),
            LinkSpec("judgment", "kcoj.kycourts.net/CourtRecords", "ok", None, None),
            LinkSpec("tax", "boydcountysheriff.com/taxes", "ok", None, None),
        ),
    ),
    CountySpec(
        "Shelby",
        "TN",
        1988,
        (
            LinkSpec("recorder", "register.shelby.tn.us/search", "ok", None, None),
            LinkSpec("assessor", "assessormelvinburgess.com", "ok", None, None),
            LinkSpec(
                "judgment",
                "gs.shelbycountytn.gov/caseSearch",
                "auth",
                "Now asks for a login",
                datetime(2026, 7, 26, 17, 30, tzinfo=UTC),
            ),
            LinkSpec("tax", "shelbycountytrustee.com", "ok", None, None),
        ),
    ),
    CountySpec(
        "Williamson",
        "TN",
        1996,
        (
            LinkSpec("recorder", "williamsoncounty-tn.gov/register", "ok", None, None),
            LinkSpec("assessor", "williamsonpropertyassessor.com", "ok", None, None),
            LinkSpec("judgment", "tncourts.gov/search", "ok", None, None),
            LinkSpec("tax", "williamsonpropertytax.com", "ok", None, None),
        ),
    ),
    CountySpec(
        "West Haven",
        "CT",
        1997,
        (
            LinkSpec("recorder", "westhaven-ct.gov/townclerk", "ok", None, None),
            LinkSpec("assessor", "westhaven-ct.gov/assessor", "ok", None, None),
            LinkSpec("judgment", "civilinquiry.jud.ct.gov", "ok", None, None),
            LinkSpec("tax", "westhaven-ct.gov/taxcollector", "unchecked", None, None),
        ),
    ),
    CountySpec(
        "Killingworth",
        "CT",
        2001,
        (
            LinkSpec("recorder", "killingworthct.com/townclerk", "ok", None, None),
            LinkSpec(
                "assessor",
                "killingworthct.com/assessor",
                "broken",
                "Connection timed out",
                datetime(2026, 7, 23, 17, 30, tzinfo=UTC),
            ),
            LinkSpec("judgment", "civilinquiry.jud.ct.gov", "ok", None, None),
            LinkSpec("tax", "killingworthct.com/taxcollector", "ok", None, None),
        ),
    ),
    CountySpec(
        "Palmer",
        "AK",
        None,
        (
            LinkSpec("recorder", "", "none", None, None),
            LinkSpec("assessor", "matsugov.us/assessments", "ok", None, None),
            LinkSpec("judgment", "courtrecords.alaska.gov", "ok", None, None),
            LinkSpec("tax", "", "none", None, None),
        ),
    ),
)

CLIENTS = (
    ClientSpec("MGR", "MGR", 30, False),
    ClientSpec("CSS", "CSS", 30, False),
    ClientSpec("NJ", "NJ", 30, False),
    ClientSpec("MJ", "Morris James", 15, False),
    ClientSpec("NTC", "NTC", 30, True),
)

CLIENT_CODE = {"MGR": "MGR", "CSS": "CSS", "NJ": "NJ", "Morris James": "MJ", "NTC": "NTC"}

PRODUCTS = (
    ProductSpec("COS", "Current Owner Search", "21.00", 24),
    ProductSpec("TOS", "Two Owner Search", "29.00", 24),
    ProductSpec("UPDATE", "Update / bring-down", "18.00", 24),
    ProductSpec("PRLP", "Legal & Vesting", "29.00", 24),
    ProductSpec("LIEN", "Lien Search", "23.00", 24),
    ProductSpec("10Y", "10 year search", "24.00", 24),
    ProductSpec("20Y", "20 year search", "30.00", 24),
    ProductSpec("30Y", "30 year search", "34.00", 48),
    ProductSpec("40Y", "40 year search", "40.00", 48),
    ProductSpec("FSPLUS", "Full search plus", "48.00", 48),
)

PROMISES = (
    PromiseSpec("", "30Y", 48),
    PromiseSpec("", "40Y", 48),
    PromiseSpec("", "FSPLUS", 48),
    PromiseSpec("MGR", "LIEN", 24),
    PromiseSpec("MGR", "PRLP", 24),
    PromiseSpec("MGR", "UPDATE", 24),
    PromiseSpec("CSS", "PRLP", 24),
    PromiseSpec("CSS", "TOS", 24),
    PromiseSpec("CSS", "COS", 48),
    PromiseSpec("NJ", "COS", 24),
)

BASE_SHARES = (5000, 1100, 2500, 1000, 400)

SPLITS = (
    SplitSpec("40Y", (6200, 1000, 1800, 700, 300)),
    SplitSpec("FSPLUS", (6000, 1000, 2000, 700, 300)),
)

ORDERS = (
    OrderSpec(
        "4192254-2",
        "MGR",
        "LIEN",
        "search",
        "PA",
        "Cambria",
        "118 Sara Ln",
        "Johnstown",
        None,
        None,
        None,
        None,
        None,
        None,
        datetime(2026, 8, 2, 11, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192033-2",
        "MGR",
        "LIEN",
        "search_qc",
        "PA",
        "Luzerne",
        "42 Ridge Rd",
        "Wilkes-Barre",
        "us",
        "jr",
        "sk",
        None,
        None,
        None,
        datetime(2026, 8, 2, 15, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192337-1",
        "MGR",
        "PRLP",
        "search",
        "CT",
        "West Haven",
        "88 Elm St",
        "West Haven",
        "vs",
        "sn",
        "pn",
        None,
        None,
        None,
        datetime(2026, 8, 2, 19, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192345-1",
        "MGR",
        "PRLP",
        "typing",
        "CT",
        "Killingworth",
        "12 Roast Meat Hill Rd",
        "Killingworth",
        "vs",
        "sn",
        "sk",
        None,
        None,
        None,
        datetime(2026, 8, 2, 22, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192361-1",
        "CSS",
        "PRLP",
        "doc_req",
        "AK",
        "Palmer",
        "2201 Bogard Rd",
        "Wasilla",
        "sm",
        "jr",
        "pn",
        None,
        "vs",
        None,
        datetime(2026, 8, 3, 2, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192321-1",
        "CSS",
        "TOS",
        "typing_qc",
        "TN",
        "Williamson",
        "1194 Faxon Ave",
        "Franklin",
        "us",
        "jr",
        "dk",
        "md",
        None,
        None,
        datetime(2026, 8, 3, 7, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192401-1",
        "NJ",
        "COS",
        "wip",
        "GA",
        "McIntosh",
        "2099 Susie Baker Rd NE",
        "McIntosh",
        "dn",
        None,
        None,
        None,
        None,
        None,
        datetime(2026, 8, 3, 14, 30, tzinfo=UTC),
    ),
    OrderSpec(
        "4192410-1",
        "MGR",
        "UPDATE",
        "sent",
        "KY",
        "Boyd",
        "307 Honchell Hill Rd",
        "Boyd",
        "us",
        "sn",
        "dk",
        "md",
        None,
        "gk",
        datetime(2026, 8, 1, 1, 30, tzinfo=UTC),
    ),
)

LEADS = (
    LeadSpec(
        "l1",
        "Vanderbilt American Title",
        "Houston, TX",
        "contacted",
        True,
        (
            ContactSpec(
                "Dana Sterling", "Orders desk", "orders@vandytitle.com", "281.895.1100", True
            ),
            ContactSpec(
                "Marcus Vane", "Operations manager", "mvane@vandytitle.com", "281.895.1104", False
            ),
        ),
        (
            NoteSpec(
                datetime(2026, 4, 28, 17, 30, tzinfo=UTC),
                ("Sent intro email with our TX county list and a sample two-owner report."),
            ),
            NoteSpec(
                datetime(2026, 5, 5, 17, 30, tzinfo=UTC),
                (
                    "Dana replied, they use two vendors in TX and are unhappy with "
                    "turnaround on the Gulf counties. Asked what we quote for Harris and "
                    "Galveston."
                ),
            ),
            NoteSpec(
                datetime(2026, 5, 7, 17, 30, tzinfo=UTC),
                (
                    "Quoted COS $21 / TOS $29, 24h including weekends. Said she would take "
                    "it to Marcus."
                ),
            ),
        ),
    ),
    LeadSpec(
        "l2",
        "Maverick Title of Texas",
        "Dallas, TX",
        "interested",
        True,
        (ContactSpec("Sandra Voss", "Owner", "DST@mavsign.com", "(877) 708-4383", True),),
        (
            NoteSpec(datetime(2026, 4, 28, 17, 30, tzinfo=UTC), "Cold email, no reply."),
            NoteSpec(
                datetime(2026, 6, 23, 17, 30, tzinfo=UTC),
                (
                    "Called. Sandra runs it herself, about 40 searches a month, all DFW. "
                    "Currently in-house but losing a searcher next month."
                ),
            ),
            NoteSpec(
                datetime(2026, 6, 28, 17, 30, tzinfo=UTC),
                (
                    "Sent a sample report and the DFW coverage sheet. She said to check "
                    "back once her searcher leaves."
                ),
            ),
        ),
    ),
    LeadSpec(
        "l3",
        "Barrett Chase LLP",
        "Philadelphia, PA",
        "contacted",
        False,
        (
            ContactSpec(
                "Heather Spitz", "Client relations", "hspitz@bc-lawfirm.com", "855-204-0203", True
            ),
            ContactSpec("Alan Chase", "Partner", "achase@bc-lawfirm.com", "855-204-0207", False),
            ContactSpec(
                "Ruth Ibarra",
                "Paralegal — places the orders",
                "ribarra@bc-lawfirm.com",
                "855-204-0219",
                False,
            ),
        ),
        (
            NoteSpec(
                datetime(2026, 7, 16, 17, 30, tzinfo=UTC),
                (
                    "Heather made contact through the website. Firm does residential "
                    "closings across south-east PA."
                ),
            ),
            NoteSpec(
                datetime(2026, 7, 18, 17, 30, tzinfo=UTC),
                (
                    "Call with Heather and Ruth. Ruth places the orders, Alan signs. Around "
                    "25 a month, mostly current-owner."
                ),
            ),
            NoteSpec(
                datetime(2026, 7, 23, 17, 30, tzinfo=UTC),
                (
                    "Sent sample plus Allegheny and Montgomery coverage. Ruth asked whether "
                    "we can match their existing format, said yes, we learn it from three "
                    "samples."
                ),
            ),
        ),
    ),
    LeadSpec(
        "l4",
        "FNTI",
        None,
        "new",
        False,
        (ContactSpec(None, "Vendor team inbox", "vendorteam@fnti.com", None, True),),
        (
            NoteSpec(
                datetime(2026, 7, 16, 17, 30, tzinfo=UTC),
                "Cold email sent to the vendor team address. Nothing back yet.",
            ),
        ),
    ),
    LeadSpec(
        "l5",
        "Ridgeline Title Services",
        "Boise, ID",
        "not_now",
        False,
        (
            ContactSpec(
                "Owen Pratt",
                "Managing partner",
                "opratt@ridgelinetitle.com",
                "(208) 555-0142",
                True,
            ),
        ),
        (
            NoteSpec(datetime(2026, 6, 1, 17, 30, tzinfo=UTC), "Referred by a Keystone contact."),
            NoteSpec(
                datetime(2026, 6, 6, 17, 30, tzinfo=UTC),
                ("Owen is locked into a contract until March. Asked to be picked up again in Q1."),
            ),
        ),
    ),
    LeadSpec(
        "l6",
        "Cascade Abstract Co",
        "Portland, OR",
        "lost",
        False,
        (
            ContactSpec(
                "Priya Raman", "Operations", "praman@cascadeabstract.com", "(503) 555-0188", True
            ),
        ),
        (
            NoteSpec(
                datetime(2026, 5, 21, 17, 30, tzinfo=UTC),
                "Good first call, 60 a month across OR and WA.",
            ),
            NoteSpec(
                datetime(2026, 6, 12, 17, 30, tzinfo=UTC),
                (
                    "Lost. Went with an incumbent who dropped their price. Priya said to "
                    "try again at renewal in about a year."
                ),
            ),
        ),
    ),
)

INVOICE_FIGURES = (
    InvoiceFigure("MGR", 0, "paid", "13945.90", "13945.90", 201),
    InvoiceFigure("MGR", 1, "paid", "15938.17", "15938.17", 230),
    InvoiceFigure("MGR", 2, "paid", "14942.04", "14942.04", 215),
    InvoiceFigure("MGR", 3, "paid", "18926.58", "18926.58", 273),
    InvoiceFigure("MGR", 4, "part", "21914.99", "9629.90", 316),
    InvoiceFigure("MGR", 5, "open", "13945.90", "0.00", 201),
    InvoiceFigure("CSS", 0, "paid", "3059.28", "3059.28", 114),
    InvoiceFigure("CSS", 1, "paid", "3496.32", "3496.32", 130),
    InvoiceFigure("CSS", 2, "paid", "3277.80", "3277.80", 122),
    InvoiceFigure("CSS", 3, "part", "4151.88", "212.60", 154),
    InvoiceFigure("CSS", 4, "open", "4807.44", "0.00", 179),
    InvoiceFigure("CSS", 5, "open", "3059.28", "0.00", 114),
    InvoiceFigure("NJ", 0, "paid", "495.60", "495.60", 30),
    InvoiceFigure("NJ", 1, "paid", "566.40", "566.40", 34),
    InvoiceFigure("NJ", 2, "paid", "531.00", "531.00", 32),
    InvoiceFigure("NJ", 3, "part", "672.60", "312.02", 41),
    InvoiceFigure("NJ", 4, "open", "778.80", "0.00", 47),
    InvoiceFigure("NJ", 5, "open", "495.62", "0.00", 30),
    InvoiceFigure("MJ", 0, "paid", "149.24", "149.24", 3),
    InvoiceFigure("MJ", 1, "paid", "170.56", "170.56", 3),
    InvoiceFigure("MJ", 2, "paid", "159.90", "159.90", 3),
    InvoiceFigure("MJ", 3, "part", "202.54", "15.30", 3),
    InvoiceFigure("MJ", 4, "open", "234.52", "0.00", 4),
    InvoiceFigure("MJ", 5, "open", "149.24", "0.00", 3),
    InvoiceFigure("NTC", 0, "paid", "17.22", "17.22", 1),
    InvoiceFigure("NTC", 1, "paid", "19.68", "19.68", 1),
    InvoiceFigure("NTC", 2, "part", "18.45", "16.10", 1),
    InvoiceFigure("NTC", 3, "overdue", "23.37", "0.00", 2),
    InvoiceFigure("NTC", 4, "open", "27.06", "0.00", 2),
    InvoiceFigure("NTC", 5, "open", "17.22", "0.00", 1),
)

PRODUCT_MIX = (
    "COS",
    "COS",
    "COS",
    "COS",
    "UPDATE",
    "UPDATE",
    "TOS",
    "PRLP",
    "LIEN",
    "10Y",
    "20Y",
    "30Y",
    "40Y",
    "FSPLUS",
)
