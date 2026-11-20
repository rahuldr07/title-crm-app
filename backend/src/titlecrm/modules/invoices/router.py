from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Response

from titlecrm.core.dependencies import Command, Query
from titlecrm.modules.invoices import queries, service
from titlecrm.modules.invoices.schemas import (
    AgeingOut,
    CreditNoteCreate,
    DraftCreate,
    GlanceFilter,
    GlanceOut,
    InvoiceDetail,
    InvoiceFilter,
    InvoiceIssue,
    InvoiceList,
    InvoiceListQuery,
    InvoiceOut,
    InvoicePage,
    InvoiceVoid,
    MatrixFilter,
    MatrixOut,
    PaymentCreate,
    StatementFilter,
    StatementOut,
    SummaryFilter,
    SummaryOut,
    ToBillOut,
    UnbilledFilter,
    UnbilledOrderOut,
)

router = APIRouter(prefix="/api/invoices", tags=["invoices"])


@router.get("")
async def list_invoices(
    wanted: Annotated[InvoicePage, fastapi.Query()], ctx: Query
) -> list[InvoiceOut]:
    return await queries.invoices(ctx, wanted)


@router.get("/list")
async def invoice_list(
    wanted: Annotated[InvoiceListQuery, fastapi.Query()], ctx: Query
) -> InvoiceList:
    return await queries.invoice_list(ctx, wanted)


@router.get("/unbilled")
async def unbilled_orders(
    wanted: Annotated[UnbilledFilter, fastapi.Query()], ctx: Query
) -> list[UnbilledOrderOut]:
    return await queries.unbilled(ctx, wanted)


@router.get("/matrix")
async def invoice_matrix(wanted: Annotated[MatrixFilter, fastapi.Query()], ctx: Query) -> MatrixOut:
    return await queries.matrix(ctx, wanted)


@router.get("/to-bill")
async def to_bill(ctx: Query) -> list[ToBillOut]:
    return await queries.to_bill(ctx)


@router.get("/glance")
async def billing_glance(wanted: Annotated[GlanceFilter, fastapi.Query()], ctx: Query) -> GlanceOut:
    return await queries.glance(ctx, wanted)


@router.get("/ageing")
async def ageing(ctx: Query) -> AgeingOut:
    return await queries.ageing(ctx)


@router.get("/summary")
async def money_summary(
    wanted: Annotated[SummaryFilter, fastapi.Query()], ctx: Query
) -> SummaryOut:
    return await queries.summary(ctx, wanted)


@router.get("/statement")
async def client_statement(
    wanted: Annotated[StatementFilter, fastapi.Query()], ctx: Query
) -> StatementOut:
    return await queries.statement(ctx, wanted)


@router.get(
    "/export.csv",
    response_class=Response,
    responses={200: {"content": {"text/csv": {"schema": {"type": "string"}}}}},
)
async def export_invoices(
    wanted: Annotated[InvoiceFilter, fastapi.Query()], ctx: Query
) -> Response:
    body = await queries.export_csv(ctx, wanted)
    return Response(
        body,
        media_type="text/csv",
        headers={"content-disposition": 'attachment; filename="invoices.csv"'},
    )


@router.post("/drafts/add", status_code=201)
async def create_draft(body: DraftCreate, ctx: Command) -> InvoiceDetail:
    return await service.create_draft(ctx, body)


@router.get("/{invoice_id:uuid}")
async def get_invoice(invoice_id: UUID, ctx: Query) -> InvoiceDetail:
    return await queries.invoice(ctx, invoice_id)


@router.post("/{invoice_id:uuid}/issue")
async def issue_invoice(invoice_id: UUID, body: InvoiceIssue, ctx: Command) -> InvoiceDetail:
    return await service.issue_invoice(ctx, invoice_id, body)


@router.post("/{invoice_id:uuid}/mark-sent")
async def mark_sent(invoice_id: UUID, ctx: Command) -> InvoiceDetail:
    return await service.mark_sent(ctx, invoice_id)


@router.post("/{invoice_id:uuid}/void")
async def void_draft(invoice_id: UUID, body: InvoiceVoid, ctx: Command) -> InvoiceDetail:
    return await service.void_draft(ctx, invoice_id, body)


@router.post("/{invoice_id:uuid}/payments/add", status_code=201)
async def record_payment(invoice_id: UUID, body: PaymentCreate, ctx: Command) -> InvoiceDetail:
    return await service.record_payment(ctx, invoice_id, body)


@router.post("/{invoice_id:uuid}/credit-notes/add", status_code=201)
async def create_credit_note(
    invoice_id: UUID, body: CreditNoteCreate, ctx: Command
) -> InvoiceDetail:
    return await service.create_credit_note(ctx, invoice_id, body)
