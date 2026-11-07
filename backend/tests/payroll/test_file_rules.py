import csv
import io
from datetime import date
from decimal import Decimal
from uuid import uuid7

from titlecrm.modules.payroll.rules import files, runs, words
from titlecrm.modules.payroll.rules.runs import RunStatus

D = Decimal


def rows_of(text: str) -> list[list[str]]:
    return list(csv.reader(io.StringIO(text)))


def test_amounts_in_words_follow_the_indian_system() -> None:
    assert words.in_words(0) == "Zero"
    assert words.in_words(132168) == "One Lakh Thirty Two Thousand One Hundred Sixty Eight Only"
    assert words.in_words(10_000_000) == "One Crore Only"
    assert words.in_words(1_00_001) == "One Lakh One Only"
    assert words.in_words(-5) == "Minus Five Only"
    assert words.in_words(19) == "Nineteen Only"
    assert words.in_words(20) == "Twenty Only"
    assert words.in_words(99_999) == "Ninety Nine Thousand Nine Hundred Ninety Nine Only"


def test_amounts_of_a_thousand_crore_and_more_are_spoken_in_crores() -> None:
    assert words.in_words(25_000_000_000) == "Two Thousand Five Hundred Crore Only"
    assert words.in_words(10**12) == "One Lakh Crore Only"
    assert words.in_words(-(10**12 - 1)) == (
        "Minus Ninety Nine Thousand Nine Hundred Ninety Nine Crore Ninety Nine Lakh"
        " Ninety Nine Thousand Nine Hundred Ninety Nine Only"
    )


def test_a_bank_file_lists_only_payable_people_in_a_generic_neft_layout() -> None:
    lines = [
        files.BankLine("Zed", "Zed Z", "222", "HDFC0001234", D("5000.50")),
        files.BankLine("Asha", None, "111", "ICIC0000001", D("12000.00")),
        files.BankLine("No Bank", None, None, None, D(900)),
        files.BankLine("Zero Net", None, "333", "ICIC0000002", D(0)),
    ]
    made = files.bank_file(lines, date(2026, 10, 1), 7)
    table = rows_of(made.text)
    assert table[0] == list(files.BANK_HEADER)
    assert table[1] == [
        "1",
        "Asha",
        "111",
        "ICIC0000001",
        "12000.00",
        "NEFT",
        "Salary Oct 2026",
        "07/11/2026",
    ]
    assert table[2][1:5] == ["Zed Z", "222", "HDFC0001234", "5000.50"]
    assert len(table) == 3
    assert made.paid == 2
    assert made.total == D("17000.50")
    assert made.skipped == ("No Bank", "Zero Net")
    assert "\r\n" in made.text


def test_the_value_date_rolls_into_the_next_year_and_caps_at_the_28th() -> None:
    assert files.value_date(date(2026, 12, 1), 7) == date(2027, 1, 7)
    assert files.value_date(date(2026, 1, 1), 31) == date(2026, 2, 28)


def test_a_formula_in_a_name_is_defused_in_every_csv() -> None:
    bank = files.bank_file(
        [files.BankLine("=cmd", None, "1", "HDFC0000001", D(1))], date(2026, 10, 1), 7
    )
    assert rows_of(bank.text)[1][1] == "'=cmd"
    register = files.register(
        [files.RegisterLine("+x", "@d", D(0), D(1), D(0), D(0), D(0), D(0), D(0), D(1))]
    )
    assert rows_of(register)[1][:2] == ["'+x", "'@d"]


def test_the_ecr_uses_the_epfo_separator_whole_rupees_and_skips_uncovered_people() -> None:
    lines = [
        files.EcrLine(
            "Bina",
            "100000000002",
            D(40000),
            D(25000),
            D(15000),
            D(3000),
            D(1250),
            D(1750),
            D(0),
            D(15000),
        ),
        files.EcrLine(
            "Asha",
            "100000000001",
            D(30000),
            D(20000),
            D(15000),
            D(2400),
            D(1250),
            D(1150),
            D("1.5"),
            D(15000),
        ),
        files.EcrLine(
            "No Uan", None, D(20000), D(15000), D(15000), D(1800), D(1250), D(550), D(0), D(15000)
        ),
        files.EcrLine("No Pf", "100000000003", D(5000), D(0), D(0), D(0), D(0), D(0), D(0), D(0)),
    ]
    made = files.ecr(lines)
    first, second = made.text.split("\r\n")
    assert (
        first == "100000000001#~#ASHA#~#30000#~#20000#~#15000#~#15000#~#2400#~#1250#~#1150#~#2#~#0"
    )
    assert second.startswith("100000000002#~#BINA#~#40000")
    assert made.rows == 2
    assert made.missing_uan == ("No Uan",)
    assert made.total_employee == D(5400)
    assert made.total_employer == D(1250 + 1150 + 1250 + 1750)


def test_the_esi_file_lists_covered_people_with_days_and_wages() -> None:
    lines = [
        files.EsiLine("Bina", "5100000002", D(31), D(19000), D(143), D(618), None),
        files.EsiLine(
            "Asha", "5100000001", D("15"), D("9000.60"), D(68), D(293), date(2026, 10, 15)
        ),
        files.EsiLine("Cara", None, D(31), D(10000), D(75), D(325), None),
        files.EsiLine("Out", "5100000009", D(31), D(40000), D(0), D(0), None),
    ]
    made = files.esi_file(lines)
    table = rows_of(made.text)
    assert table[0] == list(files.ESI_HEADER)
    assert table[1] == ["5100000001", "Asha", "15", "9001", "0", "15/10/2026"]
    assert table[2][:4] == ["5100000002", "Bina", "31", "19000"]
    assert made.rows == 2
    assert made.missing_number == ("Cara",)
    assert made.total_employee == D(211)
    assert ".xls" in files.ESI_NOTE


def test_form_138_totals_per_quarter_and_names_people_without_a_pan() -> None:
    months = (
        files.TdsMonth(date(2026, 4, 1), D(100000), D(5000)),
        files.TdsMonth(date(2026, 5, 1), D(100000), D(5000)),
    )
    people = [
        files.TdsPerson("Bina", None, months),
        files.TdsPerson("Asha", "ABCDE1234F", months[:1]),
        files.TdsPerson("Nil", None, (files.TdsMonth(date(2026, 4, 1), D(1), D(0)),)),
    ]
    made = files.form_138(people, 2026, 1, files.Names("392", "Form 138", "Form 130"))
    assert [p.name for p in made.rows] == ["Asha", "Bina", "Nil"]
    assert made.total_gross == D(200001 + 100000)
    assert made.total_tds == D(15000)
    assert made.missing_pan == ("Bina",)
    assert files.quarter_label(2026, 1) == "Q1 FY 2026-27"
    assert files.quarter_label(2026, 4) == "Q4 FY 2026-27"


def test_the_register_is_sorted_by_name_with_two_decimal_money() -> None:
    lines = [
        files.RegisterLine(
            "Bina", "Typing", D("1.5"), D(30000), D(1800), D(0), D(200), D(500), D(0), D(27500)
        ),
        files.RegisterLine(
            "Asha", "Search", D(0), D(40000), D(1800), D(0), D(200), D(900), D(100), D(37000)
        ),
    ]
    table = rows_of(files.register(lines))
    assert [r[0] for r in table[1:]] == ["Asha", "Bina"]
    assert table[2][2:4] == ["1.50", "30000.00"]


def test_a_run_moves_only_forward_one_step_and_refuses_otherwise() -> None:
    assert runs.check_move(RunStatus.DRAFT, RunStatus.APPROVED) is None
    assert runs.check_move(RunStatus.APPROVED, RunStatus.PUBLISHED) is None
    for current, to in [
        (RunStatus.DRAFT, RunStatus.PUBLISHED),
        (RunStatus.APPROVED, RunStatus.APPROVED),
        (RunStatus.PUBLISHED, RunStatus.APPROVED),
        (RunStatus.PUBLISHED, RunStatus.PUBLISHED),
        (RunStatus.APPROVED, RunStatus.DRAFT),
    ]:
        refusal = runs.check_move(current, to)
        assert refusal is not None
        assert refusal.code == "payroll.run_state"


def test_only_a_draft_run_can_be_edited() -> None:
    assert runs.check_editable(RunStatus.DRAFT) is None
    assert runs.check_editable(RunStatus.APPROVED) is not None
    assert runs.check_editable(RunStatus.PUBLISHED) is not None


def test_nobody_approves_a_run_that_pays_themselves() -> None:
    account, member, other = uuid7(), uuid7(), uuid7()
    assert runs.check_approver(account, member, [other]) is None
    assert runs.check_approver(account, member, [other, member]) is not None
    assert runs.check_approver(account, None, [account]) is not None
    assert runs.check_approver(account, None, [other]) is None


def test_nobody_approves_a_run_they_prepared_or_changed() -> None:
    account, member, other = uuid7(), uuid7(), uuid7()
    found = runs.check_approver(account, member, [other], [other, account])
    assert found is not None
    assert found.code == "permissions.own_work"
    assert runs.check_approver(account, member, [other], [other]) is None
    paid = runs.check_approver(account, member, [member], [account])
    assert paid is not None
    assert paid.code == "permissions.own_request"


def test_publishing_waits_for_every_document() -> None:
    ready = runs.DocumentState(uuid7(), "A", True)
    waiting = runs.DocumentState(uuid7(), "B", False)
    assert runs.check_documents([ready]) is None
    refused = runs.check_documents([ready, waiting])
    assert refused is not None
    assert refused.code == "payroll.documents_pending"
    assert "B" in refused.detail
    assert runs.check_nonempty(0) is not None
    assert runs.check_nonempty(1) is None


def test_the_bank_file_neutralises_formula_text_in_account_and_ifsc() -> None:
    lines = [files.BankLine("Asha", None, "=1+1", "@HDFC0001234", D(100))]
    table = rows_of(files.bank_file(lines, date(2026, 10, 1), 7).text)
    assert table[1][2:4] == ["'=1+1", "'@HDFC0001234"]


def test_a_formula_behind_spaces_or_control_characters_is_defused() -> None:
    assert [files.safe(v) for v in (" =1", "\x01+2", "\n@3", "Asha")] == [
        "' =1",
        "'\x01+2",
        "'\n@3",
        "Asha",
    ]


def test_a_name_cannot_add_fields_or_rows_to_the_ecr_file() -> None:
    line = files.EcrLine(
        "Asha##~#~##1\r\n2", "100000000001", D(1), D(1), D(1), D(1), D(1), D(1), D(0), D(1)
    )
    text = files.ecr([line]).text
    assert "\r\n" not in text
    assert text.split("#~#")[:2] == ["100000000001", "ASHA~~12"]
    assert len(text.split("#~#")) == 11


def test_a_persons_extras_for_a_month_stay_under_ten_thousand_crore() -> None:
    assert runs.check_extras(Decimal("60000000000"), Decimal("39999999999.99")) is None
    found = runs.check_extras(Decimal("60000000000"), Decimal("40000000000"))
    assert found is not None
    assert found.code == "payroll.extras_too_large"
    assert runs.check_extras(Decimal(0), Decimal("999999999999.99")) is not None
