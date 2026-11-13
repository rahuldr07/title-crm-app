import csv
import io
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from enum import StrEnum

from titlecrm.core.refusal import Refusal, RefusalKind

MOST_IMPORT_ROWS = 500
MOST_SHORT = 2
MOST_EMAIL = 320
MOST_NAME = 200
FIRST_ROW = 2
EMAIL = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$")
PHONE = re.compile(r"^\+[1-9][0-9]{7,14}$")
PAN = re.compile(r"^[A-Z]{5}[0-9]{4}[A-Z]$")
UAN = re.compile(r"^[0-9]{12}$")
AADHAAR = re.compile(r"^[2-9][0-9]{11}$")
ESIC = re.compile(r"^[0-9]{10,17}$")
ACCOUNT = re.compile(r"^[0-9]{9,18}$")
IFSC = re.compile(r"^[A-Z]{4}0[A-Z0-9]{6}$")
IMPORT_COLUMNS = (
    "name",
    "email",
    "phone",
    "departments",
    "joined_on",
    "born_on",
    "employee_code",
)
REQUIRED_COLUMNS = ("name", "email", "joined_on")
NEW_FOR_DAYS = 90
ONE_DEPARTMENT = "A person works in one department."


class EmploymentStatus(StrEnum):
    ACTIVE = "active"
    ON_NOTICE = "on_notice"
    LEFT = "left"


class Origin(StrEnum):
    HIRED = "hired"
    ADDED = "added"
    IMPORTED = "imported"


class PayField(StrEnum):
    PAN = "pan"
    AADHAAR = "aadhaar"
    UAN = "uan"
    ESIC_NUMBER = "esic_number"
    BANK_ACCOUNT = "bank_account"


def squash(raw: str) -> str:
    return " ".join(unicodedata.normalize("NFC", raw).split())


def normal_email(raw: str) -> str | None:
    found = unicodedata.normalize("NFC", raw).strip().casefold()
    return found if EMAIL.fullmatch(found) and len(found) <= MOST_EMAIL else None


def normal_phone(raw: str) -> str | None:
    kept = "".join(ch for ch in raw if ch not in " -().")
    return kept if PHONE.fullmatch(kept) else None


def normal_pay(kind: PayField, raw: str) -> str | None:
    text = "".join(raw.split()).replace("-", "")
    if kind is PayField.PAN:
        text = text.upper()
        return text if PAN.fullmatch(text) else None
    pattern = {
        PayField.UAN: UAN,
        PayField.AADHAAR: AADHAAR,
        PayField.ESIC_NUMBER: ESIC,
        PayField.BANK_ACCOUNT: ACCOUNT,
    }[kind]
    if not pattern.fullmatch(text):
        return None
    if kind is PayField.BANK_ACCOUNT and set(text) == {"0"}:
        return None
    return text


def normal_ifsc(raw: str) -> str | None:
    text = "".join(raw.split()).upper()
    if not IFSC.fullmatch(text) or text.startswith("XXXX"):
        return None
    return text


PAY_MESSAGES = {
    PayField.PAN: "PAN is five letters, four digits and a letter.",
    PayField.AADHAAR: "Aadhaar is 12 digits and does not start with 0 or 1.",
    PayField.UAN: "UAN is 12 digits.",
    PayField.ESIC_NUMBER: "ESIC number is 10 to 17 digits.",
    PayField.BANK_ACCOUNT: "Account number is 9 to 18 digits and not a placeholder.",
}
IFSC_MESSAGE = "IFSC is four letters, a zero and six more."


def department_code(name: str, taken: set[str]) -> str:
    base = re.sub(r"[^a-z0-9]+", "_", squash(name).casefold()).strip("_")
    base = base[:36] if re.match(r"^[a-z]", base) else f"d_{base}"[:36]
    base = base if len(base) >= MOST_SHORT else "dept"
    code = base
    for number in range(2, 1000):
        if code not in taken:
            return code
        code = f"{base}_{number}"
    return code


@dataclass(frozen=True, slots=True)
class DepartmentView:
    id: str
    qc_of: str | None


def qc_refusal(
    department: str, target: str | None, all_departments: list[DepartmentView]
) -> Refusal | None:
    if target is None:
        return None
    if target == department:
        return Refusal(
            RefusalKind.INVALID,
            "staff.department_checks_itself",
            "A department cannot check itself.",
        )
    by_id = {item.id: item for item in all_departments}
    if target not in by_id:
        return Refusal(
            RefusalKind.NOT_FOUND, "staff.department_not_found", "There is no such department."
        )
    if by_id[target].qc_of is not None:
        return Refusal(
            RefusalKind.INVALID,
            "staff.department_checks_a_check",
            "A department that itself checks another cannot be checked.",
        )
    if any(item.qc_of == department for item in all_departments):
        return Refusal(
            RefusalKind.INVALID,
            "staff.department_is_checked",
            "Another department checks this one, so it cannot check anything itself.",
        )
    return None


def leaving_refusal(
    status: EmploymentStatus, left_on: date, joined_on: date, today: date
) -> Refusal | None:
    if status is EmploymentStatus.LEFT:
        return Refusal(RefusalKind.CONFLICT, "staff.already_left", "This person has already left.")
    if left_on > today:
        return Refusal(
            RefusalKind.INVALID,
            "staff.left_in_future",
            "The last day cannot be in the future; put the person on notice until then.",
        )
    if left_on < joined_on:
        return Refusal(
            RefusalKind.INVALID,
            "staff.left_before_joining",
            "The last day cannot be before the joining date.",
        )
    return None


def rejoined_after_leaving(joined_on: date, left_on: date | None) -> Refusal | None:
    if left_on is not None and joined_on > left_on:
        return Refusal(
            RefusalKind.INVALID,
            "staff.left_before_joining",
            "The last day cannot be before the joining date.",
        )
    return None


def notice_refusal(status: EmploymentStatus) -> Refusal | None:
    if status is not EmploymentStatus.ACTIVE:
        return Refusal(
            RefusalKind.CONFLICT, "staff.not_active", "Only an active person can be put on notice."
        )
    return None


def reactivation_refusal(status: EmploymentStatus) -> Refusal | None:
    if status is EmploymentStatus.ACTIVE:
        return Refusal(RefusalKind.CONFLICT, "staff.already_active", "This person is active.")
    return None


@dataclass(frozen=True, slots=True)
class ImportRow:
    line: int
    name: str
    email: str
    phone: str | None
    departments: tuple[str, ...]
    joined_on: date
    born_on: date | None
    employee_code: str | None


@dataclass(frozen=True, slots=True)
class RowReport:
    line: int
    errors: tuple[str, ...]
    row: ImportRow | None


@dataclass(frozen=True, slots=True)
class Parsed:
    rows: list[RowReport] = field(default_factory=list)
    header_errors: tuple[str, ...] = ()


def _day(raw: str) -> date | None:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError:
        return None


def _header_problems(names: list[str]) -> list[str]:
    problems = [
        f"Unknown column {name!r}." for name in names if name and name not in IMPORT_COLUMNS
    ]
    problems += [f"Missing column {name!r}." for name in REQUIRED_COLUMNS if name not in names]
    if len(set(names)) != len(names):
        problems.append("A column appears twice.")
    return problems


def _row(
    index: int,
    got: dict[str, str],
    departments: dict[str, str],
    today: date,
    seen: tuple[dict[str, int], dict[str, int]],
) -> RowReport:
    errors: list[str] = []
    name = squash(got.get("name", ""))
    if not name or len(name) > MOST_NAME:
        errors.append("name: a name of 1 to 200 characters is required.")
    email = normal_email(got.get("email", ""))
    if email is None:
        errors.append("email: that email does not look right.")
    elif email in seen[0]:
        errors.append(f"email: {email} repeats line {seen[0][email]}.")
    else:
        seen[0][email] = index
    phone_raw = got.get("phone", "").strip()
    phone = normal_phone(phone_raw) if phone_raw else None
    if phone_raw and phone is None:
        errors.append("phone: use the international form, like +919876543210.")
    joined = _day(got.get("joined_on", ""))
    if joined is None:
        errors.append("joined_on: a date like 2026-10-02 is required.")
    elif joined > today:
        errors.append("joined_on: the joining date cannot be in the future.")
    born_raw = got.get("born_on", "").strip()
    born = _day(born_raw) if born_raw else None
    if born_raw and (born is None or born >= today):
        errors.append("born_on: a past date like 1995-03-08.")
    code = squash(got.get("employee_code", "")) or None
    if code is not None:
        if code in seen[1]:
            errors.append(f"employee_code: {code} repeats line {seen[1][code]}.")
        else:
            seen[1][code] = index
    listed = tuple(
        dict.fromkeys(
            squash(part) for part in got.get("departments", "").split("|") if squash(part)
        )
    )
    errors += [
        f"departments: there is no department called {part!r}."
        for part in listed
        if part.casefold() not in departments
    ]
    errors += [f"departments: {ONE_DEPARTMENT}"] * (len({p.casefold() for p in listed}) > 1)
    row = None
    if not errors and email is not None and joined is not None:
        row = ImportRow(index, name, email, phone, listed, joined, born, code)
    return RowReport(index, tuple(errors), row)


def parse_import(body: str, departments: dict[str, str], today: date) -> Parsed:
    try:
        return _parse(body, departments, today)
    except csv.Error:
        return Parsed(header_errors=("The file is not valid CSV.",))


def _parse(body: str, departments: dict[str, str], today: date) -> Parsed:
    reader = csv.reader(io.StringIO(body.lstrip("\ufeff")))
    try:
        header = next(reader)
    except StopIteration:
        return Parsed(header_errors=("The file is empty.",))
    names = [squash(cell).casefold().replace(" ", "_") for cell in header]
    problems = _header_problems(names)
    if problems:
        return Parsed(header_errors=tuple(problems))
    reports: list[RowReport] = []
    seen: tuple[dict[str, int], dict[str, int]] = ({}, {})
    for index, cells in enumerate(reader, start=FIRST_ROW):
        if not any(cell.strip() for cell in cells):
            continue
        if len(reports) >= MOST_IMPORT_ROWS:
            return Parsed(reports, (f"A file may hold at most {MOST_IMPORT_ROWS} people.",))
        reports.append(_row(index, dict(zip(names, cells, strict=False)), departments, today, seen))
    if not reports:
        return Parsed(header_errors=("The file has no people in it.",))
    return Parsed(reports)


@dataclass(frozen=True, slots=True)
class PayFacts:
    annual_ctc: Decimal
    bank: bool
    pan: bool
    uan: bool
    aadhaar: bool


@dataclass(frozen=True, slots=True)
class JoinerFacts:
    status: EmploymentStatus
    joined_on: date
    work_email: str | None
    departments: int
    emergency_name: str | None
    emergency_phone: str | None
    pay: PayFacts | None


@dataclass(frozen=True, slots=True)
class Step:
    key: str
    label: str
    why: str
    done: bool | None


def joining_steps(facts: JoinerFacts, today: date) -> list[Step] | None:
    if facts.status is EmploymentStatus.LEFT or (today - facts.joined_on).days > NEW_FOR_DAYS:
        return None
    pay = facts.pay

    def paid(done: bool) -> bool | None:
        return None if pay is None else done

    return [
        Step(
            "login",
            "Work email",
            "They sign in with it and see their own work, leave and payslips.",
            bool(facts.work_email and facts.work_email.strip()),
        ),
        Step(
            "dep",
            "Department",
            "Assignment gives work only to someone in a department.",
            facts.departments > 0,
        ),
        Step(
            "doj",
            "Date of joining",
            "The first month's pay, leave accrual and gratuity count from it.",
            True,
        ),
        Step(
            "ctc",
            "Cost to company",
            "Payroll has nothing to pay without it.",
            paid(pay is not None and pay.annual_ctc > 0),
        ),
        Step(
            "bank",
            "Bank account and IFSC",
            "The salary is left out of the bank file until it is real.",
            paid(pay is not None and pay.bank),
        ),
        Step(
            "pan",
            "PAN",
            "Without it TDS comes off at the higher rate.",
            paid(pay is not None and pay.pan),
        ),
        Step(
            "uan",
            "UAN",
            "The provident fund return names them by it.",
            paid(pay is not None and pay.uan),
        ),
        Step(
            "aadhaar",
            "Aadhaar",
            "PF and ESIC filings ask for it.",
            paid(pay is not None and pay.aadhaar),
        ),
        Step(
            "emg",
            "Emergency contact",
            "Who is called if something happens at work.",
            bool(
                facts.emergency_name
                and facts.emergency_name.strip()
                and facts.emergency_phone
                and facts.emergency_phone.strip()
            ),
        ),
    ]
