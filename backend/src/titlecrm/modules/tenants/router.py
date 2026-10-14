from typing import Annotated
from uuid import UUID

import fastapi
from fastapi import APIRouter, Request, Response

from titlecrm.modules.tenants import access, queries, service
from titlecrm.modules.tenants.dependencies import COOKIE, PlatformCommand, PlatformQuery
from titlecrm.modules.tenants.rules import ABSOLUTE, IDLE
from titlecrm.modules.tenants.schemas import (
    CsrfOut,
    EnrolCreate,
    EnrolOptionsCreate,
    EventsFilter,
    JobsFilter,
    JobsOut,
    PasskeyOptionsOut,
    PlatformEventOut,
    PlatformMeOut,
    ReasonCreate,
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
    return PasskeyOptionsOut(
        options=await access.sign_in_options(request.app.state.engine, body.email)
    )


@router.post("/sign-in")
async def sign_in(body: SignInCreate, request: Request, response: Response) -> SignedOutOut:
    raw = await access.sign_in(request.app.state.engine, body.email, body.credential)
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
async def tenants(ctx: PlatformQuery) -> list[TenantOut]:
    return await queries.directory(ctx)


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
    wanted: Annotated[EventsFilter, fastapi.Query()], ctx: PlatformQuery
) -> list[PlatformEventOut]:
    return await queries.events(ctx, wanted)
