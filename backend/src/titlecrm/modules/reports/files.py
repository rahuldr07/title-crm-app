import csv
import re
from decimal import Decimal, InvalidOperation
from io import BytesIO, StringIO
from typing import Any, cast

try:
    from openpyxl import Workbook
    from openpyxl.cell import WriteOnlyCell
except ImportError:
    Workbook = None

from titlecrm.modules.reports import rules
from titlecrm.modules.reports.rules import ExportFormat
from titlecrm.modules.reports.schemas import ColumnKind, ReportColumn

UNITS = {ColumnKind.HOURS: " (hours)", ColumnKind.BPS: " (basis points)"}
CELL_LIMIT = 32000
ILLEGAL = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f]")


def labels(columns: list[ReportColumn]) -> list[str]:
    return [spec.label + UNITS.get(spec.kind, "") for spec in columns]


def clean(value: str) -> str:
    return ILLEGAL.sub("", value[:CELL_LIMIT])


def cell(spec: ReportColumn, value: str | int | None) -> str | int:
    if value is None:
        return ""
    if isinstance(value, str):
        text = clean(value)
        return rules.safe_cell(text) if spec.kind is ColumnKind.TEXT else text
    return value


def cells(columns: list[ReportColumn], row: list[str | int | None]) -> list[str | int]:
    return [cell(spec, value) for spec, value in zip(columns, row, strict=False)]


def number(spec: ReportColumn, value: str | int | None) -> object:
    if value is None:
        return ""
    if spec.kind is ColumnKind.TEXT or isinstance(value, bool):
        return cell(spec, value)
    try:
        return int(value) if isinstance(value, int) else Decimal(value)
    except InvalidOperation:
        return cell(spec, value)


def sheet_row(sheet: Any, columns: list[ReportColumn], row: list[str | int | None]) -> list[Any]:
    out: list[Any] = []
    for spec, value in zip(columns, row, strict=False):
        found = number(spec, value)
        if isinstance(found, Decimal):
            made = WriteOnlyCell(sheet, value=cast("Any", found))
            made.number_format = "0.00"
            out.append(made)
        else:
            out.append(found)
    return out


def csv_bytes(columns: list[ReportColumn], rows: list[list[str | int | None]]) -> bytes:
    out = StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(labels(columns))
    for row in rows:
        writer.writerow(cells(columns, row))
    return out.getvalue().encode("utf-8-sig")


def xlsx_available() -> bool:
    return Workbook is not None


def xlsx_bytes(columns: list[ReportColumn], rows: list[list[str | int | None]]) -> bytes:
    if Workbook is None:
        raise RuntimeError("openpyxl is not installed")
    book = Workbook(write_only=True)
    sheet = book.create_sheet("Report")
    sheet.append(labels(columns))
    for row in rows:
        sheet.append(sheet_row(sheet, columns, row))
    out = BytesIO()
    book.save(out)
    return out.getvalue()


def render(
    wanted: ExportFormat, columns: list[ReportColumn], rows: list[list[str | int | None]]
) -> tuple[ExportFormat, bytes, str | None]:
    if wanted is ExportFormat.XLSX:
        if xlsx_available():
            return ExportFormat.XLSX, xlsx_bytes(columns, rows), None
        return (
            ExportFormat.CSV,
            csv_bytes(columns, rows),
            "Spreadsheet files are not available on this server, so this is a CSV file.",
        )
    return ExportFormat.CSV, csv_bytes(columns, rows), None
