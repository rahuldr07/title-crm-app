import csv
import io
from datetime import date
from uuid import UUID

from sqlalchemy import Select, select

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import zone
from titlecrm.modules.clients import billing_clients
from titlecrm.modules.invoices import rules
from titlecrm.modules.invoices.loading import find, present, summaries
from titlecrm.modules.invoices.models import Invoice, InvoiceLine
from titlecrm.modules.invoices.rules import ZERO
from titlecrm.modules.invoices.schemas import (
    InvoiceDetail,
    InvoiceFilter,
    InvoiceOut,
    MatrixCell,
    MatrixClient,
    MatrixFilter,
    MatrixOut,
    UnbilledFilter,
    UnbilledOrderOut,
)
from titlecrm.modules.orders import delivered_order_count, delivered_orders

COLUMNS = (
    "Invoice",
    "Client code",
    "Client",
    "Month",
    "Issued",
    "Due",
    "Status",
    "Total",
    "Paid",
    "Credited",
    "Outstanding",
)
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def _issued_between(
    query: Select[tuple[Invoice]], start: date | None, end: date | None
) -> Select[tuple[Invoice]]:
    if start is not None:
        query = query.where(Invoice.issued_on >= start)
    if end is not None:
        query = query.where(Invoice.issued_on <= end)
    return query


def _safe(value: str) -> str:
    return f"'{value}" if value.startswith(FORMULA_STARTS) else value


async def invoices(ctx: RequestContext, wanted: InvoiceFilter) -> list[InvoiceOut]:
    ctx.require("invoices.view")
    ctx.require("pricing")
    query = select(Invoice)
    if wanted.client_id is not None:
        query = query.where(Invoice.client_id == wanted.client_id)
    query = _issued_between(query, wanted.issued_from, wanted.issued_to)
    rows = await ctx.db.scalars(query.order_by(Invoice.created_at.desc(), Invoice.id.desc()))
    shaped = await summaries(ctx, list(rows))
    return [
        row
        for row in shaped
        if (wanted.status is None or row.status == wanted.status)
        and (wanted.month is None or row.month == wanted.month)
    ]


async def invoice(ctx: RequestContext, invoice_id: UUID) -> InvoiceDetail:
    ctx.require("invoices.view")
    ctx.require("pricing")
    return await present(ctx, await find(ctx, invoice_id))


async def unbilled(ctx: RequestContext, wanted: UnbilledFilter) -> list[UnbilledOrderOut]:
    ctx.require("invoices.view")
    ctx.require("pricing")
    waiting = await delivered_orders(
        ctx,
        client_id=wanted.client_id,
        excluding=select(InvoiceLine.order_id).where(InvoiceLine.order_id.is_not(None)),
    )
    clients = await billing_clients(ctx, {order.client_id for order in waiting})
    return [
        UnbilledOrderOut(
            order_id=order.id,
            number=order.number,
            client_id=order.client_id,
            client_code=clients[order.client_id].code,
            client_name=clients[order.client_id].name,
            invoices_every_order=clients[order.client_id].invoices_every_order,
            client_file_number=order.client_file_number,
            delivered_at=order.delivered_at,
            month=rules.delivery_month(order.delivered_at, zone(clients[order.client_id].timezone)),
            fee=order.fee,
        )
        for order in waiting
    ]


async def _issued_invoices(
    ctx: RequestContext, status: rules.InvoiceStatus | None, start: date | None, end: date | None
) -> list[InvoiceOut]:
    query = select(Invoice).where(Invoice.issued_on.is_not(None))
    rows = await ctx.db.scalars(
        _issued_between(query, start, end).order_by(Invoice.issued_on, Invoice.id)
    )
    return [
        row for row in await summaries(ctx, list(rows)) if status is None or row.status == status
    ]


async def matrix(ctx: RequestContext, wanted: MatrixFilter) -> MatrixOut:
    ctx.require("invoices.view")
    ctx.require("pricing")
    rows = await _issued_invoices(ctx, wanted.status, wanted.issued_from, wanted.issued_to)
    cells: dict[tuple[UUID, str], tuple[int, rules.Decimal]] = {}
    for row in rows:
        month = row.month or ""
        count, amount = cells.get((row.client_id, month), (0, ZERO))
        cells[(row.client_id, month)] = (count + 1, amount + row.total)
    months = sorted({month for _, month in cells})
    names = {row.client_id: (row.client_code, row.client_name) for row in rows}
    totals = {
        client_id: rules.total_of(
            amount for (owner, _), (_, amount) in cells.items() if owner == client_id
        )
        for client_id in names
    }
    return MatrixOut(
        months=months,
        clients=[
            MatrixClient(client_id=client_id, code=code, name=name, total=totals[client_id])
            for client_id, (code, name) in sorted(names.items(), key=lambda item: item[1])
        ],
        cells=[
            MatrixCell(
                client_id=client_id, month=month, invoices=count, amount=rules.total_of([amount])
            )
            for (client_id, month), (count, amount) in sorted(cells.items(), key=lambda i: i[0][1])
        ],
        month_totals={
            month: rules.total_of(
                amount for (_, held), (_, amount) in cells.items() if held == month
            )
            for month in months
        },
        grand_total=rules.total_of(totals.values()),
    )


async def export_csv(ctx: RequestContext, wanted: InvoiceFilter) -> str:
    ctx.require("invoices.view")
    ctx.require("pricing")
    rows = [row for row in await invoices(ctx, wanted) if row.number is not None]
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(COLUMNS)
    for row in rows:
        writer.writerow(
            [
                row.number,
                _safe(row.client_code),
                _safe(row.client_name),
                row.month or "",
                row.issued_on.isoformat() if row.issued_on else "",
                row.due_on.isoformat() if row.due_on else "",
                row.status.value,
                f"{row.total:.2f}",
                f"{row.paid:.2f}",
                f"{row.credited:.2f}",
                f"{row.outstanding:.2f}",
            ]
        )
    return out.getvalue()


async def unbilled_total(ctx: RequestContext) -> int:
    return await delivered_order_count(
        ctx, excluding=select(InvoiceLine.order_id).where(InvoiceLine.order_id.is_not(None))
    )
