import hashlib
import json
import zipfile
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from io import BytesIO
from typing import Any

from sqlalchemy import Column, LargeBinary, Table, select

from titlecrm.core.context import RequestContext
from titlecrm.metadata import metadata
from titlecrm.modules.tenants import rules
from titlecrm.modules.tenants.rules import TableReport

CHUNK = 1000


class ExportTooLarge(Exception):
    pass


@dataclass(frozen=True, slots=True)
class Built:
    content: bytes
    sha256: str
    tables: int
    rows: int


def encode(value: Any) -> Any:
    if isinstance(value, Decimal):
        return f"{value:f}"
    if isinstance(value, datetime):
        return value.astimezone(UTC).isoformat() if value.tzinfo else value.isoformat()
    if isinstance(value, date):
        return value.isoformat()
    return str(value)


def exported_tables() -> list[Table]:
    return [
        table
        for table in metadata().sorted_tables
        if (table.name == "tenants" or "tenant_id" in table.c)
        and table.name not in rules.SKIPPED_TABLES
    ]


def split_columns(table: Table) -> tuple[list[Column[Any]], list[str]]:
    kept: list[Column[Any]] = []
    left: list[str] = []
    for column in table.c:
        if rules.omitted(column.name, isinstance(column.type, LargeBinary)):
            left.append(column.name)
        else:
            kept.append(column)
    return kept, left


def erase_order() -> list[str]:
    return [table.name for table in reversed(metadata().sorted_tables) if "tenant_id" in table.c]


def entry(name: str, at: datetime) -> zipfile.ZipInfo:
    info = zipfile.ZipInfo(
        name, date_time=(at.year, at.month, at.day, at.hour, at.minute, at.second)
    )
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o644 << 16
    return info


async def write_table(
    ctx: RequestContext, archive: zipfile.ZipFile, table: Table, buffer: BytesIO
) -> TableReport:
    kept, left = split_columns(table)
    scope = table.c.id if table.name == "tenants" else table.c.tenant_id
    query = (
        select(*kept)
        .where(scope == ctx.tenant_id)
        .order_by(*table.primary_key.columns)
        .execution_options(yield_per=CHUNK)
    )
    if table.name == "audit_log":
        query = query.where(table.c.table_name.not_in(rules.CHAT_TABLES))
    count = 0
    with archive.open(entry(f"data/{table.name}.json", ctx.now), "w", force_zip64=True) as out:
        out.write(b"[")
        result = await ctx.db.stream(query)
        async for part in result.mappings().partitions(CHUNK):
            for row in part:
                text = json.dumps(dict(row), default=encode, sort_keys=True)
                out.write((",\n" if count else "\n").encode() + text.encode())
                count += 1
            if buffer.tell() > rules.EXPORT_BYTES:
                raise ExportTooLarge
        out.write(b"\n]\n" if count else b"]\n")
    return TableReport(table.name, count, tuple(left))


async def build(ctx: RequestContext, company_name: str, slug: str) -> Built:
    buffer = BytesIO()
    reports: list[TableReport] = []
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for table in exported_tables():
            reports.append(await write_table(ctx, archive, table, buffer))
        manifest = {
            "company": slug,
            "made_at": ctx.now.astimezone(UTC).isoformat(),
            "tables": [
                {"name": item.name, "rows": item.rows, "omitted_columns": list(item.omitted)}
                for item in reports
            ],
            "skipped_tables": sorted(rules.SKIPPED_TABLES),
        }
        archive.writestr(entry("manifest.json", ctx.now), json.dumps(manifest, indent=2) + "\n")
        archive.writestr(
            entry("README.txt", ctx.now), rules.readme(company_name, slug, ctx.now, reports)
        )
    content = buffer.getvalue()
    if len(content) > rules.EXPORT_BYTES:
        raise ExportTooLarge
    return Built(
        content=content,
        sha256=hashlib.sha256(content).hexdigest(),
        tables=len(reports),
        rows=sum(item.rows for item in reports),
    )
