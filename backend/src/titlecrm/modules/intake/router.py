import base64
import binascii
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Annotated, Literal
from urllib.parse import quote
from uuid import UUID

import fastapi
from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from pydantic import ValidationError
from starlette.datastructures import Headers

from titlecrm.core.config import settings
from titlecrm.core.dependencies import Command, Query
from titlecrm.core.errors import Invalid, NotFound, Unauthorized
from titlecrm.core.inbound import signed, svix_signed
from titlecrm.modules.intake import learning, queries, service
from titlecrm.modules.intake.jobs import Envelope, file_body, receive_message, take_resend
from titlecrm.modules.intake.schemas import (
    AddressOut,
    AliasFilter,
    AliasOut,
    AutomaticChange,
    DocumentsOut,
    DraftApply,
    DraftChange,
    DraftConfirm,
    DraftCount,
    DraftDetail,
    DraftDismiss,
    DraftFilter,
    DraftOut,
    InboundMail,
    InboundReceipt,
    OrderDocumentsOut,
    ResendEvent,
    ResendKind,
    ResendMail,
    ShadowOut,
)
from titlecrm.modules.orders import OrderDetail

router = APIRouter(prefix="/api/intake", tags=["intake"])
hooks_router = APIRouter(prefix="/hooks/v1", tags=["hooks"])
TIMESTAMP = "x-titlecrm-timestamp"
SIGNATURE = "x-titlecrm-signature"
NOT_FOUND = "There is no such inbound hook."

type Verifier = Callable[[bytes, Headers, bytes, datetime], bool]


def generic(secret: bytes, headers: Headers, body: bytes, now: datetime) -> bool:
    return signed(secret, headers.get(TIMESTAMP), headers.get(SIGNATURE), body, now)


VERIFIERS: dict[str, Verifier] = {"generic": generic}


@router.get("/address")
async def get_address(ctx: Command) -> AddressOut:
    return await service.address(ctx)


@router.post("/address/rotate")
async def rotate_address(ctx: Command) -> AddressOut:
    return await service.rotate_address(ctx)


@router.post("/automatic")
async def pause_automatic(body: AutomaticChange, ctx: Command) -> AddressOut:
    return await service.pause_automatic(ctx, body)


@router.get("/drafts")
async def list_drafts(
    wanted: Annotated[DraftFilter, fastapi.Query()], ctx: Query
) -> list[DraftOut]:
    return await queries.drafts(ctx, wanted)


@router.get("/aliases")
async def list_aliases(
    wanted: Annotated[AliasFilter, fastapi.Query()], ctx: Query
) -> list[AliasOut]:
    return await queries.aliases(ctx, wanted)


@router.post("/aliases/{alias_id:uuid}/remove", status_code=204)
async def remove_alias(alias_id: UUID, ctx: Command) -> None:
    await learning.remove_alias(ctx, alias_id)


@router.get("/clients/{client_id:uuid}/shadow")
async def get_shadow(client_id: UUID, ctx: Query) -> ShadowOut:
    return await queries.shadow(ctx, client_id)


@router.get("/drafts/count")
async def count_drafts(ctx: Query) -> DraftCount:
    return await queries.draft_count(ctx)


@router.get("/drafts/{draft_id:uuid}")
async def get_draft(draft_id: UUID, ctx: Query) -> DraftDetail:
    return await queries.draft(ctx, draft_id)


@router.get("/drafts/{draft_id:uuid}/documents")
async def get_draft_documents(draft_id: UUID, ctx: Query) -> DocumentsOut:
    return await queries.draft_documents(ctx, draft_id)


@router.get("/orders/{order_id:uuid}/documents")
async def get_order_documents(order_id: UUID, ctx: Query) -> OrderDocumentsOut:
    return await queries.order_documents(ctx, order_id)


@router.get(
    "/pages/{page_id:uuid}/image",
    response_class=StreamingResponse,
    responses={200: {"content": {"image/png": {"schema": {"type": "string"}}}}},
)
async def get_page_image(
    page_id: UUID, ctx: Query, size: Literal["full", "thumb"] = "full"
) -> StreamingResponse:
    key = await queries.page_image(ctx, page_id, size)
    return StreamingResponse(
        file_body(key),
        media_type="image/png",
        headers={
            "content-disposition": "inline",
            "x-content-type-options": "nosniff",
            "cache-control": "private, max-age=86400, immutable",
        },
    )


@router.post("/drafts/{draft_id:uuid}/change")
async def change_draft(draft_id: UUID, body: DraftChange, ctx: Command) -> DraftDetail:
    return await service.change_draft(ctx, draft_id, body)


@router.post("/drafts/{draft_id:uuid}/create-order", status_code=201)
async def create_order(draft_id: UUID, body: DraftConfirm, ctx: Command) -> OrderDetail:
    return await service.confirm_draft(ctx, draft_id, body)


@router.post("/drafts/{draft_id:uuid}/apply-to-order")
async def apply_to_order(draft_id: UUID, body: DraftApply, ctx: Command) -> OrderDetail:
    return await service.apply_to_order(ctx, draft_id, body)


@router.post("/drafts/{draft_id:uuid}/dismiss")
async def dismiss_draft(draft_id: UUID, body: DraftDismiss, ctx: Command) -> DraftDetail:
    return await service.dismiss_draft(ctx, draft_id, body)


@router.post("/drafts/{draft_id:uuid}/retry")
async def retry_draft(draft_id: UUID, ctx: Command) -> DraftDetail:
    return await service.retry_draft(ctx, draft_id)


@router.post("/drafts/{draft_id:uuid}/reopen")
async def reopen_draft(draft_id: UUID, ctx: Command) -> DraftDetail:
    return await service.reopen_draft(ctx, draft_id)


@router.get(
    "/attachments/{attachment_id:uuid}",
    response_class=StreamingResponse,
    responses={
        200: {"content": {"application/octet-stream": {"schema": {"type": "string"}}}},
    },
)
async def download_attachment(attachment_id: UUID, ctx: Query) -> StreamingResponse:
    found = await queries.attachment(ctx, attachment_id)
    return StreamingResponse(
        file_body(found.key),
        media_type=found.content_type,
        headers={
            "content-disposition": f"attachment; filename*=UTF-8''{quote(found.filename)}",
            "content-length": str(found.size),
            "x-content-type-options": "nosniff",
            "cache-control": "private, no-store",
        },
    )


@hooks_router.post(
    "/inbound/resend",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": ResendEvent.model_json_schema()}},
        }
    },
)
async def receive_resend(request: Request) -> InboundReceipt:
    secret = settings().resend_webhook_secret
    if secret is None:
        raise NotFound("intake.hook_not_found", NOT_FOUND)
    body = await request.body()
    headers = request.headers
    if not svix_signed(secret.get_secret_value(), headers, body, datetime.now(UTC)):
        raise Unauthorized("intake.bad_signature", "The signature is missing, wrong or too old.")
    if headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise Invalid("intake.not_json", "Send the event as application/json.")
    try:
        if ResendKind.model_validate_json(body).type != "email.received":
            return InboundReceipt(received=True)
        event = ResendEvent.model_validate_json(body)
        mail = ResendMail.model_validate(event.data)
    except ValidationError:
        raise Invalid("intake.bad_event", "The event needs type and data.email_id.") from None
    await take_resend(request.app.state.engine, headers["svix-id"], mail)
    return InboundReceipt(received=True)


@hooks_router.post(
    "/inbound/{provider}",
    openapi_extra={
        "requestBody": {
            "required": True,
            "content": {"application/json": {"schema": InboundMail.model_json_schema()}},
        }
    },
)
async def receive_inbound(provider: str, request: Request) -> InboundReceipt:
    secret = settings().inbound_signing_secret
    verified = VERIFIERS.get(provider)
    if secret is None or verified is None:
        raise NotFound("intake.hook_not_found", NOT_FOUND)
    body = await request.body()
    headers = request.headers
    if not verified(secret.get_secret_value().encode(), headers, body, datetime.now(UTC)):
        raise Unauthorized("intake.bad_signature", "The signature is missing, wrong or too old.")
    if headers.get("content-type", "").split(";")[0].strip().lower() != "application/json":
        raise Invalid("intake.not_json", "Send the event as application/json.")
    try:
        sent = InboundMail.model_validate_json(body)
        raw = base64.b64decode(sent.raw_mime, validate=True)
    except ValidationError, binascii.Error, ValueError:
        raise Invalid(
            "intake.bad_event", "The event needs event_id, recipient and raw_mime in base64."
        ) from None
    await receive_message(
        request.app.state.engine, Envelope(sent.recipient, raw, provider, sent.event_id)
    )
    return InboundReceipt(received=True)
