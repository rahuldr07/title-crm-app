from dataclasses import replace
from uuid import UUID, uuid7

from sqlalchemy import delete, func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from titlecrm.core import live
from titlecrm.core.context import RequestContext, Scope
from titlecrm.core.database import advisory_lock
from titlecrm.core.errors import Conflict, Gone, NotFound, refused
from titlecrm.core.jobs import defer
from titlecrm.core.security import record
from titlecrm.modules.tenants import events, queries, queue
from titlecrm.modules.tenants.jobs import DELETE_JOB
from titlecrm.modules.tenants.models import CompanyExport
from titlecrm.modules.tenants.presenting import present_row
from titlecrm.modules.tenants.queries import MISSING
from titlecrm.modules.tenants.rules import (
    EXPORT_KEPT,
    NOT_READY,
    PENDING_MOST,
    ExportStatus,
    deletion_refusal,
    normal_email,
    seats_below_used,
    slug_refusal,
)
from titlecrm.modules.tenants.schemas import (
    DeletionConfirm,
    DeletionOut,
    DeletionState,
    ExportOut,
    ReasonCreate,
    RetentionChange,
    StatusChangedOut,
    TenantChange,
    TenantCreate,
    TenantOut,
)

PROVISION = text("provision_tenant(:id, :slug, :name, :plan, :seats, :admin_email, :admin_name)")
CHANGE = text("SELECT * FROM platform_change_plan(:tenant, :plan, :seats)")
STATUS = text("SELECT * FROM platform_set_status(:tenant, :status)")
RETENTION = text("SELECT * FROM platform_set_retention(:tenant, :days)")
MARK = text("SELECT outcome FROM platform_mark_deletion(:tenant, :by)")
UNMARK = text("SELECT outcome FROM platform_unmark_deletion(:tenant)")
CONFIRM = text("SELECT * FROM platform_confirm_deletion(:tenant, :by, :export)")
REQUEST_EXPORT = text(
    "SELECT outcome FROM platform_request_export(:id, :tenant, :by, :expires, :most)"
)
EXPORT_FILE = text("SELECT * FROM platform_export_file(:tenant, :by, :id)")
EXPORT_JOB = "tenants.run_export"
FIRST_INVITE_JOB = "auth.first_invite"
ROOMS_JOB = "chat.sync_rooms"


async def provision_company(ctx: RequestContext, body: TenantCreate) -> UUID:
    ctx.require_platform()
    await ctx.set_command("tenants.provision")
    tenant = uuid7()
    try:
        async with ctx.db.begin_nested():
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
        raise Conflict("tenants.slug_taken", "Another company already uses that name.") from error
    await defer(ctx, FIRST_INVITE_JOB, company=tenant)
    await defer(
        replace(ctx, scope=Scope.TENANT, tenant_id=tenant),
        ROOMS_JOB,
        queueing_lock=f"{ROOMS_JOB}:{tenant}:all",
    )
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
    if status == "active":
        current = await queries.one_tenant(ctx, tenant)
        if current.deletion_state is DeletionState.CONFIRMED:
            raise Conflict(
                "tenants.deletion_confirmed", "Deletion is confirmed; the company cannot return."
            )
    try:
        row = (await ctx.db.execute(STATUS, {"tenant": tenant, "status": status})).one_or_none()
    except DBAPIError as error:
        if getattr(error.orig, "sqlstate", None) == "22023":
            raise Conflict(
                "tenants.platform_protected", "The platform company cannot be suspended."
            ) from error
        raise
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
    changed = await _set_status(ctx, tenant, "suspended", body, "tenant.suspended")
    await live.publish(replace(ctx, scope=Scope.TENANT, tenant_id=tenant), "chat_access", {})
    return changed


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


async def change_retention(ctx: RequestContext, tenant: UUID, body: RetentionChange) -> TenantOut:
    ctx.require_platform()
    await ctx.set_command("tenants.change_retention")
    before = await queries.one_tenant(ctx, tenant)
    if before.deletion_confirmed_at is not None:
        raise Conflict(
            "tenants.deletion_confirmed", "Deletion is confirmed; the retention cannot change."
        )
    await ctx.db.execute(RETENTION, {"tenant": tenant, "days": body.days})
    await events.note(
        ctx,
        "tenant.retention_changed",
        tenant,
        {"days": [before.retention_days, body.days]},
    )
    return await queries.one_tenant(ctx, tenant)


async def mark_deletion(ctx: RequestContext, tenant: UUID, body: ReasonCreate) -> DeletionOut:
    ctx.require_platform()
    ctx.require_passkey_session()
    await ctx.set_command("tenants.mark_deletion", body.reason)
    row = (await ctx.db.execute(MARK, {"tenant": tenant, "by": ctx.user_id})).scalar_one()
    refusal = deletion_refusal(row)
    if refusal is not None:
        raise refused(refusal)
    await events.note(ctx, "tenant.deletion_marked", tenant, {"reason": body.reason})
    return DeletionOut(
        tenant=await queries.one_tenant(ctx, tenant),
        export_id=None,
        export_sha256=None,
        export_bytes=None,
    )


async def cancel_deletion(ctx: RequestContext, tenant: UUID, body: ReasonCreate) -> DeletionOut:
    ctx.require_platform()
    await ctx.set_command("tenants.cancel_deletion", body.reason)
    row = (await ctx.db.execute(UNMARK, {"tenant": tenant})).scalar_one()
    refusal = deletion_refusal(row)
    if refusal is not None:
        raise refused(refusal)
    await events.note(ctx, "tenant.deletion_cancelled", tenant, {"reason": body.reason})
    return DeletionOut(
        tenant=await queries.one_tenant(ctx, tenant),
        export_id=None,
        export_sha256=None,
        export_bytes=None,
    )


async def confirm_deletion(ctx: RequestContext, tenant: UUID, body: DeletionConfirm) -> DeletionOut:
    ctx.require_platform()
    ctx.require_passkey_session()
    await ctx.set_command("tenants.confirm_deletion", body.reason)
    current = await queries.one_tenant(ctx, tenant)
    mismatch = slug_refusal(body.slug, current.slug)
    if mismatch is not None:
        raise refused(mismatch)
    row = (
        await ctx.db.execute(
            CONFIRM, {"tenant": tenant, "by": ctx.user_id, "export": body.export_id}
        )
    ).one()
    refusal = deletion_refusal(row.outcome)
    if refusal is not None:
        raise refused(refusal)
    await events.note(
        ctx,
        "tenant.deletion_confirmed",
        tenant,
        {
            "reason": body.reason,
            "export_id": str(body.export_id),
            "export_sha256": row.export_sha256,
            "export_bytes": row.export_bytes,
            "slug": current.slug,
        },
    )
    await defer(ctx, DELETE_JOB, queueing_lock=f"{DELETE_JOB}:{tenant}", company=tenant)
    return DeletionOut(
        tenant=await queries.one_tenant(ctx, tenant),
        export_id=body.export_id,
        export_sha256=row.export_sha256,
        export_bytes=row.export_bytes,
    )


async def request_platform_export(ctx: RequestContext, tenant: UUID) -> ExportOut:
    ctx.require_platform()
    ctx.require_passkey_session()
    await ctx.set_command("tenants.request_export")
    made = uuid7()
    outcome = (
        await ctx.db.execute(
            REQUEST_EXPORT,
            {
                "id": made,
                "tenant": tenant,
                "by": ctx.user_id,
                "expires": ctx.now + EXPORT_KEPT,
                "most": PENDING_MOST,
            },
        )
    ).scalar_one()
    if outcome == "missing":
        raise NotFound("tenants.not_found", MISSING)
    if outcome == "busy":
        raise Conflict("tenants.too_many_waiting", "Wait for the earlier exports to finish.")
    await defer(ctx, EXPORT_JOB, export_id=made, company=tenant)
    await events.note(ctx, "tenant.export_requested", tenant, {"export_id": str(made)})
    return await queries.platform_export(ctx, tenant, made)


async def request_company_export(ctx: RequestContext) -> ExportOut:
    ctx.require("company.export")
    if ctx.user_id is None or ctx.tenant_id is None:
        raise Conflict("tenants.people_only", "Only a signed-in person can ask for an export.")
    ctx.require_step_up()
    await ctx.set_command("company.export")
    await advisory_lock(ctx, f"tenants.export:{ctx.tenant_id}:{ctx.user_id}")
    await ctx.db.execute(delete(CompanyExport).where(CompanyExport.expires_at <= ctx.now))
    waiting = await ctx.db.scalar(
        select(func.count()).where(
            CompanyExport.requested_by_id == ctx.user_id,
            CompanyExport.status == ExportStatus.QUEUED,
        )
    )
    if (waiting or 0) >= PENDING_MOST:
        raise Conflict("tenants.too_many_waiting", "Wait for your earlier exports to finish.")
    made = CompanyExport(
        id=uuid7(),
        tenant_id=ctx.tenant_id,
        status=ExportStatus.QUEUED,
        requested_by_id=ctx.user_id,
        expires_at=ctx.now + EXPORT_KEPT,
    )
    ctx.db.add(made)
    await ctx.db.flush()
    await defer(ctx, EXPORT_JOB, export_id=made.id, company=ctx.tenant_id)
    await record(ctx, "company.export_requested", ctx.user_id, {"export_id": str(made.id)})
    return present_row(made)


async def download_platform_export(
    ctx: RequestContext, tenant: UUID, export_id: UUID
) -> tuple[str, bytes]:
    ctx.require_platform()
    ctx.require_passkey_session()
    await ctx.set_command("tenants.download_export")
    row = (
        await ctx.db.execute(EXPORT_FILE, {"tenant": tenant, "by": ctx.user_id, "id": export_id})
    ).first()
    if row is None:
        raise NotFound("tenants.export_not_found", "There is no such export.")
    if row.expired:
        raise Gone("tenants.export_expired", "This export has expired. Make a new one.")
    if not row.ready:
        raise Conflict("tenants.export_not_ready", NOT_READY)
    await events.note(
        ctx, "tenant.export_downloaded", tenant, {"export_id": str(export_id), "sha256": row.sha256}
    )
    return row.filename, row.content
