import csv
import io
from datetime import date
from uuid import UUID

from sqlalchemy import ColumnElement, Date, Select, and_, case, func, literal, select, tuple_

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Invalid
from titlecrm.core.export import defuse
from titlecrm.modules.clients import BillingClient, billing_clients
from titlecrm.modules.invoices import rules
from titlecrm.modules.invoices.loading import find, present, summaries
from titlecrm.modules.invoices.models import CreditNote, Invoice, InvoiceLine, Payment
from titlecrm.modules.invoices.rules import ZERO
from titlecrm.modules.invoices.schemas import (
    InvoiceDetail,
    InvoiceFilter,
    InvoiceOut,
    InvoicePage,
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
EXPORT_LIMIT = 5000


def _issued_between(
    query: Select[tuple[Invoice]], start: date | None, end: date | None
) -> Select[tuple[Invoice]]:
    if start is not None:
        query = query.where(Invoice.issued_on >= start)
    if end is not None:
        query = query.where(Invoice.issued_on <= end)
    return query


async def _today_by_client(ctx: RequestContext) -> ColumnElement[date]:
    ids = set(await ctx.db.scalars(select(Invoice.client_id).distinct()))
    clients = await billing_clients(ctx, ids) if ids else dict[UUID, BillingClient]()
    fallback = literal(local_date(ctx.now, zone("UTC")), type_=Date())
    if not clients:
        return fallback
    return case(
        *[
            (
                Invoice.client_id == client_id,
                literal(local_date(ctx.now, zone(found.timezone)), type_=Date()),
            )
            for client_id, found in clients.items()
        ],
        else_=fallback,
    )


def _status_clause(status: rules.InvoiceStatus, today: ColumnElement[date]) -> ColumnElement[bool]:
    paid = (
        select(func.coalesce(func.sum(Payment.amount), 0))
        .where(Payment.invoice_id == Invoice.id)
        .scalar_subquery()
    )
    credited = (
        select(func.coalesce(func.sum(CreditNote.amount), 0))
        .where(CreditNote.invoice_id == Invoice.id)
        .scalar_subquery()
    )
    issued = and_(Invoice.issued_on.is_not(None), Invoice.voided_at.is_(None))
    settled = Invoice.total - paid - credited <= 0
    late = and_(~settled, Invoice.due_on < today)
    open_on_time = and_(issued, ~settled, ~late)
    clauses: dict[rules.InvoiceStatus, ColumnElement[bool]] = {
        rules.InvoiceStatus.VOID: Invoice.voided_at.is_not(None),
        rules.InvoiceStatus.DRAFT: and_(Invoice.issued_on.is_(None), Invoice.voided_at.is_(None)),
        rules.InvoiceStatus.PAID: and_(issued, settled, paid > 0),
        rules.InvoiceStatus.CREDITED: and_(issued, settled, paid <= 0),
        rules.InvoiceStatus.OVERDUE: and_(issued, late),
        rules.InvoiceStatus.PARTLY_PAID: and_(open_on_time, paid > 0),
        rules.InvoiceStatus.ISSUED: and_(open_on_time, paid <= 0),
    }
    return clauses[status]


async def _filtered(
    ctx: RequestContext,
    query: Select[tuple[Invoice]],
    status: rules.InvoiceStatus | None,
    month: str | None = None,
) -> Select[tuple[Invoice]]:
    if month is not None:
        query = query.where(
            func.coalesce(Invoice.period_month, func.to_char(Invoice.issued_on, "YYYY-MM")) == month
        )
    if status is not None:
        query = query.where(_status_clause(status, await _today_by_client(ctx)))
    return query


async def invoices(ctx: RequestContext, wanted: InvoicePage) -> list[InvoiceOut]:
    ctx.require("invoices.view")
    ctx.require("pricing")
    query = select(Invoice)
    if wanted.client_id is not None:
        query = query.where(Invoice.client_id == wanted.client_id)
    query = _issued_between(query, wanted.issued_from, wanted.issued_to)
    query = await _filtered(ctx, query, wanted.status, wanted.month)
    if wanted.before_created_at is not None and wanted.before_id is not None:
        query = query.where(
            tuple_(Invoice.created_at, Invoice.id)
            < tuple_(literal(wanted.before_created_at), literal(wanted.before_id))
        )
    rows = await ctx.db.scalars(
        query.order_by(Invoice.created_at.desc(), Invoice.id.desc()).limit(wanted.limit)
    )
    return await summaries(ctx, list(rows))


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
        after=(wanted.after_delivered_at, wanted.after_id)
        if wanted.after_delivered_at is not None and wanted.after_id is not None
        else None,
        limit=wanted.limit,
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
    query = await _filtered(
        ctx,
        _issued_between(select(Invoice).where(Invoice.issued_on.is_not(None)), start, end),
        status,
    )
    rows = await ctx.db.scalars(query.order_by(Invoice.issued_on, Invoice.id))
    return await summaries(ctx, list(rows))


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
    query = select(Invoice).where(Invoice.number.is_not(None))
    if wanted.client_id is not None:
        query = query.where(Invoice.client_id == wanted.client_id)
    query = await _filtered(
        ctx,
        _issued_between(query, wanted.issued_from, wanted.issued_to),
        wanted.status,
        wanted.month,
    )
    found = list(
        await ctx.db.scalars(
            query.order_by(Invoice.created_at.desc(), Invoice.id.desc()).limit(EXPORT_LIMIT + 1)
        )
    )
    if len(found) > EXPORT_LIMIT:
        raise Invalid(
            "invoices.export_too_large",
            f"That export would hold more than {EXPORT_LIMIT} invoices; narrow the filter.",
        )
    rows = await summaries(ctx, found)
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(COLUMNS)
    for row in rows:
        writer.writerow(
            [
                row.number,
                defuse(row.client_code),
                defuse(row.client_name),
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
