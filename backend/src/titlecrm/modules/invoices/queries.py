import csv
import io
from collections import defaultdict
from collections.abc import Collection, Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import (
    ColumnElement,
    Date,
    Select,
    SQLColumnExpression,
    and_,
    case,
    cast,
    func,
    literal,
    or_,
    select,
)

from titlecrm.core.context import RequestContext
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Invalid, NotFound
from titlecrm.core.export import defuse
from titlecrm.core.orm import contains, holds_bare, paged
from titlecrm.core.words import bare
from titlecrm.modules.clients import BillingClient, billing_clients, clients_named
from titlecrm.modules.invoices import rules
from titlecrm.modules.invoices.loading import find, present, summaries, sums
from titlecrm.modules.invoices.models import CreditNote, Invoice, InvoiceLine, Payment
from titlecrm.modules.invoices.rules import ZERO
from titlecrm.modules.invoices.schemas import (
    AgeingBuckets,
    AgeingOut,
    AgeingRow,
    GlanceFilter,
    GlanceOut,
    InvoiceCounts,
    InvoiceDetail,
    InvoiceDir,
    InvoiceFilter,
    InvoiceList,
    InvoiceListQuery,
    InvoiceOut,
    InvoicePage,
    InvoiceSort,
    InvoiceTotals,
    MatrixCell,
    MatrixClient,
    MatrixFilter,
    MatrixOut,
    MoneyFigures,
    OpenItemOut,
    StatementFilter,
    StatementLineOut,
    StatementOut,
    SummaryBy,
    SummaryFilter,
    SummaryOut,
    SummaryRow,
    ToBillOut,
    UnbilledFilter,
    UnbilledOrderOut,
)
from titlecrm.modules.orders import (
    DeliveredOrder,
    delivered_order_count,
    delivered_orders,
    order_count,
)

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
NUMBER_FROM = 3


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


def _billed() -> Select[tuple[UUID | None]]:
    return select(InvoiceLine.order_id).where(InvoiceLine.order_id.is_not(None))


def _settlement() -> tuple[ColumnElement[Decimal], ColumnElement[Decimal]]:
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
    return paid, credited


def _owing() -> ColumnElement[bool]:
    paid, credited = _settlement()
    return and_(
        Invoice.issued_on.is_not(None),
        Invoice.voided_at.is_(None),
        Invoice.total - paid - credited > 0,
    )


def _status_clause(status: rules.InvoiceStatus, today: ColumnElement[date]) -> ColumnElement[bool]:
    paid, credited = _settlement()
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


async def _where(
    ctx: RequestContext, query: Select[tuple[Invoice]], wanted: InvoiceFilter
) -> Select[tuple[Invoice]]:
    if wanted.client_id is not None:
        query = query.where(Invoice.client_id == wanted.client_id)
    if wanted.sent is not None:
        query = query.where(
            Invoice.sent_at.is_not(None) if wanted.sent else Invoice.sent_at.is_(None)
        )
    query = _issued_between(query, wanted.issued_from, wanted.issued_to)
    return await _filtered(ctx, query, wanted.status, wanted.month)


async def invoices(ctx: RequestContext, wanted: InvoicePage) -> list[InvoiceOut]:
    ctx.require("invoices.view")
    ctx.require("pricing")
    query = await _where(ctx, select(Invoice), wanted)
    found = paged(query, Invoice.created_at, Invoice.id, wanted.cursor, wanted.limit)
    rows = await ctx.db.scalars(found)
    return await summaries(ctx, list(rows))


def _month_of() -> ColumnElement[str]:
    return func.coalesce(Invoice.period_month, func.to_char(Invoice.issued_on, "YYYY-MM"))


async def _listed(
    ctx: RequestContext, wanted: InvoiceListQuery, today: ColumnElement[date], *, with_status: bool
) -> Select[tuple[Invoice]]:
    query = await _where(ctx, select(Invoice), wanted.model_copy(update={"status": None}))
    if wanted.month_from is not None:
        query = query.where(_month_of() >= wanted.month_from)
    if wanted.month_to is not None:
        query = query.where(_month_of() <= wanted.month_to)
    if wanted.q is not None:
        found = [row.id for row in await clients_named(ctx, wanted.q)]
        query = query.where(
            or_(Invoice.number.ilike(contains(wanted.q), escape="\\"), Invoice.client_id.in_(found))
        )
    if with_status and wanted.status is not None:
        query = query.where(_status_clause(wanted.status, today))
    return query


@dataclass(frozen=True, slots=True)
class InvoiceHit:
    id: UUID
    number: str | None
    client_id: UUID
    period_month: str | None
    status: str
    total: Decimal


@dataclass(frozen=True, slots=True)
class InvoiceHits:
    total: int
    hits: tuple[InvoiceHit, ...]


async def search_invoices(
    ctx: RequestContext, text: str, client_ids: Collection[UUID], limit: int
) -> InvoiceHits:
    stripped = bare(text)
    found = Invoice.client_id.in_(client_ids)
    if len(stripped) >= NUMBER_FROM:
        found = or_(found, holds_bare(Invoice.number, stripped))
    total = await ctx.db.scalar(select(func.count()).select_from(Invoice).where(found)) or 0
    rows = (
        await ctx.db.execute(
            select(
                Invoice.id,
                Invoice.number,
                Invoice.client_id,
                Invoice.period_month,
                Invoice.issued_on,
                Invoice.due_on,
                Invoice.voided_at,
                Invoice.total,
            )
            .where(found)
            .order_by(Invoice.created_at.desc(), Invoice.id.desc())
            .limit(limit)
        )
    ).all()
    paid, credited, _ = await sums(ctx, [row.id for row in rows])
    clients = await billing_clients(ctx, {row.client_id for row in rows})
    return InvoiceHits(
        total,
        tuple(
            InvoiceHit(
                row.id,
                row.number,
                row.client_id,
                row.period_month,
                rules.standing(
                    rules.Position(
                        row.issued_on is not None,
                        row.voided_at is not None,
                        row.total,
                        paid.get(row.id, ZERO),
                        credited.get(row.id, ZERO),
                        row.due_on,
                    ),
                    local_date(ctx.now, zone(clients[row.client_id].timezone)),
                ).value,
                row.total,
            )
            for row in rows
        ),
    )


async def _client_rank(ctx: RequestContext) -> ColumnElement[int]:
    ids = set(await ctx.db.scalars(select(Invoice.client_id).distinct()))
    named = await billing_clients(ctx, ids) if ids else dict[UUID, BillingClient]()
    if not named:
        return literal(0)
    order = sorted(named, key=lambda i: (named[i].name.lower(), str(i)))
    return case(*[(Invoice.client_id == i, n) for n, i in enumerate(order)], else_=len(order))


async def _ordering(
    ctx: RequestContext, wanted: InvoiceListQuery
) -> list[SQLColumnExpression[Any]]:
    paid, credited = _settlement()
    epoch = literal(date(1970, 1, 1), type_=Date())
    expressions: dict[InvoiceSort, SQLColumnExpression[Any]] = {
        InvoiceSort.NUMBER: func.coalesce(Invoice.number, ""),
        InvoiceSort.MONTH: func.coalesce(_month_of(), ""),
        InvoiceSort.ISSUED: func.coalesce(Invoice.issued_on, epoch),
        InvoiceSort.DUE: func.coalesce(Invoice.due_on, epoch),
        InvoiceSort.TOTAL: Invoice.total,
        InvoiceSort.OUTSTANDING: Invoice.total - paid - credited,
    }
    if wanted.sort is InvoiceSort.CLIENT:
        expressions[InvoiceSort.CLIENT] = await _client_rank(ctx)
    flip = wanted.dir is InvoiceDir.DESC
    if wanted.sort is InvoiceSort.OWED:
        owing = _owing()
        spread = case(
            (owing, Invoice.due_on - epoch),
            else_=epoch - func.coalesce(Invoice.issued_on, cast(Invoice.created_at, Date)),
        )
        keys = [case((owing, 0), else_=1), spread]
    else:
        keys = [expressions[wanted.sort], func.coalesce(Invoice.issued_on, epoch)]
    return [
        *[k.desc() if flip else k.asc() for k in keys],
        Invoice.id.desc() if flip else Invoice.id,
    ]


async def invoice_list(ctx: RequestContext, wanted: InvoiceListQuery) -> InvoiceList:
    ctx.require("invoices.view")
    ctx.require("pricing")
    today = await _today_by_client(ctx)
    scoped = await _listed(ctx, wanted, today, with_status=False)
    shown = await _listed(ctx, wanted, today, with_status=True)
    rows = await ctx.db.scalars(
        shown.order_by(*await _ordering(ctx, wanted)).offset(wanted.offset).limit(wanted.limit)
    )
    paid, credited = _settlement()
    issued = and_(Invoice.issued_on.is_not(None), Invoice.voided_at.is_(None))
    figures = (
        await ctx.db.execute(
            shown.with_only_columns(
                func.count(),
                func.coalesce(func.sum(Invoice.total).filter(issued), 0),
                func.coalesce(func.sum(paid).filter(issued), 0),
                func.coalesce(
                    func.sum(func.greatest(Invoice.total - paid - credited, 0)).filter(issued), 0
                ),
            )
        )
    ).one()
    tally = (
        await ctx.db.execute(
            scoped.with_only_columns(
                func.count(),
                *[func.count().filter(_status_clause(s, today)) for s in rules.InvoiceStatus],
            )
        )
    ).one()
    return InvoiceList(
        rows=await summaries(ctx, list(rows)),
        total=figures[0],
        totals=InvoiceTotals(billed=figures[1], paid=figures[2], due=figures[3]),
        counts=InvoiceCounts(
            all=tally[0],
            **{s.value: n for s, n in zip(rules.InvoiceStatus, tally[1:], strict=True)},
        ),
    )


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
        excluding=_billed(),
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
            charges=order.charges,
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
    cells: dict[tuple[UUID, str], tuple[int, Decimal]] = {}
    totals: dict[UUID, Decimal] = defaultdict(lambda: ZERO)
    month_totals: dict[str, Decimal] = defaultdict(lambda: ZERO)
    for row in rows:
        month = row.month or ""
        count, amount = cells.get((row.client_id, month), (0, ZERO))
        cells[(row.client_id, month)] = (count + 1, amount + row.total)
        totals[row.client_id] += row.total
        month_totals[month] += row.total
    names = {row.client_id: (row.client_code, row.client_name) for row in rows}
    return MatrixOut(
        months=sorted(month_totals),
        clients=[
            MatrixClient(
                client_id=client_id, code=code, name=name, total=rules.total_of([totals[client_id]])
            )
            for client_id, (code, name) in sorted(names.items(), key=lambda item: item[1])
        ],
        cells=[
            MatrixCell(
                client_id=client_id, month=month, invoices=count, amount=rules.total_of([amount])
            )
            for (client_id, month), (count, amount) in sorted(cells.items(), key=lambda i: i[0][1])
        ],
        month_totals={
            month: rules.total_of([month_totals[month]]) for month in sorted(month_totals)
        },
        grand_total=rules.total_of(totals.values()),
    )


async def export_csv(ctx: RequestContext, wanted: InvoiceFilter) -> str:
    ctx.require("invoices.view")
    ctx.require("pricing")
    query = await _where(ctx, select(Invoice).where(Invoice.number.is_not(None)), wanted)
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
    return await delivered_order_count(ctx, excluding=_billed())


def _ageing_figures(items: Sequence[tuple[rules.AgeBucket, Decimal]]) -> dict[str, Any]:
    return {
        **{
            bucket.value: rules.total_of(amount for held, amount in items if held is bucket)
            for bucket in rules.AgeBucket
        },
        "total": rules.total_of(amount for _, amount in items),
        "invoices": len(items),
    }


async def ageing(ctx: RequestContext) -> AgeingOut:
    ctx.require("invoices.view")
    ctx.require("pricing")
    found = list(
        await ctx.db.scalars(
            select(Invoice).where(_owing()).order_by(Invoice.issued_on, Invoice.id)
        )
    )
    rows = await summaries(ctx, found)
    clients = await billing_clients(ctx, {row.client_id for row in rows})
    owed: dict[UUID, list[tuple[rules.AgeBucket, Decimal]]] = defaultdict(list)
    for row in rows:
        today = local_date(ctx.now, zone(clients[row.client_id].timezone))
        late = rules.days_past_due(row.due_on or today, today)
        owed[row.client_id].append((rules.age_bucket(late), row.outstanding))
    listed = [
        AgeingRow(
            client_id=client_id,
            client_code=clients[client_id].code,
            client_name=clients[client_id].name,
            **_ageing_figures(items),
        )
        for client_id, items in owed.items()
    ]
    return AgeingOut(
        rows=sorted(listed, key=lambda row: (-row.total, row.client_code)),
        totals=AgeingBuckets(
            **_ageing_figures([item for items in owed.values() for item in items])
        ),
    )


def _figures(rows: Sequence[InvoiceOut]) -> dict[str, Any]:
    late = [row for row in rows if row.status is rules.InvoiceStatus.OVERDUE]
    return {
        "invoices": len(rows),
        "orders": sum(row.line_count for row in rows),
        "billed": rules.total_of(row.total for row in rows),
        "paid": rules.total_of(row.paid for row in rows),
        "credited": rules.total_of(row.credited for row in rows),
        "owed": rules.total_of(row.outstanding for row in rows),
        "overdue": rules.total_of(row.outstanding for row in late),
        "overdue_invoices": len(late),
    }


async def _billing(
    ctx: RequestContext, client_id: UUID | None
) -> tuple[dict[str, Any], dict[str, Any]]:
    waiting = await delivered_orders(ctx, client_id=client_id, excluding=_billed())
    paid, credited = _settlement()
    late = _status_clause(rules.InvoiceStatus.OVERDUE, await _today_by_client(ctx))
    each = select(
        Invoice.total,
        paid.label("paid"),
        credited.label("credited"),
        (Invoice.total - paid - credited).label("owed"),
        late.label("late"),
        select(func.count())
        .where(InvoiceLine.invoice_id == Invoice.id)
        .scalar_subquery()
        .label("lines"),
    ).where(Invoice.issued_on.is_not(None))
    if client_id is not None:
        each = each.where(Invoice.client_id == client_id)
    row = each.subquery()
    found = (
        await ctx.db.execute(
            select(
                func.count(),
                func.coalesce(func.sum(row.c.lines), 0),
                func.coalesce(func.sum(row.c.total), 0),
                func.coalesce(func.sum(row.c.paid), 0),
                func.coalesce(func.sum(row.c.credited), 0),
                func.coalesce(func.sum(row.c.owed), 0),
                func.coalesce(func.sum(row.c.owed).filter(row.c.late), 0),
                func.count().filter(row.c.late),
            )
        )
    ).one()
    figures = dict(zip(MoneyFigures.model_fields, found, strict=True))
    for name in ("billed", "paid", "credited", "owed", "overdue"):
        figures[name] = rules.total_of([figures[name]])
    return figures, {
        "unbilled_orders": len(waiting),
        "unbilled_amount": rules.total_of(order.fee + order.charges for order in waiting),
        "clients_to_bill": len({order.client_id for order in waiting}),
    }


async def glance(ctx: RequestContext, wanted: GlanceFilter) -> GlanceOut:
    ctx.require("invoices.view")
    ctx.require("pricing")
    figures, unbilled = await _billing(ctx, wanted.client_id)
    return GlanceOut(
        **figures,
        **unbilled,
        lifetime_orders=await order_count(ctx, client_id=wanted.client_id),
    )


@dataclass(frozen=True, slots=True)
class BillingGlance:
    unbilled_orders: int
    unbilled_amount: Decimal
    clients_to_bill: int
    owed: Decimal
    overdue: Decimal
    overdue_invoices: int


async def billing_glance(ctx: RequestContext) -> BillingGlance:
    figures, unbilled = await _billing(ctx, None)
    return BillingGlance(
        **unbilled,
        owed=figures["owed"],
        overdue=figures["overdue"],
        overdue_invoices=figures["overdue_invoices"],
    )


async def summary(ctx: RequestContext, wanted: SummaryFilter) -> SummaryOut:
    ctx.require("invoices.view")
    ctx.require("pricing")
    rows = await _issued_invoices(ctx, None, wanted.issued_from, wanted.issued_to)
    groups: dict[str | UUID, list[InvoiceOut]] = defaultdict(list)
    for row in rows:
        key = (row.month or "") if wanted.by is SummaryBy.MONTH else row.client_id
        groups[key].append(row)
    listed = [
        SummaryRow(
            month=items[0].month if wanted.by is SummaryBy.MONTH else None,
            client_id=items[0].client_id if wanted.by is SummaryBy.CLIENT else None,
            client_code=items[0].client_code if wanted.by is SummaryBy.CLIENT else None,
            client_name=items[0].client_name if wanted.by is SummaryBy.CLIENT else None,
            **_figures(items),
        )
        for items in groups.values()
    ]
    if wanted.by is SummaryBy.MONTH:
        listed.sort(key=lambda row: row.month or "")
    else:
        listed.sort(key=lambda row: (-row.billed, row.client_code or ""))
    return SummaryOut(rows=listed, totals=MoneyFigures(**_figures(rows)))


async def to_bill(ctx: RequestContext) -> list[ToBillOut]:
    ctx.require("invoices.view")
    ctx.require("pricing")
    waiting = await delivered_orders(ctx, excluding=_billed())
    clients = await billing_clients(ctx, {order.client_id for order in waiting})
    groups: dict[tuple[UUID, str | None], list[DeliveredOrder]] = defaultdict(list)
    for order in waiting:
        client = clients[order.client_id]
        month = (
            None
            if client.invoices_every_order
            else rules.delivery_month(order.delivered_at, zone(client.timezone))
        )
        groups[(client.id, month)].append(order)
    drafts = await ctx.db.execute(
        select(Invoice.client_id, Invoice.period_month, Invoice.id).where(
            Invoice.issued_on.is_(None),
            Invoice.voided_at.is_(None),
            Invoice.period_month.is_not(None),
            Invoice.client_id.in_(list(clients)),
        )
    )
    held = {(client_id, month): draft_id for client_id, month, draft_id in drafts.tuples()}
    listed = [
        ToBillOut(
            client_id=client_id,
            client_code=clients[client_id].code,
            client_name=clients[client_id].name,
            invoices_every_order=clients[client_id].invoices_every_order,
            month=month,
            orders=len(items),
            amount=rules.total_of(order.fee + order.charges for order in items),
            oldest_delivered_at=items[0].delivered_at,
            open_draft_id=held.get((client_id, month)),
        )
        for (client_id, month), items in groups.items()
    ]
    return sorted(listed, key=lambda row: (row.client_code, row.month or ""))


async def statement(ctx: RequestContext, wanted: StatementFilter) -> StatementOut:
    ctx.require("invoices.view")
    ctx.require("pricing")
    client = (await billing_clients(ctx, [wanted.client_id])).get(wanted.client_id)
    if client is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    today = local_date(ctx.now, zone(client.timezone))
    found = await ctx.db.scalars(
        select(Invoice)
        .where(Invoice.client_id == client.id, Invoice.issued_on.is_not(None))
        .order_by(Invoice.issued_on, Invoice.number)
    )
    rows = await summaries(ctx, list(found))
    numbers = {row.id: row.number or "" for row in rows}
    payments = await ctx.db.scalars(
        select(Payment)
        .where(Payment.invoice_id.in_(list(numbers)))
        .order_by(Payment.received_on, Payment.created_at, Payment.id)
    )
    notes = await ctx.db.scalars(
        select(CreditNote)
        .where(CreditNote.invoice_id.in_(list(numbers)))
        .order_by(CreditNote.issued_on, CreditNote.number)
    )
    made = rules.statement(
        [
            rules.Billed(
                row.id,
                numbers[row.id],
                row.issued_on or today,
                row.month,
                row.line_count,
                row.total,
                row.due_on or today,
                row.outstanding,
            )
            for row in rows
        ],
        [
            rules.Received(
                paid.invoice_id,
                numbers[paid.invoice_id],
                paid.received_on,
                paid.method,
                paid.reference,
                paid.amount,
            )
            for paid in payments
        ],
        [
            rules.Credited(
                note.invoice_id,
                numbers[note.invoice_id],
                note.issued_on,
                note.number,
                note.reason_note,
                note.amount,
            )
            for note in notes
        ],
        today,
    )
    return StatementOut(
        client_id=client.id,
        client_code=client.code,
        client_name=client.name,
        today=today,
        lines=[StatementLineOut.model_validate(line) for line in made.lines],
        open=[
            OpenItemOut(
                invoice_id=item.invoice.invoice_id,
                number=item.invoice.number,
                due_on=item.invoice.due,
                days_late=item.days_late,
                balance=item.invoice.balance,
            )
            for item in made.open
        ],
        owed=made.owed,
        overdue=made.overdue,
    )
