from collections.abc import Collection
from dataclasses import dataclass
from uuid import UUID, uuid7

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert

from titlecrm.core.config import settings
from titlecrm.core.context import RequestContext
from titlecrm.core.jobs import defer
from titlecrm.modules.auth import active_account_emails
from titlecrm.modules.notifications import rules
from titlecrm.modules.notifications.models import (
    Notification,
    NotificationPreference,
    OutgoingEmail,
)
from titlecrm.modules.notifications.rules import Channels, Kind

SEND_EMAIL = "notifications.send_email"


async def saved_channels(
    ctx: RequestContext, accounts: Collection[UUID], kind: Kind | None = None
) -> dict[tuple[UUID, Kind], Channels]:
    query = select(NotificationPreference).where(NotificationPreference.account_id.in_(accounts))
    if kind is not None:
        query = query.where(NotificationPreference.kind == kind)
    return {
        (row.account_id, row.kind): Channels(row.in_app, row.email)
        for row in await ctx.db.scalars(query)
    }


@dataclass(frozen=True, slots=True)
class Notice:
    title: str
    body: str
    link: str | None = None
    dedupe: str | None = None


async def notify(
    ctx: RequestContext, recipients: Collection[UUID], kind: Kind, notice: Notice
) -> int:
    reachable = await active_account_emails(ctx, recipients)
    if not reachable:
        return 0
    saved = await saved_channels(ctx, reachable, kind)
    base = settings().app_base_url
    reached = 0
    for account in sorted(reachable):
        wanted = rules.channels(kind, saved.get((account, kind)))
        fresh = False
        if wanted.in_app:
            made = await ctx.db.scalar(
                insert(Notification)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    account_id=account,
                    kind=kind,
                    title=notice.title,
                    body=notice.body,
                    link=notice.link,
                    dedupe_key=notice.dedupe,
                )
                .on_conflict_do_nothing(index_elements=["tenant_id", "account_id", "dedupe_key"])
                .returning(Notification.id)
            )
            fresh = made is not None
        if wanted.email:
            email_id = await ctx.db.scalar(
                insert(OutgoingEmail)
                .values(
                    id=uuid7(),
                    tenant_id=ctx.tenant_id,
                    account_id=account,
                    kind=kind,
                    to_address=reachable[account],
                    subject=notice.title,
                    body=rules.email_text(notice.body, base, notice.link),
                    dedupe_key=notice.dedupe,
                )
                .on_conflict_do_nothing(index_elements=["tenant_id", "account_id", "dedupe_key"])
                .returning(OutgoingEmail.id)
            )
            if email_id is not None:
                await defer(ctx, SEND_EMAIL, email_id=email_id)
                fresh = True
        reached += fresh
    return reached
