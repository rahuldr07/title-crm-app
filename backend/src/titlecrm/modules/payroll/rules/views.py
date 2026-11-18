from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any

from titlecrm.core.money import ZERO
from titlecrm.modules.payroll.rules import files, pay, statutory
from titlecrm.modules.payroll.rules.pay import text


@dataclass(frozen=True, slots=True)
class Frame:
    staff_id: str
    name: str
    departments: tuple[str, ...]
    employee_code: str | None
    month: date
    outputs: Mapping[str, Any]
    statutory: Mapping[str, Any]
    inputs: Mapping[str, Any]


def frame_of(slip: pay.Slip, inputs: pay.Inputs, departments: tuple[str, ...]) -> Frame:
    return Frame(
        slip.staff_id,
        slip.name,
        departments,
        inputs.person.employee_code,
        slip.month,
        pay.outputs(slip),
        pay.statutory_record(slip),
        pay.inputs_record(inputs, slip.overtime),
    )


def amount(source: Mapping[str, Any], *path: str) -> Decimal:
    found: Any = source
    for key in path:
        found = found[key]
    return Decimal(found)


def line_amount(lines: Sequence[Mapping[str, Any]], code: str) -> Decimal:
    return sum((Decimal(x["amount"]) for x in lines if x["code"] == code), ZERO)


def employer_cost(frame: Frame) -> Decimal:
    o, s = frame.outputs, frame.statutory
    return (
        amount(o, "totals", "gross")
        + amount(s, "pf", "employer_total")
        + amount(s, "pf", "edli")
        + amount(s, "pf", "admin")
        + amount(s, "esi", "employer")
        + line_amount(o["employer"], "gratuity")
        + amount(o, "totals", "reimbursed")
    )


@dataclass(frozen=True, slots=True)
class Totals:
    people: int
    gross: Decimal
    deductions: Decimal
    reimbursed: Decimal
    net: Decimal
    pf_employee: Decimal
    pf_employer: Decimal
    edli: Decimal
    pf_admin: Decimal
    esi_employee: Decimal
    esi_employer: Decimal
    professional_tax: Decimal
    tds: Decimal
    other_deductions: Decimal
    gratuity: Decimal
    lop_days: Decimal
    overtime: Decimal
    employer_cost: Decimal


def totals_of(frames: Sequence[Frame]) -> Totals:
    def add(read: Callable[[Frame], Decimal]) -> Decimal:
        return sum((read(f) for f in frames), ZERO)

    return Totals(
        people=len(frames),
        gross=add(lambda f: amount(f.outputs, "totals", "gross")),
        deductions=add(lambda f: amount(f.outputs, "totals", "deductions")),
        reimbursed=add(lambda f: amount(f.outputs, "totals", "reimbursed")),
        net=add(lambda f: amount(f.outputs, "totals", "net")),
        pf_employee=add(lambda f: amount(f.statutory, "pf", "employee")),
        pf_employer=add(lambda f: amount(f.statutory, "pf", "employer_total")),
        edli=add(lambda f: amount(f.statutory, "pf", "edli")),
        pf_admin=add(lambda f: amount(f.statutory, "pf", "admin")),
        esi_employee=add(lambda f: amount(f.statutory, "esi", "employee")),
        esi_employer=add(lambda f: amount(f.statutory, "esi", "employer")),
        professional_tax=add(lambda f: amount(f.statutory, "pt", "amount")),
        tds=add(lambda f: amount(f.statutory, "tds", "monthly")),
        other_deductions=add(lambda f: line_amount(f.outputs["deductions"], "other")),
        gratuity=add(lambda f: line_amount(f.outputs["employer"], "gratuity")),
        lop_days=add(lambda f: amount(f.outputs, "days", "lop")),
        overtime=add(lambda f: amount(f.inputs, "overtime", "amount")),
        employer_cost=add(employer_cost),
    )


def totals_record(t: Totals) -> dict[str, Any]:
    return {
        name: (getattr(t, name) if name == "people" else text(getattr(t, name)))
        for name in t.__dataclass_fields__
    }


def cost_lines(t: Totals) -> list[tuple[str, str, Decimal]]:
    return [
        ("gross", "Gross earnings", t.gross),
        ("pf_employer", "Provident fund (employer, pension included)", t.pf_employer),
        ("edli", "EDLI charges", t.edli),
        ("pf_admin", "PF administration charges", t.pf_admin),
        ("esi_employer", "ESI (employer)", t.esi_employer),
        ("gratuity", "Gratuity provision", t.gratuity),
        ("reimbursed", "Reimbursements", t.reimbursed),
    ]


def register_line(frame: Frame) -> files.RegisterLine:
    o, s = frame.outputs, frame.statutory
    return files.RegisterLine(
        frame.name,
        ", ".join(frame.departments),
        amount(o, "days", "lop"),
        amount(o, "totals", "gross"),
        amount(s, "pf", "employee"),
        amount(s, "esi", "employee"),
        amount(s, "pt", "amount"),
        amount(s, "tds", "monthly"),
        line_amount(o["deductions"], "other"),
        amount(o, "totals", "net"),
    )


def ecr_line(frame: Frame, uan: str | None) -> files.EcrLine:
    o, pf = frame.outputs, frame.statutory["pf"]
    return files.EcrLine(
        frame.name,
        uan,
        amount(o, "totals", "gross"),
        Decimal(pf["epf_wage"]),
        Decimal(pf["eps_wage"]),
        Decimal(pf["employee"]),
        Decimal(pf["eps"]),
        Decimal(pf["employer_epf"]),
        amount(o, "days", "lop"),
        Decimal(pf["eps_wage"]),
    )


def esi_line(frame: Frame, number: str | None) -> files.EsiLine:
    esi = frame.statutory["esi"]
    left = frame.inputs["person"]["left_on"]
    return files.EsiLine(
        frame.name,
        number,
        amount(frame.outputs, "days", "paid"),
        Decimal(esi["wages"]),
        Decimal(esi["employee"]),
        Decimal(esi["employer"]),
        date.fromisoformat(left) if left else None,
    )


def bank_line(
    frame: Frame, account: str | None, ifsc: str | None, account_name: str | None
) -> files.BankLine:
    return files.BankLine(
        frame.name, account_name, account, ifsc, amount(frame.outputs, "totals", "net")
    )


def covered_by_pf(frame: Frame) -> bool:
    return amount(frame.statutory, "pf", "epf_wage") > 0


def covered_by_esi(frame: Frame) -> bool:
    return bool(frame.statutory["esi"]["covered"]) and amount(frame.statutory, "esi", "wages") > 0


def paid_tax(frame: Frame) -> bool:
    return amount(frame.statutory, "tds", "monthly") > 0


def esi_in_period(month: date, starts: tuple[int, ...]) -> date:
    return statutory.esi_period(month, starts)[0]


def document_of(frame: Frame, company: str, net_words: str) -> dict[str, Any]:
    o = frame.outputs
    return {
        "company": company,
        "title": f"Payslip for {frame.month.strftime('%B %Y')}",
        "month": frame.month.strftime("%Y-%m"),
        "employee": {
            "staff_id": frame.staff_id,
            "name": frame.name,
            "employee_code": frame.employee_code,
            "departments": list(frame.departments),
        },
        "days": o["days"],
        "earnings": o["earnings"],
        "deductions": o["deductions"],
        "reimbursements": o["reimbursements"],
        "employer": o["employer"],
        "totals": o["totals"],
        "net_in_words": net_words,
        "pdf": "deferred",
    }
