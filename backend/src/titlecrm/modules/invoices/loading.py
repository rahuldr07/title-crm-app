from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.orm import InstrumentedAttribute

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import NotFound
from titlecrm.modules.clients import BillingClient, billing_clients
from titlecrm.modules.invoices import rules
from titlecrm.modules.invoices.models import CreditNote, Invoice, InvoiceLine, Payment
from titlecrm.modules.invoices.schemas import (
    CreditNoteOut,
    InvoiceDetail,
    InvoiceOut,
    LineOut,
    PaymentOut,
    ProductLineOut,
)


async def _grouped[T](
    ctx: RequestContext,
    key: InstrumentedAttribute[UUID],
    value: ColumnElement[T],
    ids: Sequence[UUID],
) -> dict[UUID, T]:
    found = await ctx.db.execute(select(key, value).where(key.in_(ids)).group_by(key))
    return dict(found.tuples().all())


async def sums(
    ctx: RequestContext, ids: Sequence[UUID]
) -> tuple[dict[UUID, Decimal], dict[UUID, Decimal], dict[UUID, int]]:
    return (
        await _grouped(ctx, Payment.invoice_id, func.sum(Payment.amount), ids),
        await _grouped(ctx, CreditNote.invoice_id, func.sum(CreditNote.amount), ids),
        await _grouped(ctx, InvoiceLine.invoice_id, func.count(), ids),
    )


@dataclass(frozen=True, slots=True)
class Tally:
    paid: Decimal
    credited: Decimal
    lines: int


def position_of(row: Invoice, paid: Decimal, credited: Decimal) -> rules.Position:
    return rules.Position(
        row.issued_on is not None, row.voided_at is not None, row.total, paid, credited, row.due_on
    )


def standing_of(
    ctx: RequestContext, position: rules.Position, timezone: str
) -> rules.InvoiceStatus:
    return rules.standing(position, local_date(ctx.now, zone(timezone)))


def shape(ctx: RequestContext, row: Invoice, client: BillingClient, tally: Tally) -> InvoiceOut:
    position = position_of(row, tally.paid, tally.credited)
    held = row.client_snapshot or {"code": client.code, "name": client.name}
    return InvoiceOut(
        id=row.id,
        number=row.number,
        client_id=row.client_id,
        client_code=held["code"],
        client_name=held["name"],
        period_month=row.period_month,
        month=rules.invoice_month(row.period_month, row.issued_on),
        issued_on=row.issued_on,
        due_on=row.due_on,
        status=standing_of(ctx, position, client.timezone),
        partly_paid=rules.is_partly_paid(position),
        line_count=tally.lines,
        subtotal=row.subtotal,
        total=row.total,
        paid=tally.paid,
        credited=tally.credited,
        outstanding=rules.outstanding(row.total, tally.paid, tally.credited),
        voided_at=row.voided_at,
        sent_at=row.sent_at,
        sent_to=row.sent_to,
        created_at=row.created_at,
    )


async def summaries(ctx: RequestContext, rows: Sequence[Invoice]) -> list[InvoiceOut]:
    if not rows:
        return []
    ids = [row.id for row in rows]
    paid, credited, counts = await sums(ctx, ids)
    clients = await billing_clients(ctx, {row.client_id for row in rows})
    return [
        shape(
            ctx,
            row,
            clients[row.client_id],
            Tally(
                paid.get(row.id, rules.ZERO),
                credited.get(row.id, rules.ZERO),
                counts.get(row.id, 0),
            ),
        )
        for row in rows
    ]


async def present(ctx: RequestContext, row: Invoice) -> InvoiceDetail:
    [base] = await summaries(ctx, [row])
    lines = list(
        await ctx.db.scalars(
            select(InvoiceLine)
            .where(InvoiceLine.invoice_id == row.id)
            .order_by(InvoiceLine.created_at, InvoiceLine.id)
        )
    )
    grouped = rules.group_lines(
        rules.ProductLine(
            line.product_code, line.product_name, line.quantity, line.unit_amount, line.amount
        )
        for line in lines
        if line.cost_id is None
    )
    payments = await ctx.db.scalars(
        select(Payment)
        .where(Payment.invoice_id == row.id)
        .order_by(Payment.received_on, Payment.id)
    )
    notes = await ctx.db.scalars(
        select(CreditNote).where(CreditNote.invoice_id == row.id).order_by(CreditNote.number)
    )
    return InvoiceDetail(
        **base.model_dump(),
        void_note=row.void_note,
        client_snapshot=row.client_snapshot,
        lines=[LineOut.model_validate(line) for line in lines],
        by_product=[ProductLineOut.model_validate(group) for group in grouped],
        payments=[PaymentOut.model_validate(payment) for payment in payments],
        credit_notes=[CreditNoteOut.model_validate(note) for note in notes],
    )


async def find(ctx: RequestContext, invoice_id: UUID, *, lock: bool = False) -> Invoice:
    query = select(Invoice).where(Invoice.id == invoice_id)
    if lock:
        query = query.with_for_update(of=Invoice, key_share=True).execution_options(
            populate_existing=True
        )
    found = await ctx.db.scalar(query)
    if found is None:
        raise NotFound("invoices.not_found", "There is no such invoice.")
    return found


def group_by_client(rows: Sequence[Invoice]) -> dict[UUID, list[Invoice]]:
    grouped: dict[UUID, list[Invoice]] = defaultdict(list)
    for row in rows:
        grouped[row.client_id].append(row)
    return grouped
