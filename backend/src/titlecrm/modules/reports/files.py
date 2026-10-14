import csv
from io import BytesIO, StringIO

try:
    from openpyxl import Workbook
except ImportError:
    Workbook = None

from titlecrm.modules.reports import rules
from titlecrm.modules.reports.rules import ExportFormat
from titlecrm.modules.reports.schemas import ColumnKind, ReportColumn

UNITS = {ColumnKind.HOURS: " (hours)", ColumnKind.BPS: " (basis points)"}
CELL_LIMIT = 32000


def labels(columns: list[ReportColumn]) -> list[str]:
    return [spec.label + UNITS.get(spec.kind, "") for spec in columns]


def cells(row: list[str | int | None]) -> list[str | int]:
    return [
        ""
        if value is None
        else rules.safe_cell(value[:CELL_LIMIT])
        if isinstance(value, str)
        else value
        for value in row
    ]


def csv_bytes(columns: list[ReportColumn], rows: list[list[str | int | None]]) -> bytes:
    out = StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(labels(columns))
    for row in rows:
        writer.writerow(cells(row))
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
        sheet.append(cells(row))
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
