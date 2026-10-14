from uuid import UUID, uuid7

from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from titlecrm.core.context import RequestContext
from titlecrm.core.errors import Conflict, NotFound, refused
from titlecrm.core.jobs import defer
from titlecrm.modules.tenants import events, queries, queue
from titlecrm.modules.tenants.rules import normal_email, seats_below_used
from titlecrm.modules.tenants.schemas import (
    ReasonCreate,
    StatusChangedOut,
    TenantChange,
    TenantCreate,
    TenantOut,
)

PROVISION = text("provision_tenant(:id, :slug, :name, :plan, :seats, :admin_email, :admin_name)")
CHANGE = text("SELECT * FROM platform_change_plan(:tenant, :plan, :seats)")
STATUS = text("SELECT * FROM platform_set_status(:tenant, :status)")
FIRST_INVITE_JOB = "auth.first_invite"
MISSING = "There is no such company."


async def provision_company(ctx: RequestContext, body: TenantCreate) -> UUID:
    ctx.require_platform()
    await ctx.set_command("tenants.provision")
    tenant = uuid7()
    nested = await ctx.db.begin_nested()
    try:
        await ctx.db.execute(
            select(PROVISION),
            {
                "id": tenant,
                "slug": body.slug,
                "name": body.name,
                "plan": body.plan,
                "seats": body.seats,
                "admin_email": normal_email(body.admin_email),
                "admin_name": body.admin_name,
            },
        )
    except IntegrityError as error:
        await nested.rollback()
        raise Conflict("tenants.slug_taken", "Another company already uses that name.") from error
    await nested.commit()
    await defer(ctx, FIRST_INVITE_JOB, company=tenant)
    await events.note(
        ctx,
        "tenant.provisioned",
        tenant,
        {"slug": body.slug, "plan": body.plan, "seats": body.seats},
    )
    return tenant


async def change_tenant(ctx: RequestContext, tenant: UUID, body: TenantChange) -> TenantOut:
    ctx.require_platform()
    await ctx.set_command("tenants.change_plan")
    before = await queries.one_tenant(ctx, tenant)
    row = (
        await ctx.db.execute(CHANGE, {"tenant": tenant, "plan": body.plan, "seats": body.seats})
    ).one_or_none()
    if row is None:
        raise NotFound("tenants.not_found", MISSING)
    if not row.changed and body.seats is not None:
        refusal = seats_below_used(row.seats_used, body.seats)
        if refusal is not None:
            raise refused(refusal)
    await events.note(
        ctx,
        "tenant.plan_changed",
        tenant,
        {
            "plan": [before.plan, body.plan or before.plan],
            "seats": [before.seats, body.seats or before.seats],
        },
    )
    return await queries.one_tenant(ctx, tenant)


async def _set_status(
    ctx: RequestContext, tenant: UUID, status: str, body: ReasonCreate, kind: str
) -> StatusChangedOut:
    await ctx.set_command(f"tenants.{status}", body.reason)
    row = (await ctx.db.execute(STATUS, {"tenant": tenant, "status": status})).one_or_none()
    if row is None:
        raise NotFound("tenants.not_found", MISSING)
    if row.previous == status:
        raise Conflict(f"tenants.already_{status}", f"That company is already {status}.")
    await events.note(ctx, kind, tenant, {"reason": body.reason, "sessions_revoked": row.revoked})
    return StatusChangedOut(
        tenant=await queries.one_tenant(ctx, tenant), sessions_revoked=row.revoked
    )


async def suspend_tenant(ctx: RequestContext, tenant: UUID, body: ReasonCreate) -> StatusChangedOut:
    ctx.require_platform()
    return await _set_status(ctx, tenant, "suspended", body, "tenant.suspended")


async def reactivate_tenant(
    ctx: RequestContext, tenant: UUID, body: ReasonCreate
) -> StatusChangedOut:
    ctx.require_platform()
    return await _set_status(ctx, tenant, "active", body, "tenant.reactivated")


async def retry_job(ctx: RequestContext, job: int) -> None:
    ctx.require_platform()
    await ctx.set_command("tenants.retry_job")
    task, tenant = await queue.retry(ctx, job)
    await events.note(ctx, "job.retried", tenant, {"job_id": job, "task": task})
