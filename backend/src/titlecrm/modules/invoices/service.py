from collections.abc import Sequence
from datetime import date
from decimal import Decimal
from uuid import UUID

from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.counters import next_number
from titlecrm.core.dates import local_date, zone
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.core.models import Counter
from titlecrm.core.refusal import Refusal
from titlecrm.modules.clients import BillingClient, ProductLabel, billing_clients, product_labels
from titlecrm.modules.invoices import rules
from titlecrm.modules.invoices.loading import find, present, sums
from titlecrm.modules.invoices.models import CreditNote, Invoice, InvoiceLine, Payment
from titlecrm.modules.invoices.schemas import (
    CreditNoteCreate,
    DraftCreate,
    InvoiceDetail,
    InvoiceIssue,
    InvoiceVoid,
    PaymentCreate,
)
from titlecrm.modules.orders import (
    BillableCharge,
    DeliveredOrder,
    billable_charges,
    delivered_orders,
    hold_delivered,
)

INVOICE_PREFIX = "INV"
CREDIT_PREFIX = "CN"
NUMBER_WIDTH = 4


def _invoice_number(on: date, value: int) -> str:
    return f"{INVOICE_PREFIX}-{on.year:04d}-{value:0{NUMBER_WIDTH}d}"


def _credit_number(value: int) -> str:
    return f"{CREDIT_PREFIX}-{value:0{NUMBER_WIDTH}d}"


async def _client_of(ctx: RequestContext, client_id: UUID) -> BillingClient:
    found = (await billing_clients(ctx, [client_id])).get(client_id)
    if found is None:
        raise NotFound("clients.client_not_found", "There is no such client.")
    return found


def _delivered_of(
    order: DeliveredOrder, product: ProductLabel, charges: Sequence[BillableCharge]
) -> rules.Delivered:
    return rules.Delivered(
        order.id,
        order.number,
        order.client_file_number,
        order.property_street,
        order.property_city,
        order.property_state,
        order.delivered_at,
        order.fee,
        product.code,
        product.name,
        tuple(
            rules.Charge(c.cost_id, c.description, c.amount)
            for c in charges
            if c.order_id == order.id
        ),
    )


async def create_draft(ctx: RequestContext, body: DraftCreate) -> InvoiceDetail:
    ctx.require("invoices.manage")
    ctx.require("pricing")
    await ctx.set_command("invoices.create_draft")
    client = await _client_of(ctx, body.client_id)
    tz = zone(client.timezone)
    waiting = await delivered_orders(
        ctx,
        client_id=client.id,
        excluding=select(InvoiceLine.order_id).where(InvoiceLine.order_id.is_not(None)),
    )
    products = await product_labels(ctx, {order.product_id for order in waiting})
    await hold_delivered(ctx, [order.id for order in waiting])
    charges = await billable_charges(ctx, [order.id for order in waiting])
    plan = rules.plan_draft(
        [_delivered_of(order, products[order.product_id], charges) for order in waiting],
        every_order=client.invoices_every_order,
        month=body.month,
        order_id=body.order_id,
        tz=tz,
    )
    if isinstance(plan, Refusal):
        raise refused(plan)
    lines = [line for order in plan for line in rules.lines_for(order)]
    total = rules.total_of(line.amount for line in lines)
    made = Invoice(
        tenant_id=ctx.tenant_id,
        client_id=client.id,
        period_month=None if client.invoices_every_order else body.month,
        subtotal=total,
        total=total,
        client_snapshot={},
        created_by_id=ctx.user_id,
    )
    try:
        async with ctx.db.begin_nested():
            ctx.db.add(made)
            await ctx.db.flush()
            ctx.db.add_all(
                InvoiceLine(
                    tenant_id=ctx.tenant_id,
                    invoice_id=made.id,
                    order_id=line.order_id,
                    cost_id=line.cost_id,
                    description=line.description,
                    quantity=line.quantity,
                    unit_amount=line.unit_amount,
                    amount=line.amount,
                    product_code=line.product_code,
                    product_name=line.product_name,
                )
                for line in lines
            )
            await ctx.db.flush()
    except IntegrityError as error:
        raise Conflict(
            "invoices.already_billed",
            "Another draft or invoice already covers these orders or this month.",
        ) from error
    return await present(ctx, made)


async def issue_invoice(ctx: RequestContext, invoice_id: UUID, body: InvoiceIssue) -> InvoiceDetail:
    ctx.require("invoices.manage")
    ctx.require("pricing")
    await ctx.set_command("invoices.issue")
    found = await find(ctx, invoice_id, lock=True)
    if found.voided_at is not None:
        raise Conflict("invoices.voided", "That draft was voided.")
    if found.issued_on is not None:
        raise Conflict("invoices.already_issued", "That invoice is already issued.")
    client = await _client_of(ctx, found.client_id)
    today = local_date(ctx.now, zone(client.timezone))
    issued_on = body.issued_on or today
    lines = list(
        await ctx.db.scalars(select(InvoiceLine).where(InvoiceLine.invoice_id == found.id))
    )
    still = await hold_delivered(
        ctx, [line.order_id for line in lines if line.order_id is not None]
    )
    if any(line.order_id not in still for line in lines if line.order_id is not None):
        raise Conflict(
            "invoices.order_changed",
            "An order on this draft is no longer delivered, so void the draft and start again.",
        )
    total = rules.total_of(line.amount for line in lines)
    problem = rules.check_issue(total, issued_on, today)
    if problem is not None:
        raise refused(problem)
    found.number = _invoice_number(issued_on, await next_number(ctx, Counter.INVOICE))
    found.issued_on = issued_on
    found.due_on = rules.due_on(issued_on, client.payment_terms_days)
    found.subtotal = total
    found.total = total
    found.issued_by_id = ctx.user_id
    found.client_snapshot = {
        "code": client.code,
        "name": client.name,
        "payment_terms_days": client.payment_terms_days,
        "timezone": client.timezone,
        "invoices_every_order": client.invoices_every_order,
    }
    await ctx.db.flush()
    return await present(ctx, found)


async def void_draft(ctx: RequestContext, invoice_id: UUID, body: InvoiceVoid) -> InvoiceDetail:
    ctx.require("invoices.manage")
    ctx.require("pricing")
    await ctx.set_command("invoices.void_draft")
    found = await find(ctx, invoice_id, lock=True)
    if found.issued_on is not None:
        raise Conflict("invoices.not_a_draft", "An issued invoice is corrected with a credit note.")
    if found.voided_at is not None:
        raise Conflict("invoices.voided", "That draft was already voided.")
    await ctx.db.execute(delete(InvoiceLine).where(InvoiceLine.invoice_id == found.id))
    found.voided_at = ctx.now
    found.void_note = body.note
    await ctx.db.flush()
    return await present(ctx, found)


async def _issued(ctx: RequestContext, invoice_id: UUID) -> Invoice:
    found = await find(ctx, invoice_id, lock=True)
    if found.issued_on is None:
        raise Conflict("invoices.not_issued", "That invoice is still a draft.")
    return found


async def _owed(ctx: RequestContext, found: Invoice) -> Decimal:
    paid, credited, _ = await sums(ctx, [found.id])
    return rules.outstanding(
        found.total, paid.get(found.id, rules.ZERO), credited.get(found.id, rules.ZERO)
    )


async def record_payment(
    ctx: RequestContext, invoice_id: UUID, body: PaymentCreate
) -> InvoiceDetail:
    ctx.require("payments.record")
    ctx.require("pricing")
    await ctx.set_command("invoices.record_payment")
    found = await _issued(ctx, invoice_id)
    client = await _client_of(ctx, found.client_id)
    today = local_date(ctx.now, zone(client.timezone))
    received_on = body.received_on or today
    problem = rules.check_payment(
        body.amount, await _owed(ctx, found), received_on, found.issued_on or today, today
    )
    if problem is not None:
        raise refused(problem)
    ctx.db.add(
        Payment(
            tenant_id=ctx.tenant_id,
            invoice_id=found.id,
            received_on=received_on,
            amount=body.amount,
            method=body.method,
            reference=body.reference,
            created_by_id=ctx.user_id,
        )
    )
    await ctx.db.flush()
    return await present(ctx, found)


async def create_credit_note(
    ctx: RequestContext, invoice_id: UUID, body: CreditNoteCreate
) -> InvoiceDetail:
    ctx.require("invoices.manage")
    ctx.require("pricing")
    await ctx.set_command("invoices.create_credit_note")
    found = await _issued(ctx, invoice_id)
    client = await _client_of(ctx, found.client_id)
    today = local_date(ctx.now, zone(client.timezone))
    issued_on = body.issued_on or today
    problem = rules.check_credit_date(issued_on, found.issued_on or today, today)
    if problem is not None:
        raise refused(problem)
    amount = rules.credit_amount(body.amount, await _owed(ctx, found))
    if isinstance(amount, Refusal):
        raise refused(amount)
    number = _credit_number(await next_number(ctx, Counter.CREDIT_NOTE))
    ctx.db.add(
        CreditNote(
            tenant_id=ctx.tenant_id,
            number=number,
            invoice_id=found.id,
            issued_on=issued_on,
            amount=amount,
            reason_note=body.reason_note,
            created_by_id=ctx.user_id,
        )
    )
    await ctx.db.flush()
    return await present(ctx, found)


async def mark_sent(ctx: RequestContext, invoice_id: UUID) -> InvoiceDetail:
    ctx.require("invoices.manage")
    ctx.require("pricing")
    await ctx.set_command("invoices.mark_sent")
    found = await find(ctx, invoice_id, lock=True)
    client = await _client_of(ctx, found.client_id)
    sent_on = local_date(found.sent_at, zone(client.timezone)) if found.sent_at else None
    problem = rules.check_send(
        number=found.number, sent_on=sent_on, client=client.name, email=client.billing_email
    )
    if problem is not None:
        raise refused(problem)
    found.sent_at = ctx.now
    found.sent_to = client.billing_email
    found.sent_by_id = ctx.user_id
    await ctx.db.flush()
    return await present(ctx, found)
