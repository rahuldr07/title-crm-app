from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Request, Response

from titlecrm.core.dependencies import Command, Query
from titlecrm.core.errors import Unauthorized
from titlecrm.core.middleware import client_key
from titlecrm.core.schemas import Page
from titlecrm.modules.tenants import access, queries, service
from titlecrm.modules.tenants.dependencies import COOKIE, PlatformCommand, PlatformQuery
from titlecrm.modules.tenants.rules import ABSOLUTE, IDLE, normal_email
from titlecrm.modules.tenants.schemas import (
    CsrfOut,
    DeletionConfirm,
    DeletionOut,
    EnrolCreate,
    EnrolOptionsCreate,
    ExportOut,
    JobsFilter,
    JobsOut,
    PasskeyOptionsOut,
    PlatformEventOut,
    PlatformMeOut,
    ReasonCreate,
    RetentionChange,
    SignedOutOut,
    SignInCreate,
    SignInOptionsCreate,
    StatusChangedOut,
    TenantChange,
    TenantCreate,
    TenantOut,
    UsageFilter,
    UsageOut,
)

router = APIRouter(prefix="/api/platform", tags=["platform"])


def zip_response(name: str, content: bytes) -> Response:
    return Response(
        content,
        media_type="application/zip",
        headers={
            "content-disposition": f'attachment; filename="{name}"',
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
        },
    )


def _set_cookie(response: Response, value: str) -> None:
    response.set_cookie(
        COOKIE,
        value,
        max_age=int(ABSOLUTE.total_seconds()),
        path="/",
        secure=True,
        httponly=True,
        samesite="strict",
    )


@router.post("/enrol/options")
async def enrol_options(body: EnrolOptionsCreate, request: Request) -> PasskeyOptionsOut:
    return PasskeyOptionsOut(
        options=await access.enrol_options(request.app.state.engine, body.email, body.token)
    )


@router.post("/enrol", status_code=204)
async def enrol(body: EnrolCreate, request: Request) -> None:
    await access.enrol(request.app.state.engine, body.email, body.token, body.credential, body.name)


@router.post("/sign-in/options")
async def sign_in_options(body: SignInOptionsCreate, request: Request) -> PasskeyOptionsOut:
    request.app.state.platform_guard.attempt(client_key(request.scope), normal_email(body.email))
    return PasskeyOptionsOut(
        options=await access.sign_in_options(request.app.state.engine, body.email)
    )


@router.post("/sign-in")
async def sign_in(body: SignInCreate, request: Request, response: Response) -> SignedOutOut:
    guard, client = request.app.state.platform_guard, client_key(request.scope)
    guard.attempt(client, normal_email(body.email))
    try:
        raw = await access.sign_in(request.app.state.engine, body.email, body.credential)
    except Unauthorized:
        guard.failed(client)
        await access.note_failed_sign_in(request.app.state.engine, client)
        raise
    _set_cookie(response, raw)
    return SignedOutOut(next="signed_in")


@router.post("/sign-out")
async def sign_out(request: Request, response: Response) -> SignedOutOut:
    await access.sign_out(request.app.state.engine, request.cookies.get(COOKIE))
    response.delete_cookie(COOKIE, path="/", secure=True, httponly=True, samesite="strict")
    return SignedOutOut(next="signed_out")


@router.get("/csrf")
async def csrf(ctx: PlatformQuery) -> CsrfOut:
    ctx.require_platform()
    if ctx.session_id is None:
        raise RuntimeError("a platform session has an id")
    return CsrfOut(token=access.csrf_token(ctx.session_id))


@router.get("/me")
async def me(ctx: PlatformQuery) -> PlatformMeOut:
    account = await access.whoami(ctx)
    if ctx.session_id is None:
        raise RuntimeError("a platform session has an id")
    return PlatformMeOut(
        account_id=account.id,
        email=account.email,
        name=account.name,
        session_id=ctx.session_id,
        expires_at=ctx.now + ABSOLUTE,
        idle_minutes=int(IDLE.total_seconds() // 60),
    )


@router.get("/tenants")
async def tenants(wanted: Annotated[Page, fastapi.Query()], ctx: PlatformQuery) -> list[TenantOut]:
    return await queries.directory(ctx, wanted)


@router.post("/tenants/add", status_code=201)
async def add_tenant(body: TenantCreate, ctx: PlatformCommand) -> TenantOut:
    made = await service.provision_company(ctx, body)
    return await queries.one_tenant(ctx, made)


@router.get("/tenants/{tenant_id:uuid}")
async def tenant(tenant_id: UUID, ctx: PlatformQuery) -> TenantOut:
    return await queries.one_tenant(ctx, tenant_id)


@router.post("/tenants/{tenant_id:uuid}/change")
async def change_tenant(tenant_id: UUID, body: TenantChange, ctx: PlatformCommand) -> TenantOut:
    return await service.change_tenant(ctx, tenant_id, body)


@router.post("/tenants/{tenant_id:uuid}/suspend")
async def suspend_tenant(
    tenant_id: UUID, body: ReasonCreate, ctx: PlatformCommand
) -> StatusChangedOut:
    return await service.suspend_tenant(ctx, tenant_id, body)


@router.post("/tenants/{tenant_id:uuid}/reactivate")
async def reactivate_tenant(
    tenant_id: UUID, body: ReasonCreate, ctx: PlatformCommand
) -> StatusChangedOut:
    return await service.reactivate_tenant(ctx, tenant_id, body)


@router.get("/tenants/{tenant_id:uuid}/usage")
async def usage(
    tenant_id: UUID, wanted: Annotated[UsageFilter, fastapi.Query()], ctx: PlatformQuery
) -> UsageOut:
    return await queries.usage(ctx, tenant_id, wanted)


@router.get("/jobs")
async def jobs(wanted: Annotated[JobsFilter, fastapi.Query()], ctx: PlatformQuery) -> JobsOut:
    return await queries.jobs(ctx, wanted)


@router.post("/jobs/{job_id:int}/retry", status_code=204)
async def retry_job(job_id: int, ctx: PlatformCommand) -> None:
    await service.retry_job(ctx, job_id)


@router.get("/events")
async def events(
    wanted: Annotated[Page, fastapi.Query()], ctx: PlatformQuery
) -> list[PlatformEventOut]:
    return await queries.events(ctx, wanted)


@router.post("/tenants/{tenant_id:uuid}/retention/change")
async def change_retention(
    tenant_id: UUID, body: RetentionChange, ctx: PlatformCommand
) -> TenantOut:
    return await service.change_retention(ctx, tenant_id, body)


@router.post("/tenants/{tenant_id:uuid}/deletion/mark")
async def mark_deletion(tenant_id: UUID, body: ReasonCreate, ctx: PlatformCommand) -> DeletionOut:
    return await service.mark_deletion(ctx, tenant_id, body)


@router.post("/tenants/{tenant_id:uuid}/deletion/cancel")
async def cancel_deletion(tenant_id: UUID, body: ReasonCreate, ctx: PlatformCommand) -> DeletionOut:
    return await service.cancel_deletion(ctx, tenant_id, body)


@router.post("/tenants/{tenant_id:uuid}/deletion/confirm")
async def confirm_deletion(
    tenant_id: UUID, body: DeletionConfirm, ctx: PlatformCommand
) -> DeletionOut:
    return await service.confirm_deletion(ctx, tenant_id, body)


@router.get("/tenants/{tenant_id:uuid}/exports")
async def list_exports(tenant_id: UUID, ctx: PlatformQuery) -> list[ExportOut]:
    return await queries.platform_exports(ctx, tenant_id)


@router.post("/tenants/{tenant_id:uuid}/exports/add", status_code=202)
async def add_export(tenant_id: UUID, ctx: PlatformCommand) -> ExportOut:
    return await service.request_platform_export(ctx, tenant_id)


@router.get("/tenants/{tenant_id:uuid}/exports/{export_id:uuid}")
async def get_export(tenant_id: UUID, export_id: UUID, ctx: PlatformQuery) -> ExportOut:
    return await queries.platform_export(ctx, tenant_id, export_id)


@router.post("/tenants/{tenant_id:uuid}/exports/{export_id:uuid}/download")
async def download_export(tenant_id: UUID, export_id: UUID, ctx: PlatformCommand) -> Response:
    name, content = await service.download_platform_export(ctx, tenant_id, export_id)
    return zip_response(name, content)


company_router = APIRouter(prefix="/api/company/exports", tags=["company"])


@company_router.get("")
async def list_company_exports(
    wanted: Annotated[Page, fastapi.Query()], ctx: Query
) -> list[ExportOut]:
    return await queries.company_exports(ctx, wanted)


@company_router.post("/add", status_code=202)
async def add_company_export(ctx: Command) -> ExportOut:
    return await service.request_company_export(ctx)


@company_router.get("/{export_id:uuid}")
async def get_company_export(export_id: UUID, ctx: Query) -> ExportOut:
    return await queries.company_export(ctx, export_id)


@company_router.post("/{export_id:uuid}/download")
async def download_company_export(export_id: UUID, ctx: Command) -> Response:
    name, content = await queries.company_export_file(ctx, export_id)
    return zip_response(name, content)
