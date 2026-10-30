import csv
import io
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from titlecrm.core.money import INR_RUPEE

ZERO = Decimal(0)
SEPARATOR = "#~#"
DECEMBER = 12
BANK_HEADER = (
    "Sl No",
    "Beneficiary Name",
    "Account Number",
    "IFSC",
    "Amount",
    "Mode",
    "Narration",
    "Value Date",
)


def safe(value: str) -> str:
    lead = next((c for c in value if not c.isspace() and unicodedata.category(c) != "Cc"), "")
    risky = lead in ("=", "+", "-", "@") or unicodedata.category(value[:1] or "a") == "Cc"
    return f"'{value}" if risky else value


def whole(amount: Decimal) -> int:
    return int(INR_RUPEE(amount))


def csv_text(rows: Sequence[Sequence[str | int]]) -> str:
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerows(rows)
    return out.getvalue()


@dataclass(frozen=True, slots=True)
class BankLine:
    name: str
    account_name: str | None
    account: str | None
    ifsc: str | None
    net: Decimal


@dataclass(frozen=True, slots=True)
class BankFile:
    text: str
    paid: int
    total: Decimal
    skipped: tuple[str, ...]


def value_date(month: date, credit_day: int) -> date:
    year, number = (month.year + 1, 1) if month.month == DECEMBER else (month.year, month.month + 1)
    return date(year, number, min(credit_day, 28))


def bank_file(lines: Sequence[BankLine], month: date, credit_day: int) -> BankFile:
    payable = [x for x in lines if x.account and x.ifsc and x.net > 0]
    skipped = tuple(sorted(x.name for x in lines if not (x.account and x.ifsc) or x.net <= 0))
    narration = f"Salary {month.strftime('%b %Y')}"
    when = value_date(month, credit_day).strftime("%d/%m/%Y")
    rows: list[Sequence[str | int]] = [BANK_HEADER]
    ordered = sorted(payable, key=lambda x: (x.name.casefold(), x.account or ""))
    for number, line in enumerate(ordered, start=1):
        rows.append(
            (
                number,
                safe(line.account_name or line.name),
                safe(line.account or ""),
                safe(line.ifsc or ""),
                f"{line.net:.2f}",
                "NEFT",
                narration,
                when,
            )
        )
    return BankFile(csv_text(rows), len(ordered), sum((x.net for x in ordered), ZERO), skipped)


@dataclass(frozen=True, slots=True)
class EcrLine:
    name: str
    uan: str | None
    gross: Decimal
    epf_wage: Decimal
    eps_wage: Decimal
    employee: Decimal
    eps: Decimal
    employer_epf: Decimal
    lop_days: Decimal
    edli_wage: Decimal


@dataclass(frozen=True, slots=True)
class EcrFile:
    text: str
    rows: int
    missing_uan: tuple[str, ...]
    total_employee: Decimal
    total_employer: Decimal


def ecr(lines: Sequence[EcrLine]) -> EcrFile:
    covered = [x for x in lines if x.epf_wage > 0]
    present = [x for x in covered if x.uan]
    out = [
        SEPARATOR.join(
            (
                x.uan or "",
                x.name.upper().translate(dict.fromkeys(map(ord, "#\r\n"))),
                str(whole(x.gross)),
                str(whole(x.epf_wage)),
                str(whole(x.eps_wage)),
                str(whole(x.edli_wage)),
                str(whole(x.employee)),
                str(whole(x.eps)),
                str(whole(x.employer_epf)),
                str(int(x.lop_days.to_integral_value(rounding="ROUND_CEILING"))),
                "0",
            )
        )
        for x in sorted(present, key=lambda x: (x.name.casefold(), x.uan or ""))
    ]
    return EcrFile(
        "\r\n".join(out),
        len(out),
        tuple(sorted(x.name for x in covered if not x.uan)),
        sum((x.employee for x in present), ZERO),
        sum((x.eps + x.employer_epf for x in present), ZERO),
    )


@dataclass(frozen=True, slots=True)
class EsiLine:
    name: str
    number: str | None
    days: Decimal
    wages: Decimal
    employee: Decimal
    employer: Decimal
    last_working_on: date | None


ESI_HEADER = (
    "IP Number",
    "IP Name",
    "No of Days for which wages paid/payable during the month",
    "Total Monthly Wages",
    "Reason Code for Zero workings days(numeric only; provide 0 for no zero working days)",
    "Last Working Day",
)
ESI_NOTE = (
    "ESIC's portal has accepted the .xls template; no spreadsheet library is installed, so this"
    " is the same columns as comma-separated text. Open it in a spreadsheet and save as .xls"
    " before uploading."
)


@dataclass(frozen=True, slots=True)
class EsiFile:
    text: str
    rows: int
    missing_number: tuple[str, ...]
    total_employee: Decimal
    total_employer: Decimal


def esi_file(lines: Sequence[EsiLine]) -> EsiFile:
    covered = [x for x in lines if x.employee > 0 or x.employer > 0]
    present = sorted((x for x in covered if x.number), key=lambda x: x.name.casefold())
    rows: list[Sequence[str | int]] = [ESI_HEADER]
    for x in present:
        zero = x.days <= 0
        rows.append(
            (
                x.number or "",
                safe(x.name),
                int(x.days.to_integral_value(rounding="ROUND_CEILING")),
                whole(x.wages),
                "0" if not zero else "1",
                x.last_working_on.strftime("%d/%m/%Y") if x.last_working_on else "",
            )
        )
    return EsiFile(
        csv_text(rows),
        len(present),
        tuple(sorted(x.name for x in covered if not x.number)),
        sum((x.employee for x in present), ZERO),
        sum((x.employer for x in present), ZERO),
    )


@dataclass(frozen=True, slots=True)
class TdsMonth:
    month: date
    gross: Decimal
    tds: Decimal


@dataclass(frozen=True, slots=True)
class TdsPerson:
    name: str
    pan: str | None
    months: tuple[TdsMonth, ...]


@dataclass(frozen=True, slots=True)
class Form138:
    section: str
    form: str
    certificate: str
    year: int
    quarter: int
    rows: tuple[TdsPerson, ...]
    total_gross: Decimal
    total_tds: Decimal
    missing_pan: tuple[str, ...]


@dataclass(frozen=True, slots=True)
class Names:
    section: str
    form: str
    certificate: str


def form_138(people: Sequence[TdsPerson], year: int, quarter: int, names: Names) -> Form138:
    ordered = tuple(sorted(people, key=lambda p: p.name.casefold()))
    months = [m for p in ordered for m in p.months]
    return Form138(
        names.section,
        names.form,
        names.certificate,
        year,
        quarter,
        ordered,
        sum((m.gross for m in months), ZERO),
        sum((m.tds for m in months), ZERO),
        tuple(p.name for p in ordered if not p.pan and any(m.tds > 0 for m in p.months)),
    )


def quarter_label(year: int, quarter: int) -> str:
    return f"Q{quarter} FY {year}-{(year + 1) % 100:02d}"


@dataclass(frozen=True, slots=True)
class RegisterLine:
    name: str
    department: str
    lop_days: Decimal
    gross: Decimal
    pf: Decimal
    esi: Decimal
    pt: Decimal
    tds: Decimal
    other: Decimal
    net: Decimal


REGISTER_HEADER = (
    "Name",
    "Department",
    "Unpaid days",
    "Gross",
    "PF",
    "ESI",
    "PT",
    "TDS",
    "Other deductions",
    "Net pay",
)


def register(lines: Sequence[RegisterLine]) -> str:
    rows: list[Sequence[str | int]] = [REGISTER_HEADER]
    for x in sorted(lines, key=lambda x: x.name.casefold()):
        rows.append(
            (
                safe(x.name),
                safe(x.department),
                f"{x.lop_days:.2f}",
                f"{x.gross:.2f}",
                f"{x.pf:.2f}",
                f"{x.esi:.2f}",
                f"{x.pt:.2f}",
                f"{x.tds:.2f}",
                f"{x.other:.2f}",
                f"{x.net:.2f}",
            )
        )
    return csv_text(rows)
