from datetime import date

from titlecrm.core.refusal import Refusal
from titlecrm.modules.staff import rules
from titlecrm.modules.staff.rules import EmploymentStatus, PayField

TODAY = date(2026, 10, 14)
DEPARTMENTS = {"search": "1", "typing": "2"}


def code_of(refusal: Refusal | None) -> str | None:
    return None if refusal is None else refusal.code


def test_pay_numbers_are_cleaned_and_validated() -> None:
    assert rules.normal_pay(PayField.PAN, " abcde 1234 f ") == "ABCDE1234F"
    assert rules.normal_pay(PayField.PAN, "ABCDE12345") is None
    assert rules.normal_pay(PayField.UAN, "1000 0000 0001") == "100000000001"
    assert rules.normal_pay(PayField.UAN, "12345") is None
    assert rules.normal_pay(PayField.AADHAAR, "2345 6789 0123") == "234567890123"
    assert rules.normal_pay(PayField.AADHAAR, "1345 6789 0123") is None
    assert rules.normal_pay(PayField.BANK_ACCOUNT, "000000000000") is None
    assert rules.normal_pay(PayField.BANK_ACCOUNT, "123456789012") == "123456789012"
    assert rules.normal_ifsc("hdfc0001234") == "HDFC0001234"
    assert rules.normal_ifsc("XXXX0000000") is None
    assert rules.normal_ifsc("HDFC1001234") is None


def test_phones_and_emails_are_normalised() -> None:
    assert rules.normal_phone("+91 98765-43210") == "+919876543210"
    assert rules.normal_phone("9876543210") is None
    assert rules.normal_email("  Uma@Keystone.Example ") == "uma@keystone.example"
    assert rules.normal_email("not an email") is None


def test_a_department_cannot_check_itself_or_a_checker_or_a_checked_one() -> None:
    views = [
        rules.DepartmentView("a", None),
        rules.DepartmentView("b", "a"),
        rules.DepartmentView("c", None),
    ]
    assert rules.qc_refusal("c", None, views) is None
    assert rules.qc_refusal("c", "a", views) is None
    assert code_of(rules.qc_refusal("c", "c", views)) == "staff.department_checks_itself"
    assert code_of(rules.qc_refusal("c", "b", views)) == "staff.department_checks_a_check"
    assert code_of(rules.qc_refusal("a", "c", views)) == "staff.department_is_checked"
    assert code_of(rules.qc_refusal("c", "zz", views)) == "staff.department_not_found"


def test_leaving_and_notice_rules() -> None:
    joined = date(2024, 1, 1)
    today = date(2026, 6, 1)
    assert rules.leaving_refusal(EmploymentStatus.ACTIVE, date(2026, 1, 1), joined, today) is None
    assert rules.leaving_refusal(EmploymentStatus.ACTIVE, today, joined, today) is None
    assert rules.leaving_refusal(EmploymentStatus.LEFT, date(2026, 1, 1), joined, today)
    assert rules.leaving_refusal(EmploymentStatus.ACTIVE, date(2023, 1, 1), joined, today)
    future = rules.leaving_refusal(EmploymentStatus.ACTIVE, date(2026, 6, 2), joined, today)
    assert future is not None
    assert future.code == "staff.left_in_future"
    assert rules.rejoined_after_leaving(date(2026, 2, 1), date(2026, 1, 1)) is not None
    assert rules.rejoined_after_leaving(date(2026, 1, 1), date(2026, 1, 1)) is None
    assert rules.rejoined_after_leaving(date(2026, 1, 1), None) is None
    assert rules.notice_refusal(EmploymentStatus.ON_NOTICE) is not None
    assert rules.reactivation_refusal(EmploymentStatus.ACTIVE) is not None
    assert rules.reactivation_refusal(EmploymentStatus.LEFT) is None


def test_department_codes_are_unique_slugs() -> None:
    assert rules.department_code("Municipal Search", set()) == "municipal_search"
    assert rules.department_code("Municipal Search", {"municipal_search"}) == "municipal_search_2"
    assert rules.department_code("24x7 Desk", set()).startswith("d_")


def test_an_import_reports_every_row_with_its_line() -> None:
    body = (
        "name,email,phone,departments,joined_on,born_on,employee_code\n"
        "Uma Sankar,uma@k.example,+919876543210,Search|Typing,2024-12-11,1995-03-08,E1\n"
        ",bad,123,Nowhere,2999-01-01,2999-01-01,E1\n"
        "Uma Again,UMA@k.example,,,2024-01-01,,E2\n"
        "\n"
    )
    parsed = rules.parse_import(body, DEPARTMENTS, TODAY)
    assert [(row.line, bool(row.errors)) for row in parsed.rows] == [
        (2, False),
        (3, True),
        (4, True),
    ]
    assert parsed.rows[0].row is not None
    assert parsed.rows[0].row.departments == ("Search", "Typing")
    messages = " ".join(parsed.rows[1].errors)
    for word in ("name", "email", "phone", "joined_on", "born_on", "departments"):
        assert word in messages
    assert "repeats line 2" in parsed.rows[2].errors[0]


def test_an_import_refuses_a_bad_header_or_an_empty_file() -> None:
    assert rules.parse_import("", DEPARTMENTS, TODAY).header_errors
    assert rules.parse_import("name,salary\nA,1\n", DEPARTMENTS, TODAY).header_errors
    assert rules.parse_import("name,email,joined_on\n", DEPARTMENTS, TODAY).header_errors
    huge = "name,email,joined_on\n" + "".join(
        f"P{n},p{n}@k.example,2024-01-01\n" for n in range(rules.MOST_IMPORT_ROWS + 1)
    )
    assert rules.parse_import(huge, DEPARTMENTS, TODAY).header_errors


def test_a_malformed_file_is_reported_not_raised() -> None:
    assert rules.parse_import("\r0", DEPARTMENTS, TODAY).header_errors
