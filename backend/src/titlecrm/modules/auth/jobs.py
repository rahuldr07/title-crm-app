from uuid import UUID

from procrastinate import JobContext
from sqlalchemy import update

from titlecrm.core.context import RequestContext, Scope, SystemActor
from titlecrm.core.crypto import unseal
from titlecrm.core.database import transaction
from titlecrm.core.jobs import Work, current_engine, periodic, task
from titlecrm.infrastructure import email
from titlecrm.modules.auth.emails import filled
from titlecrm.modules.auth.hits import purge
from titlecrm.modules.auth.models import AuthEmail
from titlecrm.modules.auth.service import send_first_invite


@task("auth.send_email", attempts=6)
async def send_email(work: Work, email_id: UUID) -> None:
    async with work.read() as ctx:
        row = await ctx.db.get(AuthEmail, email_id)
        if row is None or row.sent_at is not None:
            return
        token = (
            None
            if row.sealed_token is None
            else await unseal(ctx, row.sealed_token, "auth_emails", "sealed_token", row.id)
        )
        message = email.Message(
            to=row.to_address,
            subject=row.subject,
            text=filled(row.body, token),
            key=f"auth-email/{row.id}",
        )
    provider = await email.send(message)
    async with work.write() as ctx:
        await ctx.db.execute(
            update(AuthEmail)
            .where(AuthEmail.id == email_id, AuthEmail.sent_at.is_(None))
            .values(sent_at=ctx.now, sealed_token=None, provider_id=provider)
        )


@task("auth.first_invite", attempts=5)
async def first_invite(work: Work, company: UUID) -> None:
    scoped = RequestContext(
        scope=Scope.TENANT, actor=SystemActor("auth.first_invite"), tenant_id=company
    )
    async with transaction(work.engine, scoped) as ctx:
        await send_first_invite(ctx)


@periodic("auth.purge_limits", "*/10 * * * *")
async def purge_limits(context: JobContext, timestamp: int) -> None:
    await purge(current_engine())
